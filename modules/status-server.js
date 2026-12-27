// Status records intentionally belong to a relationship, rather than a global user feed.
const puppyStatusIcons=['🔒','🟣','☀️','🌙','💼','📖','🎮','🍜','🍦','☕','🧸','🎵','🎨','🏃','😴','😊','✨','🌧️','🏠','🌿','❤️','🐾'];
const puppyStatusVisible='r.active=1 AND NOT EXISTS(SELECT 1 FROM blocks WHERE (src=r.owner AND dst=r.dog) OR (src=r.dog AND dst=r.owner))';
const puppyStatusRowSQL=`SELECT r.id relationship_id,r.version,r.owner,r.dog,a.nickname owner_name,a.avatar owner_avatar,b.nickname dog_name,b.avatar dog_avatar,s.tags,s.updated_at
 FROM relationships r JOIN users a ON a.uid=r.owner JOIN users b ON b.uid=r.dog LEFT JOIN puppy_relation_status s ON s.relationship_id=r.id WHERE `;
function puppyStatusDecode(row){
 let tags=[];if(row.tags){try{const v=JSON.parse(row.tags);if(Array.isArray(v))tags=v}catch{}}
 return {...row,tags};
}
function puppyStatusValidate(input){
 if(!Array.isArray(input)||!input.length||input.length>8)err('请选择 1 至 8 个状态');
 const seen=new Set();
 const tags=input.map(x=>{
  if(!x||typeof x.label!=='string'||typeof x.icon!=='string'||!puppyStatusIcons.includes(x.icon))err('请选择有效的状态');
  const label=x.label.trim().replace(/\s+/gu,' ');
  if(!label||Array.from(label).length>40||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(label)||label.includes(' · ')||seen.has(label))err('请填写不重复的有效状态');
  seen.add(label);return {label,icon:x.icon};
 });
 if(Array.from(tags.map(x=>x.label).join(' · ')).length>100)err('状态合计最多 100 个字');
 return tags;
}
async function statusApi(db,me,path,method,req,env){
 const url=new URL(req.url), identity=url.searchParams.get('identity');
 if(path==='/api/tools/status'&&method==='GET'){
  if(identity==='owner'){
   const rows=await all(db,puppyStatusRowSQL+puppyStatusVisible+' AND r.owner=? ORDER BY r.id',me);
   return json({rows:rows.map(puppyStatusDecode)});
  }
  const m=identity?.match(/^dog:(\d+)$/);
  if(!m)err('请选择有效身份');
  const row=await one(db,puppyStatusRowSQL+puppyStatusVisible+' AND r.id=? AND r.dog=?',uid(m[1]),me);
  if(!row)err('该关系暂不可用',404);
  return json({rows:[puppyStatusDecode(row)]});
 }
 const match=path.match(/^\/api\/tools\/status\/(\d+)$/);
 if(match&&['PUT','DELETE'].includes(method)){
  const id=uid(match[1]),row=await one(db,'SELECT r.id,r.version FROM relationships r WHERE '+puppyStatusVisible+' AND r.id=? AND r.dog=?',id,me);
  if(!row)err('该关系暂不可用',404);
  const o=method==='PUT'?await body(req):{version:Number(url.searchParams.get('version'))};
  if(!Number.isSafeInteger(o.version)||o.version!==row.version)err('关系已更新，请重新查看',409);
  if(method==='DELETE'){
   await run(db,'DELETE FROM puppy_relation_status WHERE relationship_id=? AND EXISTS(SELECT 1 FROM relationships r WHERE '+puppyStatusVisible+' AND r.id=? AND r.dog=? AND r.version=?)',id,id,me,o.version);
   return json({ok:true});
  }
  const tags=puppyStatusValidate(o.tags),updated=now();
  // Keep the scope and version predicate in the actual write so a concurrent ending cannot publish.
  const saved=await one(db,`INSERT INTO puppy_relation_status(relationship_id,tags,updated_at)
   SELECT r.id,?,? FROM relationships r WHERE `+puppyStatusVisible+` AND r.id=? AND r.dog=? AND r.version=?
   ON CONFLICT(relationship_id) DO UPDATE SET tags=excluded.tags,updated_at=excluded.updated_at RETURNING updated_at`,JSON.stringify(tags),updated,id,me,o.version);
  if(!saved)err('关系已更新，请重新查看',409);
  return json({ok:true,tags,updated_at:saved.updated_at});
 }
 err('页面不存在',404);
}
