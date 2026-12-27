// Read-only monthly occurrence projection. The settlement engine continues to own writes.
function taskCalendarMonth(key){
 if(typeof key!=='string'||!/^20\d\d-(?:0[1-9]|1[0-2])$/.test(key))err('请选择有效月份');
 const start=Date.parse(key+'-01T00:00+08:00'),next=new Date(start+TASK_OFFSET);
 next.setUTCMonth(next.getUTCMonth()+1);
 return {start,end:+next-TASK_OFFSET};
}
async function taskCalendarList(db,me,scope,month){
 const sc=await taskScope(db,me,scope),time=now(),range=taskCalendarMonth(month);
 // Calendar contains only one's own assigned tasks. Public check-ins from other dogs remain in their existing separate tab.
 const targets=await all(db,`SELECT t.*,q.relation_id,q.participation,q.accepted_at,r.dog,u.nickname
 FROM puppy_tasks t JOIN puppy_task_targets q ON q.task_id=t.id JOIN relationships r ON r.id=q.relation_id JOIN users u ON u.uid=r.dog
 WHERE t.owner=? AND r.owner=t.owner AND ${taskActiveSQL} AND t.start_at<?
 AND (t.repeat_mode<>'once' OR t.end_at>?)
 AND (?=1 OR (t.publish_at<=? AND q.relation_id=?)) ORDER BY t.start_at,q.relation_id,t.id`,
 sc.owner,range.end,range.start,Number(sc.own),time,sc.relation||0);
 const firstDay=taskDay(range.start)-1,lastDay=taskDay(range.end)-1;
 const firstKey=taskDayKey(firstDay),lastKey=taskDayKey(lastDay);
 const entries=targets.length?await all(db,`SELECT e.task_id,e.relation_id,e.period,e.state,e.submitted_at,e.reviewed_at,e.rest_skipped
 FROM puppy_task_entries e JOIN puppy_tasks t ON t.id=e.task_id JOIN relationships r ON r.id=e.relation_id
 WHERE t.owner=? AND r.owner=t.owner AND ${taskActiveSQL} AND (?=1 OR r.id=?)
 AND (e.period='once' OR e.period BETWEEN ? AND ?)`,sc.owner,Number(sc.own),sc.relation||0,firstKey,lastKey):[];
 const skips=targets.length?await all(db,`SELECT s.task_id,s.period FROM puppy_task_skips s JOIN puppy_tasks t ON t.id=s.task_id
 WHERE t.owner=? AND s.period BETWEEN ? AND ?`,sc.owner,firstKey,lastKey):[];
 const rests=targets.length?await all(db,`SELECT z.* FROM puppy_task_rest z
 WHERE z.dog IN(SELECT r.dog FROM relationships r WHERE r.owner=? AND ${taskActiveSQL} AND (?=1 OR r.id=?))
 AND z.started_at<? AND (z.ended_at IS NULL OR z.ended_at>=?)`,sc.owner,Number(sc.own),sc.relation||0,Math.max(time,range.end),range.start):[];
 const entryMap=new Map(entries.map(x=>[x.task_id+':'+x.relation_id+':'+x.period,x]));
 const skipSet=new Set(skips.map(x=>x.task_id+':'+x.period));
 const restMap=new Map;
 for(const z of rests){if(!restMap.has(z.dog))restMap.set(z.dog,[]);restMap.get(z.dog).push(z)}
 const items=[];
 for(const t of targets){
  const periods=t.repeat_mode==='once'?[taskPeriod(t,'once')]:[];
  if(t.repeat_mode!=='once')for(let day=Math.max(firstDay,taskDay(t.start_at));day<=lastDay;day++){const p=taskPeriod(t,taskDayKey(day));if(p)periods.push(p)}
  const rs=restMap.get(t.dog)||[],resting=rs.some(z=>z.ended_at===null);
  for(const p of periods){
   if(p.start>=range.end||p.end<=range.start)continue;
   const a=entryMap.get(t.id+':'+t.relation_id+':'+p.period),skipped=skipSet.has(t.id+':'+p.period);
   // Occurrences after a cancellation were never scheduled. Recorded entries remain visible.
   if(t.cancelled!==null&&p.start>t.cancelled&&!a&&!skipped)continue;
   // For stopped assignments, do not project unrecorded future occurrences. Existing records remain.
   if(t.participation<0&&p.start>time&&!a&&!skipped)continue;
   let state=a?.state||(skipped||t.cancelled!==null?'cancelled':t.participation<0?'declined':t.participation===0?'invited':p.end<=time?'overdue':p.start>time||t.publish_at>time?'upcoming':'pending');
   const restDue=p.end<=time&&rs.some(z=>z.started_at<=p.end&&(z.ended_at===null||z.ended_at>p.end));
   if(restDue&&taskCanSettle(t,p,time)&&!skipped&&(!a||a.state==='failed'))state='skipped';
   else if(resting&&p.start<=time&&['pending','failed','upcoming'].includes(state))state='paused';
   // No eligible assignment before its deadline means no actual overdue obligation.
   if(!a&&state==='overdue'&&!taskCanSettle(t,p,time))state='declined';
   items.push({id:t.id,relation:t.relation_id,title:t.title,kind:t.kind,nickname:t.nickname,start:p.start,end:p.end,period:p.period,repeat:t.repeat_mode,publish:t.publish_at,state,restSkipped:!!a?.rest_skipped||(restDue&&state==='skipped'),submitted:a?.submitted_at||null,reviewed:a?.reviewed_at||null});
  }
 }
 return {month,time,items:items.sort((a,b)=>a.start-b.start||a.id-b.id||a.relation-b.relation)};
}
