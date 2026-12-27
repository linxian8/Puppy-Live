// Authenticated local-device polling. All messages are generic; current authorization is
// checked again at delivery, including read markers, mute, blocks, and group membership.
const notificationMaxAge=24*3600000;
const notificationPageSize=100;
async function notificationGenerateTasks(db,me,time){
 // A scheduled publication receives its cursor only after becoming due. No existing
 // cursor is skipped by an unpublished task, and a single publication is delivered once.
 await run(db,`INSERT INTO puppy_notification_events(recipient,actor,kind,ref,relation_id,created)
 SELECT r.dog,r.owner,'task_published',t.id,r.id,t.publish_at
 FROM puppy_task_targets q JOIN puppy_tasks t ON t.id=q.task_id JOIN relationships r ON r.id=q.relation_id
 JOIN users u ON u.uid=r.dog
 WHERE r.dog=? AND r.owner=t.owner AND r.active=1 AND ${pairVisible('r')}
 AND u.alerts=1 AND q.participation IN(0,1) AND t.cancelled IS NULL
 AND t.publish_at>=MAX(?,(SELECT started FROM puppy_notification_config LIMIT 1),COALESCE((SELECT enabled_at FROM puppy_notification_user_state WHERE uid=r.dog),0),COALESCE((SELECT enabled_at FROM puppy_notification_peer_state WHERE recipient=r.dog AND actor=r.owner),0)) AND t.publish_at<=?
 AND (t.repeat_mode<>'once' OR t.end_at>?)
 AND (t.rule_version=1 OR EXISTS(SELECT 1 FROM puppy_task_permissions p WHERE p.relation_id=r.id AND p.enabled=1))
 AND NOT EXISTS(SELECT 1 FROM mute WHERE src=r.dog AND dst=r.owner)
 ON CONFLICT(recipient,kind,ref,detail) DO NOTHING`,me,time-notificationMaxAge,time,time);
}
async function notificationApi(db,me,path,method,req){
 if(path!=='/api/notifications'||method!=='GET')err('页面不存在',404);
 const raw=new URL(req.url).searchParams.get('cursor');
 if(raw!==null&&(!/^\d{1,16}$/.test(raw)||!Number.isSafeInteger(Number(raw))))err('无效消息游标');
 const time=now(),cutoff=time-notificationMaxAge;
 const settings=await one(db,'SELECT alerts FROM users WHERE uid=?',me);
 if(!settings)err('请先登录',401);
 // Device bootstrap never replays queued history. Generate due tasks before reading the high water.
 if(settings.alerts)await notificationGenerateTasks(db,me,time);
 // Keep bounded recent references; no content is stored. Deleting does not reuse AUTOINCREMENT ids.
 await run(db,'DELETE FROM puppy_notification_events WHERE recipient=? AND created<?',me,time-7*notificationMaxAge);
 if(raw===null){const top=await one(db,'SELECT COALESCE(MAX(id),0) cursor FROM puppy_notification_events WHERE recipient=?',me);return json({cursor:top.cursor,events:[],hasMore:false})}
 const cursor=Number(raw);
 const rows=await all(db,`WITH batch AS (
 SELECT e.* FROM puppy_notification_events e WHERE e.recipient=? AND e.id>? ORDER BY e.id LIMIT ?
 )
 SELECT e.id,e.created,e.kind,
 CASE WHEN cm.message_id IS NOT NULL THEN 'contract' WHEN rm.message_id IS NOT NULL OR pe.message_id IS NOT NULL THEN 'relationship'
 WHEN e.kind IN('friend_request','friend_accept') THEN 'friend' WHEN e.kind LIKE 'task_%' THEN 'task'
 WHEN e.kind='dm' THEN 'chat' ELSE e.kind END type,
 CASE WHEN e.created>=? AND EXISTS(SELECT 1 FROM users u WHERE u.uid=e.recipient AND u.alerts=1)
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=e.recipient AND b.dst=e.actor) OR (b.dst=e.recipient AND b.src=e.actor))
 AND NOT EXISTS(SELECT 1 FROM mute b WHERE b.src=e.recipient AND b.dst=e.actor)
 AND (
 (e.kind='dm' AND m.dst=e.recipient AND m.src=e.actor AND m.read_at IS NULL AND ${dmHistoryVisible('m','e.recipient','e.actor')}
 AND (cm.message_id IS NULL OR EXISTS(SELECT 1 FROM puppy_contracts c JOIN relationships r ON r.id=c.relation_id
 WHERE c.id=cm.contract_id AND c.relation_id=cm.relation_id AND r.active=1 AND ${pairVisible('r')}
 AND ((r.owner=e.recipient AND r.dog=e.actor) OR (r.dog=e.recipient AND r.owner=e.actor))
 AND c.shared=1 AND c.state NOT IN('draft','revoked')))
 AND (pe.message_id IS NULL OR EXISTS(SELECT 1 FROM relationships r WHERE r.id=pe.relation_id AND ((r.owner=e.recipient AND r.dog=e.actor) OR (r.dog=e.recipient AND r.owner=e.actor)) AND pe.actor=e.actor AND ${pairVisible('r')}))
 AND (rm.message_id IS NULL OR EXISTS(SELECT 1 FROM relationship_proposals p
 WHERE p.id=rm.proposal_id AND ((p.owner=e.recipient AND p.dog=e.actor) OR (p.dog=e.recipient AND p.owner=e.actor)) AND ${pairVisible('p')})))
 OR (e.kind='group' AND EXISTS(SELECT 1 FROM puppy_group_messages gm JOIN puppy_group_members g ON g.owner=gm.owner AND g.uid=e.recipient
 WHERE gm.id=e.ref AND gm.src=e.actor AND g.active=1 AND g.muted=0 AND gm.id>g.read_after AND ${groupEligible('g')} AND ${groupMessageVisible('gm','g')}))
 OR (e.kind='friend_request' AND EXISTS(SELECT 1 FROM friendships f WHERE f.lo=min(e.recipient,e.actor) AND f.hi=max(e.recipient,e.actor)
 AND f.status='pending' AND f.requester=e.actor AND CAST(f.created AS TEXT)=e.detail))
 OR (e.kind='friend_accept' AND EXISTS(SELECT 1 FROM friendships f WHERE f.lo=min(e.recipient,e.actor) AND f.hi=max(e.recipient,e.actor)
 AND f.status='accepted' AND f.requester=e.recipient AND CAST(f.created AS TEXT)=e.detail))
 OR (e.kind LIKE 'task_%' AND EXISTS(SELECT 1 FROM puppy_tasks t JOIN puppy_task_targets q ON q.task_id=t.id AND q.relation_id=e.relation_id
 JOIN relationships r ON r.id=q.relation_id WHERE t.id=e.ref AND t.owner=r.owner AND r.active=1 AND ${pairVisible('r')}
 AND q.participation IN(0,1)
 AND (t.rule_version=1 OR EXISTS(SELECT 1 FROM puppy_task_permissions p WHERE p.relation_id=r.id AND p.enabled=1))
 AND ((e.kind='task_submission' AND r.owner=e.recipient AND r.dog=e.actor) OR
 (e.kind IN('task_published','task_result') AND r.dog=e.recipient AND r.owner=e.actor))
 AND (e.kind<>'task_published' OR (t.cancelled IS NULL AND t.publish_at<=? AND (t.repeat_mode<>'once' OR t.end_at>?)))))
 ) THEN 1 ELSE 0 END allowed
 FROM batch e
 LEFT JOIN messages m ON e.kind='dm' AND m.id=e.ref
 LEFT JOIN puppy_contract_message cm ON cm.message_id=m.id
 LEFT JOIN relationship_message rm ON rm.message_id=m.id
 LEFT JOIN puppy_relationship_end_events pe ON pe.message_id=m.id
 ORDER BY e.id`,me,cursor,notificationPageSize+1,cutoff,time,time);
 const bodyFor=(r)=>r.type==='contract'?'有一份契约消息，打开查看。':r.type==='relationship'?'有一条关系消息，打开查看。':r.kind==='friend_request'?'你收到一条好友申请。':r.kind==='friend_accept'?'有一位好友接受了申请。':r.kind==='task_published'?'有一项新任务，打开查看。':r.kind==='task_submission'?'有一条任务动态，打开查看。':r.kind==='task_result'?'任务有新的进展，打开查看。':r.type==='group'?'你收到一条群聊消息。':'你收到一条新消息。';
 const page=rows.slice(0,notificationPageSize),events=page.filter(r=>r.allowed).map(r=>({id:r.id,type:r.type,title:'Puppy Live',body:bodyFor(r),created:r.created}));
 return json({cursor:page.length?page.at(-1).id:cursor,events,hasMore:rows.length>notificationPageSize});
}
