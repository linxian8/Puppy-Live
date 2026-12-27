// Server-side task expiry sweep. The same atomic settlement is used by the legacy
// taskList fallback; schedulers never need a visitor session or a client-provided clock.
const TASK_SETTLE_LIMIT=12;

function taskSchedulerNext(t,after){
 // Inclusive end threshold; accepted_at/publish_at are strict eligibility bounds.
 after=Math.max(after,t.accepted_at+1,t.publish_at+1);
 if(t.repeat_mode==='once')return t.end_at>=after?taskPeriod(t,'once'):null;
 let d=taskDay(t.start_at)+Math.max(0,Math.ceil((after-t.end_at)/TASK_DAY));
 while(!taskEligible(d,t.repeat_mode))d++;
 return taskPeriod(t,taskDayKey(d));
}
function taskSchedulerInitial(t,time){
 // Preserve the legacy 31-day lookback for previously unscheduled recurring assignments.
 // Once a cursor is initialized, every later missed period is retained irrespective of age.
 const legacyDayShift=Math.max(0,taskDay(time)-31-taskDay(t.start_at));
 return taskSchedulerNext(t,t.repeat_mode==='once'?-Infinity:t.end_at+legacyDayShift*TASK_DAY);
}
async function taskSchedulerCursor(db,t,next){
 // Atomic, monotone checkpoint. Stale requests cannot overwrite a new participation epoch.
 await run(db,`INSERT INTO puppy_task_settlement_cursor(task_id,relation_id,accepted_at,next_end)
 SELECT q.task_id,q.relation_id,q.accepted_at,? FROM puppy_task_targets q
 WHERE q.task_id=? AND q.relation_id=? AND q.participation=1 AND q.accepted_at=?
 ON CONFLICT(task_id,relation_id) DO UPDATE SET accepted_at=excluded.accepted_at,next_end=excluded.next_end
 WHERE puppy_task_settlement_cursor.accepted_at<>excluded.accepted_at OR
 (puppy_task_settlement_cursor.next_end IS NOT NULL AND (excluded.next_end IS NULL OR excluded.next_end>puppy_task_settlement_cursor.next_end))`,
 next?.end??null,t.id,t.relation_id,t.accepted_at);
}
async function taskSchedulerRun(db,time=now(),limit=TASK_SETTLE_LIMIT){
 // A fixed, small batch prevents an arbitrarily large sweep on a single request.
 const cap=Math.max(1,Math.min(TASK_SETTLE_LIMIT,Number(limit)||TASK_SETTLE_LIMIT));
 let checked=0,settled=0;
 const failedEnd="CASE WHEN t.repeat_mode='once' THEN t.end_at ELSE t.end_at+CAST(julianday(e.period)-julianday(date((t.start_at+28800000)/1000,'unixepoch')) AS INTEGER)*86400000 END";
 // A submitted manual task is not penalized before review, even when the cursor
 // has already passed the deadline. If rejected after expiry, this indexed scan
 // recovers a failed review even if its immediate settlement was interrupted.
 const reviews=await all(db,`SELECT t.*,q.relation_id,q.participation,q.accepted_at,e.period AS failed_period FROM puppy_task_entries e
 JOIN puppy_tasks t ON t.id=e.task_id JOIN puppy_task_targets q ON q.task_id=e.task_id AND q.relation_id=e.relation_id
 JOIN relationships r ON r.id=q.relation_id WHERE e.state='failed' AND t.cancelled IS NULL AND t.owner=r.owner
 AND q.participation=1 AND q.accepted_at<(${failedEnd}) AND t.publish_at<(${failedEnd}) AND (${failedEnd})<=?
 AND ${taskActiveSQL} AND NOT EXISTS(SELECT 1 FROM puppy_task_skips s WHERE s.task_id=t.id AND s.period=e.period)
 ORDER BY (${failedEnd}),t.id,q.relation_id LIMIT ?`,time,cap);
 for(const t of reviews){
  checked++;
  const p=taskPeriod(t,t.failed_period);
  if(p&&await taskSettle(db,t,p,t.relation_id,time))settled++;
 }
 // Keyed by next due time; settled historical one-offs no longer appear in the scan.
 // A missing cursor or participation change lazily initializes the applicable schedule.
 while(checked<cap){
  const candidates=await all(db,`SELECT t.*,q.relation_id,q.participation,q.accepted_at,
 c.accepted_at AS cursor_epoch,c.next_end AS cursor_end
 FROM puppy_tasks t JOIN puppy_task_targets q ON q.task_id=t.id JOIN relationships r ON r.id=q.relation_id
 LEFT JOIN puppy_task_settlement_cursor c ON c.task_id=t.id AND c.relation_id=q.relation_id
 WHERE t.cancelled IS NULL AND t.owner=r.owner AND ${taskActiveSQL}
 AND q.participation=1 AND t.publish_at<? AND q.accepted_at<?
 AND ((c.accepted_at IS NULL OR c.accepted_at<>q.accepted_at) AND t.end_at<=? OR
      (c.accepted_at=q.accepted_at AND c.next_end IS NOT NULL AND c.next_end<=?))
 ORDER BY CASE WHEN c.accepted_at=q.accepted_at THEN c.next_end ELSE t.end_at END,t.id,q.relation_id LIMIT ?`,time,time,time,time,cap-checked);
  if(!candidates.length)break;
  for(const t of candidates){
   checked++;
   const same=t.cursor_epoch===t.accepted_at;
   const p=same?taskSchedulerNext(t,t.cursor_end):taskSchedulerInitial(t,time);
   if(!p||p.end>time){await taskSchedulerCursor(db,t,p);continue}
   if(await taskSettle(db,t,p,t.relation_id,time))settled++;
   await taskSchedulerCursor(db,t,t.repeat_mode==='once'?null:taskSchedulerNext(t,p.end+1));
  }
 }
 return {checked,settled,more:checked>=cap};
}

// Native Worker handler for a trusted Cron Trigger, whenever the host supports one.
// Delayed invocations use actual server time to catch up, not a supplied timestamp.
function taskScheduled(event,env,ctx){
 const work=taskSchedulerRun(env.DB).then(result=>{console.log('task-settlement',JSON.stringify(result));return result});
 if(ctx&&typeof ctx.waitUntil==='function')ctx.waitUntil(work);
 return work;
}
async function taskSchedulerAuthorized(req,env){
 const secret=env.TASK_SCHEDULER_TOKEN;
 const auth=req.headers.get('Authorization')||'';
 if(typeof secret!=='string'||secret.length<32||auth.length>4096||!auth.startsWith('Bearer '))return false;
 const digest=async str=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(str)));
 const [a,b]=await Promise.all([digest(secret),digest(auth.slice(7))]);
 let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];
 return diff===0;
}
// Public Site dispatch cannot authorize the job by itself. A dedicated runtime secret
// is required, separate from any account token; the request cannot choose task IDs or time.
async function taskSchedulerApi(req,env){
 if(req.method!=='POST'||!await taskSchedulerAuthorized(req,env))return json({error:'页面不存在'},404);
 try{return json({ok:true,...await taskSchedulerRun(env.DB)})}
 catch(ex){console.error('task-settlement failed',ex?.message||'error');return json({error:'任务结算暂时失败，请稍后重试'},503)}
}
