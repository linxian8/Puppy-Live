// Derive inbox entries from current authoritative records (not the expiring
// device-push queue). Every row is scoped to the authenticated account and
// revalidated against live relationship, block, task and version conditions.
const systemMessageSQL=()=>`WITH people AS (
 SELECT 'friend-request:'||f.requester||':'||f.created AS key,'friend' AS kind,'好友申请' AS title,u.nickname||' 向你发送了好友申请。' AS body,f.created AS created,'friend-requests' AS route,CAST(u.uid AS TEXT) AS target
 FROM friendships f JOIN users u ON u.uid=f.requester WHERE ?1 IN(f.lo,f.hi) AND f.requester<>?1 AND f.status='pending'
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (src=?1 AND dst=u.uid) OR (dst=?1 AND src=u.uid))
 UNION ALL
 SELECT 'friend-accept:'||u.uid||':'||f.created,'friend','好友申请已接受',u.nickname||' 已成为你的好友。',f.updated,'profile',CAST(u.uid AS TEXT)
 FROM friendships f JOIN users u ON u.uid=CASE WHEN f.lo=?1 THEN f.hi ELSE f.lo END
 WHERE f.requester=?1 AND f.status='accepted' AND ?1 IN(f.lo,f.hi)
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (src=?1 AND dst=u.uid) OR (dst=?1 AND src=u.uid))
), relationship_events AS (
 SELECT 'relationship:'||m.id,'relationship',
 CASE rm.event WHEN 'proposed' THEN '新的 Puppy 关系邀请' WHEN 'revised' THEN 'Puppy 关系协议已更新' WHEN 'accepted' THEN 'Puppy 关系已确认' ELSE 'Puppy 关系邀请有新进展' END,
 u.nickname||' · 查看关系详情',m.created,'rel-proposal',CAST(rm.proposal_id AS TEXT)
 FROM messages m JOIN relationship_message rm ON rm.message_id=m.id JOIN relationship_proposals p ON p.id=rm.proposal_id
 JOIN users u ON u.uid=m.src WHERE m.dst=?1 AND ?1 IN(p.owner,p.dog) AND m.src IN(p.owner,p.dog) AND ${pairVisible('p')}
 AND ${dmHistoryVisible('m','?1','m.src')}
 UNION ALL
 SELECT 'relationship-end:'||m.id,'relationship','Puppy 关系已结束',u.nickname||' · 查看历史记录',m.created,'rel-detail',CAST(r.id AS TEXT)
 FROM messages m JOIN puppy_relationship_end_events pe ON pe.message_id=m.id JOIN relationships r ON r.id=pe.relation_id JOIN users u ON u.uid=m.src
 WHERE m.dst=?1 AND m.src=pe.actor AND ?1 IN(r.owner,r.dog) AND m.src IN(r.owner,r.dog) AND ${pairVisible('r')}
 AND ${dmHistoryVisible('m','?1','m.src')}
 UNION ALL
 SELECT 'contract:'||m.id,'contract',
 CASE cm.event WHEN 'invited' THEN '新的契约邀请' WHEN 'amended' THEN '契约邀请已更新' WHEN 'signed' THEN '契约证书已生成' WHEN 'review' THEN '契约已提交签署' ELSE '契约有新进展' END,
 u.nickname||' · 查看契约详情',m.created,'contract-chat',CAST(c.relation_id AS TEXT)||':'||c.id
 FROM messages m JOIN puppy_contract_message cm ON cm.message_id=m.id JOIN puppy_contracts c ON c.id=cm.contract_id AND c.relation_id=cm.relation_id
 JOIN relationships r ON r.id=c.relation_id JOIN users u ON u.uid=m.src
 WHERE m.dst=?1 AND ?1 IN(r.owner,r.dog) AND m.src IN(r.owner,r.dog) AND r.active=1 AND ${pairVisible('r')} AND c.shared=1 AND c.state NOT IN('draft','revoked')
 AND ${dmHistoryVisible('m','?1','m.src')}
), task_events AS (
 SELECT 'task-published:'||t.id||':'||r.id||':'||t.publish_at,'task','新的任务',u.nickname||' 发布了任务「'||t.title||'」',t.publish_at,'task','dog:'||r.id
 FROM puppy_tasks t JOIN puppy_task_targets q ON q.task_id=t.id JOIN relationships r ON r.id=q.relation_id JOIN users u ON u.uid=r.owner
 WHERE r.dog=?1 AND t.owner=r.owner AND r.active=1 AND ${pairVisible('r')} AND q.participation IN(0,1)
 AND t.publish_at<=?2 AND t.cancelled IS NULL AND (t.repeat_mode<>'once' OR t.end_at>?2)
 AND (t.rule_version=1 OR EXISTS(SELECT 1 FROM puppy_task_permissions p WHERE p.relation_id=r.id AND p.enabled=1))
 UNION ALL
 SELECT 'task-submitted:'||t.id||':'||r.id||':'||a.period||':'||a.submitted_at,'task','任务有新进展',u.nickname||' 提交了任务「'||t.title||'」',a.submitted_at,'task','owner'
 FROM puppy_task_entries a JOIN puppy_tasks t ON t.id=a.task_id JOIN relationships r ON r.id=a.relation_id JOIN puppy_task_targets q ON q.task_id=t.id AND q.relation_id=r.id JOIN users u ON u.uid=r.dog
 WHERE r.owner=?1 AND t.owner=r.owner AND r.active=1 AND ${pairVisible('r')} AND q.participation IN(0,1) AND a.submitted_at IS NOT NULL
 AND (t.rule_version=1 OR EXISTS(SELECT 1 FROM puppy_task_permissions p WHERE p.relation_id=r.id AND p.enabled=1))
 UNION ALL
 SELECT 'task-result:'||t.id||':'||r.id||':'||a.period||':'||a.reviewed_at,'task','任务有新进展',u.nickname||' 更新了任务「'||t.title||'」',a.reviewed_at,'task','dog:'||r.id
 FROM puppy_task_entries a JOIN puppy_tasks t ON t.id=a.task_id JOIN relationships r ON r.id=a.relation_id JOIN puppy_task_targets q ON q.task_id=t.id AND q.relation_id=r.id JOIN users u ON u.uid=r.owner
 WHERE r.dog=?1 AND t.owner=r.owner AND r.active=1 AND ${pairVisible('r')} AND q.participation IN(0,1) AND a.reviewed_at IS NOT NULL AND a.state IN('done','failed')
 AND (t.rule_version=1 OR EXISTS(SELECT 1 FROM puppy_task_permissions p WHERE p.relation_id=r.id AND p.enabled=1))
), official AS (
 SELECT 'announcement:'||a.id||':'||a.updated,'announcement',a.title,a.body,a.updated,'announcement',CAST(a.id AS TEXT)
 FROM puppy_announcements a WHERE a.active=1 AND ((a.min_version IS NULL AND a.max_version IS NULL) OR
 (?3 IS NOT NULL AND (a.min_version IS NULL OR a.min_version<=?3) AND (a.max_version IS NULL OR a.max_version>=?3)))
), inbox AS (SELECT * FROM people UNION ALL SELECT * FROM relationship_events UNION ALL SELECT * FROM task_events UNION ALL SELECT * FROM official)`;
async function systemMessagesApi(db,me,path,method,req){
 if(path!=='/api/system-messages')err('页面不存在',404);
 const version=adminVersion(new URL(req.url).searchParams.get('version')),t=now(),base=systemMessageSQL(),args=[me,t,version];
 if(method==='GET'){
  const rows=await all(db,base+` SELECT i.*,CASE WHEN r.event_key IS NULL THEN 1 ELSE 0 END unread,SUM(CASE WHEN r.event_key IS NULL THEN 1 ELSE 0 END) OVER() total_unread
  FROM inbox i LEFT JOIN puppy_system_message_reads r ON r.uid=?1 AND r.event_key=i.key
  ORDER BY i.created DESC,i.key DESC LIMIT 200`,...args);
  return json({rows:rows.map(({total_unread,...row})=>row),unread:Number(rows[0]?.total_unread||0)});
 }
 if(method==='POST'){
  const o=await body(req);
  if(!['read','unread','all-read'].includes(o?.action))err('请选择有效操作');
  await limited(db,'system-messages:'+me,150,60000);
  if(o.action==='all-read'){
   // All currently authorized messages for this version, not just rendered page.
   await run(db,base+` INSERT INTO puppy_system_message_reads(uid,event_key,read_at) SELECT ?1,key,?2 FROM inbox WHERE 1 ON CONFLICT DO NOTHING`,...args);
  }else{
   const key=str(o.key,200,1);
   if(!await one(db,base+' SELECT 1 FROM inbox WHERE key=?4 LIMIT 1',...args,key))err('系统消息暂不可见',404);
   if(o.action==='read')await run(db,base+` INSERT INTO puppy_system_message_reads(uid,event_key,read_at) SELECT ?1,key,?2 FROM inbox WHERE key=?4 ON CONFLICT DO NOTHING`,...args,key);
   else await run(db,base+` DELETE FROM puppy_system_message_reads WHERE uid=?1 AND event_key IN(SELECT key FROM inbox WHERE key=?4)`,...args,key);
  }
  return json({ok:true});
 }
 err('页面不存在',404);
}
