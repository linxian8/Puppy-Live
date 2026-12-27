// A clear watermark belongs solely to the authenticated viewer. IDs are
// AUTOINCREMENT within each conversation type, so concurrent new messages
// remain visible if inserted after the transaction.
const chatClearedAfter=(kind,viewer,target)=>`COALESCE((SELECT cp.cleared_after FROM puppy_chat_list_preferences cp WHERE cp.uid=${viewer} AND cp.kind='${kind}' AND cp.target=${target}),0)`;
const dmHistoryVisible=(msg,viewer,target)=>`${msg}.id>${chatClearedAfter('dm',viewer,target)}`;
const chatListReadState=(db,me,kind,target)=>one(db,'SELECT pinned_at,marked_unread,cleared_after,cleared_at FROM puppy_chat_list_preferences WHERE uid=? AND kind=? AND target=?',me,kind,target);
// Manual unread is a private list reminder, independent of message receipt state.
const chatListClearMarkedSQL=(db,me,kind,target)=>sql(db,"UPDATE puppy_chat_list_preferences SET marked_unread=0 WHERE uid=? AND kind=? AND target=? AND marked_unread=1",me,kind,target);
async function chatListReadDm(db,me,other){
 await db.batch([sql(db,`UPDATE messages SET read_at=?1 WHERE src=?2 AND dst=?3 AND read_at IS NULL AND ${dmHistoryVisible('messages','?3','?2')}`,now(),other,me),chatListClearMarkedSQL(db,me,'dm',other)]);
}
function chatListGroupReadSQL(db,me,owner){
 return sql(db,`UPDATE puppy_group_members SET read_after=MAX(read_after,COALESCE((SELECT MAX(m.id) FROM puppy_group_messages m WHERE m.owner=puppy_group_members.owner AND ${groupMessageVisible('m','puppy_group_members')}),0)) WHERE owner=? AND uid=? AND active=1 AND ${groupEligible('puppy_group_members')}`,owner,me);
}
async function chatListApi(db,me,path,method,req){
 if(path==='/api/chat-list/read-all'&&method==='POST'){
  await limited(db,'chat-read-all:'+me,30,60000);
  await db.batch([
   sql(db,`UPDATE messages SET read_at=?2 WHERE dst=?1 AND read_at IS NULL
    AND ${dmHistoryVisible('messages','?1','messages.src')} AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (src=?1 AND dst=messages.src) OR (dst=?1 AND src=messages.src))`,me,now()),
   sql(db,`UPDATE puppy_group_members SET read_after=MAX(read_after,COALESCE((SELECT MAX(m.id) FROM puppy_group_messages m WHERE m.owner=puppy_group_members.owner AND ${groupMessageVisible('m','puppy_group_members')}),0)) WHERE uid=?1 AND active=1 AND ${groupEligible('puppy_group_members')}`,me),
   sql(db,`UPDATE puppy_chat_list_preferences SET marked_unread=0 WHERE uid=?1 AND
    ((kind='dm' AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (src=?1 AND dst=target) OR (dst=?1 AND src=target)))
    OR (kind='group' AND EXISTS(SELECT 1 FROM puppy_group_members g WHERE g.uid=?1 AND g.owner=target AND g.active=1 AND ${groupEligible('g')})))`,me)
  ]);
  return json({ok:true});
 }
 const m=path.match(/^\/api\/chat-list\/(dm|group)\/(\d+)$/);
 if(!m||method!=='POST')err('页面不存在',404);
 const kind=m[1],target=uid(m[2]),o=await body(req);
 if(!['pin','unpin','read','unread','clear'].includes(o?.action))err('请选择有效操作');
 // Preferences never grant access to a conversation: confirm existing visible
 // DM history or current authorized group membership before every mutation.
 if(kind==='dm'){
  await exists(db,me,target);
  if(!await one(db,'SELECT 1 FROM messages WHERE (src=? AND dst=?) OR (src=? AND dst=?) LIMIT 1',target,me,me,target))err('会话暂不可用',404);
 }else if(!await groupAccess(db,me,target))err('群聊暂不可用',404);
 await limited(db,'chat-list:'+me,150,60000);
 if(o.action==='clear'){
  // SQL establishes the clear boundary in a single write. It does not alter
  // message contents, other members' timeline, or genuine read receipts.
  const boundary=kind==='dm'
    ?'COALESCE((SELECT MAX(id) FROM messages WHERE (src=?1 AND dst=?3) OR (src=?3 AND dst=?1)),0)'
    :'COALESCE((SELECT MAX(id) FROM puppy_group_messages WHERE owner=?3),0)';
  const guard=kind==='dm'
    ?'NOT EXISTS(SELECT 1 FROM blocks WHERE (src=?1 AND dst=?3) OR (src=?3 AND dst=?1))'
    :`EXISTS(SELECT 1 FROM puppy_group_members g WHERE g.owner=?3 AND g.uid=?1 AND g.active=1 AND ${groupEligible('g')})`;
  if(!await one(db,`INSERT INTO puppy_chat_list_preferences(uid,kind,target,cleared_after,cleared_at)
   SELECT ?1,?2,?3,${boundary},?4 WHERE ${guard}
   ON CONFLICT(uid,kind,target) DO UPDATE SET marked_unread=0,cleared_after=MAX(cleared_after,excluded.cleared_after),cleared_at=MAX(cleared_at,excluded.cleared_at)
   RETURNING cleared_after`,me,kind,target,now()))err('会话暂不可用',404);
 }else if(o.action==='read'){
  if(kind==='dm')await chatListReadDm(db,me,target);
  else await db.batch([chatListGroupReadSQL(db,me,target),chatListClearMarkedSQL(db,me,kind,target)]);
 }else if(o.action==='unread'){
  // Never reset a historical read receipt or group read cursor.
  await run(db,`INSERT INTO puppy_chat_list_preferences(uid,kind,target,marked_unread) VALUES(?,?,?,1)
   ON CONFLICT(uid,kind,target) DO UPDATE SET marked_unread=1`,me,kind,target);
 }else{
  const pinned=o.action==='pin'?now():0;
  await run(db,`INSERT INTO puppy_chat_list_preferences(uid,kind,target,pinned_at) VALUES(?,?,?,?)
   ON CONFLICT(uid,kind,target) DO UPDATE SET pinned_at=CASE WHEN excluded.pinned_at=0 THEN 0 WHEN pinned_at>0 THEN pinned_at ELSE excluded.pinned_at END`,me,kind,target,pinned);
 }
 const prefs=await chatListReadState(db,me,kind,target);
 return json({ok:true,pinned_at:Number(prefs?.pinned_at||0),marked_unread:Number(prefs?.marked_unread||0),cleared_after:Number(prefs?.cleared_after||0),cleared_at:Number(prefs?.cleared_at||0)});
}
