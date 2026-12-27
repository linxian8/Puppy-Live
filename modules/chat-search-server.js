// Search only records the authenticated viewer can currently open.
// Reuse group chat's access rules, including its joined-after/sender/block checks.
async function chatSearchApi(db,me,path,method,req){
 if(path!=='/api/chat-search'||method!=='GET')err('页面不存在',404);
 const url=new URL(req.url);
 if(url.searchParams.get('context')==='1')return chatSearchContext(db,me,url);
 const query=str(url.searchParams.get('q')||'',80);
 if(!query)return json({contacts:[],groups:[],messages:[]});
 // Literal substring matching; wildcard characters never broaden a query.
 const contactSql=`SELECT u.uid,u.nickname,u.avatar,
 EXISTS(SELECT 1 FROM friendships f WHERE f.lo=min(?1,u.uid) AND f.hi=max(?1,u.uid) AND f.status='accepted') friend
 FROM users u WHERE u.uid<>?1 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=?1 AND b.dst=u.uid) OR (b.dst=?1 AND b.src=u.uid))
 AND (EXISTS(SELECT 1 FROM friendships f WHERE f.lo=min(?1,u.uid) AND f.hi=max(?1,u.uid) AND f.status='accepted')
 OR EXISTS(SELECT 1 FROM messages m WHERE (m.src=?1 AND m.dst=u.uid) OR (m.dst=?1 AND m.src=u.uid)))
 AND (instr(lower(u.nickname),lower(?2))>0 OR CAST(u.uid AS TEXT)=?2)
 ORDER BY friend DESC,u.nickname,u.uid LIMIT 50`;
 const groupSql=`SELECT g.owner,u.nickname||'的狗狗群' nickname,(SELECT count(*) FROM puppy_group_members members WHERE members.owner=g.owner AND members.active=1 AND ${groupEligible('members')} AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=?1 AND b.dst=members.uid) OR (b.dst=?1 AND b.src=members.uid))) member_count
 FROM puppy_group_members g JOIN users u ON u.uid=g.owner
 WHERE g.uid=?1 AND g.active=1 AND ${groupEligible('g')} AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=?1 AND b.dst=g.owner) OR (b.dst=?1 AND b.src=g.owner))
 AND (instr(lower(u.nickname||'的狗狗群'),lower(?2))>0 OR CAST(g.owner AS TEXT)=?2)
 ORDER BY g.joined DESC LIMIT 50`;
 // Never expose a private DM to another account. Group results are gated exactly
 // like history/media access and appear only after this viewer's current join epoch.
 const messageSql=`SELECT * FROM (
 SELECT 'dm' AS kind,u.uid AS conversation,m.id,m.src,u.nickname,u.avatar,author.nickname sender,
 CASE WHEN instr(lower(m.body),lower(?2))>36 THEN '…' ELSE '' END || substr(m.body,max(1,instr(lower(m.body),lower(?2))-35),220) ||
 CASE WHEN length(m.body)>max(1,instr(lower(m.body),lower(?2))-35)+219 THEN '…' ELSE '' END preview,m.created
 FROM messages m JOIN users u ON u.uid=CASE WHEN m.src=?1 THEN m.dst ELSE m.src END JOIN users author ON author.uid=m.src
 WHERE (m.src=?1 OR m.dst=?1) AND u.uid<>?1 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=?1 AND b.dst=u.uid) OR (b.dst=?1 AND b.src=u.uid))
 AND ${dmHistoryVisible('m','?1','u.uid')} AND instr(lower(m.body),lower(?2))>0
 UNION ALL
 SELECT 'group' AS kind,g.owner AS conversation,m.id,m.src,owner.nickname||'的狗狗群' nickname,NULL avatar,author.nickname sender,
 CASE WHEN instr(lower(m.body),lower(?2))>36 THEN '…' ELSE '' END || substr(m.body,max(1,instr(lower(m.body),lower(?2))-35),220) ||
 CASE WHEN length(m.body)>max(1,instr(lower(m.body),lower(?2))-35)+219 THEN '…' ELSE '' END preview,m.created
 FROM puppy_group_members g JOIN puppy_group_messages m ON m.owner=g.owner JOIN users owner ON owner.uid=g.owner JOIN users author ON author.uid=m.src
 WHERE g.uid=?1 AND g.active=1 AND ${groupEligible('g')} AND ${groupMessageVisible()} AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=?1 AND b.dst=g.owner) OR (b.dst=?1 AND b.src=g.owner))
 AND instr(lower(m.body),lower(?2))>0
 ) ORDER BY created DESC,id DESC LIMIT 60`;
 // Search does not mark messages read, or cache sensitive snippets.
 const [contacts,groups,messages]=await Promise.all([all(db,contactSql,me,query),all(db,groupSql,me,query),all(db,messageSql,me,query)]);
 return json({contacts,groups,messages});
}

// Open the matched historical message itself, plus nearby visible records.
// This remains read-only, independent of the recent-150 conversation page.
async function chatSearchContext(db,me,url){
 const kind=url.searchParams.get('kind'),conversation=uid(url.searchParams.get('conversation')),message=uid(url.searchParams.get('message'));
 if(!['dm','group'].includes(kind))err('页面不存在',404);
 let base,peer,nickname;
 if(kind==='dm'){
  await exists(db,me,conversation);peer=await profile(db,me,conversation);nickname=peer.nickname;
  base=`SELECT m.id,m.src,m.dst,m.body,m.img,m.created,m.read_at,pe.relation_id end_relation_id,pe.version end_version,pe.ending end_cause,
 rm.proposal_id,rm.revision proposal_revision,rm.event relationship_event,p.status proposal_status,p.version proposal_latest,p.proposer proposal_proposer,p.owner relation_owner,p.dog relation_dog,p.kind proposal_kind,
 cm.contract_id,cm.relation_id contract_relation_id,cm.revision contract_revision,cm.event contract_event,
 CASE WHEN cr.active=1 AND c.state NOT IN('draft','revoked') THEN c.state ELSE 'unavailable' END contract_status,c.revision contract_latest,cr.owner contract_owner,cr.dog contract_dog
 FROM messages m LEFT JOIN puppy_relationship_end_events pe ON pe.message_id=m.id LEFT JOIN relationship_message rm ON rm.message_id=m.id LEFT JOIN relationship_proposals p ON p.id=rm.proposal_id
 LEFT JOIN puppy_contract_message cm ON cm.message_id=m.id LEFT JOIN puppy_contracts c ON c.id=cm.contract_id AND c.relation_id=cm.relation_id LEFT JOIN relationships cr ON cr.id=cm.relation_id
 WHERE ((m.src=?1 AND m.dst=?2) OR (m.dst=?1 AND m.src=?2)) AND ${dmHistoryVisible('m','?1','?2')} AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=?1 AND b.dst=?2) OR (b.src=?2 AND b.dst=?1))`;
 }else{
  const g=await groupAccess(db,me,conversation);if(!g)err('群聊暂不可用',404);nickname=g.nickname+'的狗狗群';
  base=`SELECT m.id,m.owner,m.src,m.body,m.img,m.created,u.nickname,u.avatar
 FROM puppy_group_messages m JOIN puppy_group_members g ON g.owner=m.owner AND g.uid=?1 JOIN users u ON u.uid=m.src
 WHERE m.owner=?2 AND g.active=1 AND ${groupEligible('g')} AND ${groupMessageVisible()}
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=?1 AND b.dst=?2) OR (b.src=?2 AND b.dst=?1))`;
 }
 const before=await all(db,base+' AND m.id<=?3 ORDER BY m.id DESC LIMIT 31',me,conversation,message);
 if(before[0]?.id!==message)err('这条聊天记录暂不可见',404);
 const after=await all(db,base+' AND m.id>?3 ORDER BY m.id ASC LIMIT 30',me,conversation,message);
 // Revalidate membership and the target after both reads; no context leaks after revocation.
 if(!await one(db,base+' AND m.id=?3',me,conversation,message))err('这条聊天记录暂不可见',404);
 return json({kind,conversation,message,nickname,peer,messages:[...before.reverse(),...after]})
}
