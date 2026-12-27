// The owner UID identifies the default group; membership is always validated server-side.
const groupEligible=a=>`(${a}.owner=${a}.uid AND EXISTS(SELECT 1 FROM relationships r WHERE r.owner=${a}.owner AND r.active=1 AND ${pairVisible('r')}) OR ${a}.owner<>${a}.uid AND EXISTS(SELECT 1 FROM relationships r WHERE r.owner=${a}.owner AND r.dog=${a}.uid AND r.active=1 AND ${pairVisible('r')}))`;
const groupAccess=(db,me,owner)=>one(db,`SELECT g.*,u.nickname,u.avatar FROM puppy_group_members g JOIN users u ON u.uid=g.owner WHERE g.owner=? AND g.uid=? AND g.active=1 AND ${groupEligible('g')}`,owner,me);
const groupMessageVisible=(msg='m',viewer='g')=>`${msg}.id>MAX(${viewer}.joined_after,${chatClearedAfter('group',viewer+'.uid',viewer+'.owner')}) AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=${viewer}.uid AND b.dst=${msg}.src) OR (b.dst=${viewer}.uid AND b.src=${msg}.src)) AND (${msg}.src=${msg}.owner OR EXISTS(SELECT 1 FROM puppy_group_members sender WHERE sender.owner=${msg}.owner AND sender.uid=${msg}.src AND ${msg}.id>sender.joined_after AND ${groupEligible('sender')}))`;
const groupRosterSQL=()=>`SELECT u.uid,u.nickname,u.avatar,(x.uid=x.owner) group_owner FROM puppy_group_members x JOIN users u ON u.uid=x.uid WHERE x.owner=? AND x.active=1 AND ${groupEligible('x')} AND ${visible('u.uid')} AND EXISTS(SELECT 1 FROM puppy_group_members viewer WHERE viewer.owner=x.owner AND viewer.uid=? AND viewer.active=1 AND ${groupEligible('viewer')}) ORDER BY (x.uid=x.owner) DESC,x.joined,x.uid`;
async function groupRoster(db,me,owner){return all(db,groupRosterSQL(),owner,me,me,me)}
async function groupRows(db,me,includeLeft=false){
 const rows=await all(db,`SELECT g.owner,g.uid,g.muted,g.active,g.left_group,g.joined,g.read_after,COALESCE(cp.pinned_at,0) pinned_at,COALESCE(cp.marked_unread,0) marked_unread,COALESCE(cp.cleared_after,0) cleared_after,COALESCE(cp.cleared_at,0) cleared_at,u.nickname owner_name,(SELECT count(*) FROM puppy_group_members x WHERE x.owner=g.owner AND x.active=1 AND ${groupEligible('x')} AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=g.uid AND b.dst=x.uid) OR (b.dst=g.uid AND b.src=x.uid))) member_count,(SELECT count(*) FROM puppy_group_messages m WHERE m.owner=g.owner AND m.src<>g.uid AND m.id>g.read_after AND ${groupMessageVisible()}) unread FROM puppy_group_members g JOIN users u ON u.uid=g.owner LEFT JOIN puppy_chat_list_preferences cp ON cp.uid=g.uid AND cp.kind='group' AND cp.target=g.owner WHERE g.uid=? AND ${groupEligible('g')} AND (g.active=1 OR (?=1 AND g.left_group=1))`,me,Number(includeLeft));
 for(const g of rows){
  const last=g.active?await one(db,`SELECT m.id,m.body,m.img,m.created,u.nickname sender FROM puppy_group_messages m JOIN puppy_group_members g ON g.owner=m.owner AND g.uid=? JOIN users u ON u.uid=m.src WHERE m.owner=? AND g.active=1 AND ${groupEligible('g')} AND ${groupMessageVisible()} ORDER BY m.id DESC LIMIT 1`,me,g.owner):null;
  g.nickname=g.owner_name+'的狗狗群';g.last_id=last?.id||0;g.created=last?.created||Math.max(g.joined,g.cleared_at);g.body=last?last.sender+'：'+(last.img?'[图片]':last.body):'';g.unread=g.active?g.unread:0;if(!g.active)g.marked_unread=0;g.group=true;
  delete g.read_after;
 }
 return rows.sort((a,b)=>b.pinned_at-a.pinned_at||b.created-a.created);
}
async function groupApi(db,me,path,method,req,env){
 const url=new URL(req.url);
 if(path==='/api/groups'&&method==='GET')return json(await groupRows(db,me,url.searchParams.get('includeLeft')==='1'));
 let match=path.match(/^\/api\/group-media\/([a-f0-9]{64})$/);
 if(match&&method==='GET'){
  const file=await one(db,`SELECT f.id,f.mime FROM media f JOIN puppy_group_messages m ON m.img=f.id AND m.id=f.entity JOIN puppy_group_members g ON g.owner=m.owner AND g.uid=? WHERE f.id=? AND f.purpose='group' AND g.active=1 AND ${groupEligible('g')} AND ${groupMessageVisible()}`,me,match[1]);
  if(!file)err('图片暂不可见',404);
  const obj=await env.BUCKET.get('media/'+file.id);if(!obj)err('图片暂不可见',404);
  return new Response(obj.body,{headers:{'Content-Type':file.mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }
 match=path.match(/^\/api\/groups\/(\d+)(?:\/(members|settings))?$/);
 if(!match)err('页面不存在',404);
 const owner=uid(match[1]),action=match[2];
 if(action==='settings'&&method==='POST'){
  const data=await body(req);
  if(data.action==='join'){
   const r=await one(db,`UPDATE puppy_group_members SET active=1,left_group=0,joined=?,joined_after=COALESCE((SELECT MAX(id) FROM puppy_group_messages WHERE owner=?),0),read_after=COALESCE((SELECT MAX(id) FROM puppy_group_messages WHERE owner=?),0) WHERE owner=? AND uid=? AND uid<>owner AND active=0 AND left_group=1 AND ${groupEligible('puppy_group_members')} RETURNING uid`,now(),owner,owner,owner,me);
   if(!r&&!await groupAccess(db,me,owner))err('群聊暂不可用',404);
   return json({ok:true});
  }
  const g=await groupAccess(db,me,owner);if(!g)err('群聊暂不可用',404);
  if(data.action==='leave'){
   if(me===owner)err('群主可关闭消息提醒');
   await run(db,`UPDATE puppy_group_members SET active=0,left_group=1 WHERE owner=? AND uid=? AND active=1 AND ${groupEligible('puppy_group_members')}`,owner,me);
   await run(db,"UPDATE puppy_chat_list_preferences SET marked_unread=0 WHERE uid=? AND kind='group' AND target=?",me,owner);
   return json({ok:true});
  }
  if(data.action==='mute'&&typeof data.muted==='boolean'){
   await run(db,`UPDATE puppy_group_members SET muted=? WHERE owner=? AND uid=? AND active=1 AND ${groupEligible('puppy_group_members')}`,Number(data.muted),owner,me);
   return json({ok:true});
  }
  err('请选择有效操作');
 }
 const g=await groupAccess(db,me,owner);if(!g)err('群聊暂不可用',404);
 if(action==='members'&&method==='GET')return json({members:await groupRoster(db,me,owner)});
 if(!action&&method==='GET'){
  const messages=(await all(db,`SELECT m.*,u.nickname,u.avatar FROM puppy_group_messages m JOIN puppy_group_members g ON g.owner=m.owner AND g.uid=? JOIN users u ON u.uid=m.src WHERE m.owner=? AND g.active=1 AND ${groupEligible('g')} AND ${groupMessageVisible()} ORDER BY m.id DESC LIMIT 150`,me,owner)).reverse().map(({nonce,...msg})=>msg);
  await db.batch([...(messages.length?[sql(db,`UPDATE puppy_group_members SET read_after=MAX(read_after,?) WHERE owner=? AND uid=? AND active=1 AND ${groupEligible('puppy_group_members')}`,messages.at(-1).id,owner,me)]:[]),chatListClearMarkedSQL(db,me,'group',owner)]);
  if(!await groupAccess(db,me,owner))err('群聊暂不可用',404);
  return json({owner,nickname:g.nickname+'的狗狗群',muted:g.muted,cleared_after:Number((await chatListReadState(db,me,'group',owner))?.cleared_after||0),members:await groupRoster(db,me,owner),messages});
 }
 if(!action&&method==='POST'){
  const o=await body(req),nonce=str(o.nonce,64,8);
  const existing=await one(db,'SELECT id,owner FROM puppy_group_messages WHERE src=? AND nonce=?',me,nonce);
  if(existing){if(existing.owner!==owner)err('消息编号冲突',409);return json({id:existing.id})}
  await limited(db,'group-msg:'+me,120,600000);
  const image=await mediaOwned(db,me,o.img,'group'),message=str(o.body||'',3000,image?0:1);
  const results=await db.batch([
   sql(db,`INSERT OR IGNORE INTO puppy_group_messages(owner,src,body,img,nonce,created) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM puppy_group_members g WHERE g.owner=? AND g.uid=? AND g.active=1 AND ${groupEligible('g')}) AND (? IS NULL OR EXISTS(SELECT 1 FROM media WHERE id=? AND uid=? AND purpose='group' AND entity IS NULL)) RETURNING id`,owner,me,message,image,nonce,now(),owner,me,image,image,me),
   sql(db,`UPDATE media SET entity=(SELECT id FROM puppy_group_messages WHERE img=media.id AND src=? AND nonce=? AND owner=?) WHERE id=? AND uid=? AND purpose='group' AND entity IS NULL AND EXISTS(SELECT 1 FROM puppy_group_messages WHERE img=media.id AND src=? AND nonce=? AND owner=?)`,me,nonce,owner,image,me,me,nonce,owner)
  ]);
  const id=results[0].results[0]?.id;
  if(id)return json({id},201);
  const old=await one(db,'SELECT id,owner FROM puppy_group_messages WHERE src=? AND nonce=?',me,nonce);
  if(old&&old.owner===owner&&await groupAccess(db,me,owner))return json({id:old.id});
  err('消息未发送，请重新查看群聊',409);
 }
 err('页面不存在',404);
}
