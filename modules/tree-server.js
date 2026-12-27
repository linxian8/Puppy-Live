// Personal relationship trees. The mutually accepted create flow discloses default visibility.
// A public edge requires both endpoints to have sharing enabled; either endpoint may hide it.
// Existing or restored private edges are returned solely on one's own profile.
async function treeApi(db,me,path,method,req){
 let m=path.match(/^\/api\/tree\/(\d+)$/);
 if(m&&method==='GET'){
  const subject=uid(m[1]),self=subject===me;
  await profile(db,me,subject);
  // Roots must come from a direct relation of the profile subject. Only publicly approved sibling edges
  // may be shown on a tree where the viewer is not themselves an endpoint (even in their own profile).
  const visibleEdge=(alias)=>`NOT EXISTS(SELECT 1 FROM blocks b WHERE
    (b.src=${alias}.owner AND b.dst=${alias}.dog) OR (b.src=${alias}.dog AND b.dst=${alias}.owner) OR
    (b.src=p.viewer AND b.dst IN(${alias}.owner,${alias}.dog)) OR
    (b.dst=p.viewer AND b.src IN(${alias}.owner,${alias}.dog)) OR
    (b.src=p.subject AND b.dst IN(${alias}.owner,${alias}.dog)) OR
    (b.dst=p.subject AND b.src IN(${alias}.owner,${alias}.dog)))`;
  const rows=await all(db,`WITH params AS (SELECT ? viewer,? subject),
   roots AS (
    SELECT DISTINCT r.owner FROM relationships r CROSS JOIN params p
    LEFT JOIN relationship_tree_visibility vo ON vo.relation_id=r.id AND vo.uid=r.owner
    LEFT JOIN relationship_tree_visibility vd ON vd.relation_id=r.id AND vd.uid=r.dog
    WHERE r.active=1 AND (r.owner=p.subject OR r.dog=p.subject)
    AND (p.viewer=p.subject OR (vo.shown=1 AND vd.shown=1)) AND ${visibleEdge('r')}
   )
   SELECT r.id,r.owner,r.dog,a.nickname owner_name,a.avatar owner_avatar,b.nickname dog_name,b.avatar dog_avatar,
    CASE WHEN p.viewer=p.subject AND r.owner=p.viewer THEN COALESCE(vo.shown,0)
         WHEN p.viewer=p.subject AND r.dog=p.viewer THEN COALESCE(vd.shown,0) ELSE NULL END mine,
    CASE WHEN p.viewer=p.subject AND r.owner=p.viewer THEN COALESCE(vd.shown,0)
         WHEN p.viewer=p.subject AND r.dog=p.viewer THEN COALESCE(vo.shown,0) ELSE NULL END peer,
    CASE WHEN vo.shown=1 AND vd.shown=1 THEN 1 ELSE 0 END shown
   FROM roots k JOIN relationships r ON r.owner=k.owner AND r.active=1 CROSS JOIN params p
   JOIN users a ON a.uid=r.owner JOIN users b ON b.uid=r.dog
   LEFT JOIN relationship_tree_visibility vo ON vo.relation_id=r.id AND vo.uid=r.owner
   LEFT JOIN relationship_tree_visibility vd ON vd.relation_id=r.id AND vd.uid=r.dog
   WHERE ((p.viewer=p.subject AND (r.owner=p.viewer OR r.dog=p.viewer)) OR (vo.shown=1 AND vd.shown=1))
    AND ${visibleEdge('r')}
   ORDER BY (r.owner=p.subject) DESC,r.owner,(r.dog=p.subject) DESC,r.created,r.id`,me,subject);
  const trees=new Map(),settings=[];
  for(const row of rows){
   const owner={uid:row.owner,nickname:row.owner_name,avatar:row.owner_avatar},dog={uid:row.dog,nickname:row.dog_name,avatar:row.dog_avatar};
   if(!trees.has(row.owner))trees.set(row.owner,{owner,dogs:[]});
   const direct=self&&(row.owner===me||row.dog===me);
   const leaf={...dog};
   if(direct){leaf.shown=!!row.shown;settings.push({id:row.id,owner,dog,mine:!!row.mine,peer:!!row.peer,shown:!!row.shown})}
   trees.get(row.owner).dogs.push(leaf);
  }
  return json({trees:[...trees.values()],...(self?{settings}:{})});
 }
 m=path.match(/^\/api\/tree\/visibility\/(\d+)$/);
 if(m&&method==='POST'){
  const id=uid(m[1]),o=await body(req);
  if(typeof o.shown!=='boolean')err('请选择展示状态');
  // Check membership and activity in the write itself: a late update after an ended relation cannot restore consent.
  const record=await one(db,`INSERT INTO relationship_tree_visibility(relation_id,uid,shown,updated)
    SELECT r.id,?,?,? FROM relationships r WHERE r.id=? AND r.active=1
      AND (r.owner=? OR r.dog=?) AND ${pairVisible('r')}
    ON CONFLICT(relation_id,uid) DO UPDATE SET shown=excluded.shown,updated=excluded.updated RETURNING relation_id`,
    me,Number(o.shown),now(),id,me,me);
  if(!record)err('关系暂不可见',404);
  return json({ok:true});
 }
 err('页面不存在',404);
}
