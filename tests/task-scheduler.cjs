const {Miniflare}=require('miniflare'),fs=require('fs'),assert=require('node:assert/strict'),path=require('path');
(async()=>{
 // Test latest source without touching the shared generated release bundle.
 const assets=fs.readFileSync('dist/server/assets.mjs','utf8').replaceAll('export const ','const ');
 const modules=fs.readdirSync('modules').filter(n=>n.endsWith('-server.js')).sort().map(n=>fs.readFileSync('modules/'+n,'utf8')).join('\n;\n');
 let worker=fs.readFileSync('worker.mjs','utf8').replace(/^import .*assets\.mjs';\n/,'');
 // A synthetic-only clock route tests missed invocations without delaying real time.
 // It exists ONLY in this harness; it is never shipped in worker.mjs or dist.
 worker=worker.replace("const url=new URL(req.url),path=url.pathname,method=req.method,db=env.DB;","const url=new URL(req.url),path=url.pathname,method=req.method,db=env.DB; if(path==='/__test/sweep')return json(await taskSchedulerRun(db,Number(url.searchParams.get('time'))));");
 const file='tests/.task-scheduler-worker.tmp.js';fs.writeFileSync(file,assets+'\n'+modules+'\n'+worker);
 const secret='synthetic-test-secret-000000000000000000000000';
 let mf;try{
 mf=new Miniflare({modules:true,scriptPath:file,compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET'],bindings:{TASK_SCHEDULER_TOKEN:secret},unsafeTriggerHandlers:true});
 const db=await mf.getD1Database('DB');for(const f of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())for(const stmt of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(stmt.trim())await db.prepare(stmt.trim()).run();
 let checks=0;const req=async(url,method='GET',auth=null,data=null,status=200)=>{const h={};if(auth)h.Authorization='Bearer '+(typeof auth==='string'?auth:auth.token);if(data!==null)h['Content-Type']='application/json';const r=await mf.dispatchFetch('http://localhost'+url,{method,headers:h,body:data===null?undefined:JSON.stringify(data)});const j=await r.json();assert.equal(r.status,status,url+' '+JSON.stringify(j));checks++;return j};
 const reg=nickname=>req('/api/register','POST',null,{nickname,password:'scheduler-test-00000',adult:true},201);
 const a=await reg('结算主人'),b=await reg('结算狗狗'),c=await reg('另一只狗狗'),other=await reg('普通访客');
 const pair=async dog=>{await req('/api/users/'+dog.uid+'/friend','PUT',a);await req('/api/users/'+a.uid+'/friend','PUT',dog);const p=await req('/api/relationships/proposals','POST',a,{other:dog.uid,role:'owner',terms:{}},201);await req('/api/relationships/proposals/'+p.id,'POST',dog,{action:'accept',version:p.version,terms:{}});return (await req('/api/relationships','GET',dog)).relations.find(x=>x.owner===a.uid).id};
 const rb=await pair(b),rc=await pair(c);
 for(const [dog,rid] of [[b,rb],[c,rc]])await req('/api/tools/task/permission','POST',dog,{scope:'dog:'+rid,enabled:true,consent:true});
 const run=async(sql,...params)=>db.prepare(sql).bind(...params).run();
 const one=async(sql,...params)=>db.prepare(sql).bind(...params).first();
 const all=async(sql,...params)=>(await db.prepare(sql).bind(...params).all()).results;
 const T=Date.now(),DAY=86400000,epoch=Math.floor((T+28800000)/DAY)*DAY-28800000;
 let seq=0;
 const seed=async({rid=rb,start=T-3600000,end=T-1000,publish=start-1,accepted=start-1,title='预约任务',kind='task',repeat='once',reward=0,overdue=0,follow='',hours=2,cancelled=null,participation=1}={})=>{
  const nonce='scheduler-test-'+(++seq);
  await run("INSERT INTO puppy_tasks(owner,title,description,kind,visibility,response_mode,review_mode,repeat_mode,publish_at,start_at,end_at,reward,overdue_coins,followup_title,followup_hours,source_nonce,created,cancelled,rule_version) VALUES(?,?,'',?,'private','confirm','manual',?,?,?,?,?,?,?,?,?,?,?,2)",a.uid,title,kind,repeat,publish,start,end,reward,overdue,follow,hours,nonce,publish,cancelled);
  const id=(await one('SELECT id FROM puppy_tasks WHERE source_nonce=?',nonce)).id;
  await run('INSERT INTO puppy_task_targets(task_id,relation_id,participation,accepted_at) VALUES(?,?,?,?)',id,rid,participation,accepted);return id
 };
 const credit=async(rid,n)=>run('INSERT INTO puppy_coin_ledger(relation_id,amount,reason,created,nonce) VALUES(?,?,?,?,?)',rid,n,'测试充值',Date.now(),'test-scheduler-credit-'+(++seq));
 const balance=async rid=>(await one('SELECT COALESCE(SUM(amount),0) AS n FROM puppy_coin_ledger WHERE relation_id=?',rid)).n;
 const state=async(id,rid=rb,period='once')=>(await one('SELECT state,rest_skipped FROM puppy_task_entries WHERE task_id=? AND relation_id=? AND period=?',id,rid,period))?.state;
 const freshRun=()=>req('/api/internal/task-settle','POST',secret);
 const fakeRun=time=>req('/__test/sweep?time='+time);
 const drain=async time=>{for(let i=0;i<50;i++){const r=await fakeRun(time);if(!r.more)return}throw Error('cursor did not drain')};
 const chargeCount=async id=>(await one('SELECT COUNT(*) n FROM puppy_coin_ledger WHERE nonce LIKE ?','task-overdue:'+id+':%')).n;

 // Endpoint cannot be triggered by a regular user, query token, or invalid auth/method.
 await req('/api/internal/task-settle','GET',secret,null,404);
 await req('/api/internal/task-settle','POST',null,null,404);
 await req('/api/internal/task-settle','POST','bad-secret',null,404);
 await req('/api/internal/task-settle','POST',other,null,404);
 await req('/api/internal/task-settle?token='+secret,'POST',null,null,404);

 // No task list page is ever opened: concurrent job runs settle one expiry only.
 await credit(rb,10);const due=await seed({overdue:5});
 await Promise.all([freshRun(),freshRun()]);
 assert.equal(await state(due),'overdue');assert.equal(await balance(rb),5);assert.equal(await chargeCount(due),1);
 await freshRun();assert.equal(await balance(rb),5);assert.equal(await chargeCount(due),1);

 // No coins means no charge, including on replay after a later credit.
 const zero=await seed({rid:rc,overdue:5});await Promise.all([freshRun(),freshRun()]);
 assert.equal(await state(zero,rc),'overdue');assert.equal(await chargeCount(zero),0);await credit(rc,9);await freshRun();assert.equal(await balance(rc),9);assert.equal(await chargeCount(zero),0);

 // Miniflare's local-only scheduled event simulator invokes the standard Worker cron handler.
 const nativeDue=await seed({rid:rc,overdue:0});
 const native=await mf.dispatchFetch('http://localhost/cdn-cgi/handler/scheduled?cron=synthetic');
 assert.equal(native.status,200);checks++;assert.equal(await state(nativeDue,rc),'overdue');

 // Existing submitted or completed check-ins are never treated as missing.
 const pending=await seed({overdue:3,reward:4});await run("INSERT INTO puppy_task_entries(task_id,relation_id,period,state,submitted_at) VALUES(?,?,'once','submitted',?)",pending,rb,T-2000);
 await freshRun();assert.equal(await state(pending),'submitted');assert.equal(await chargeCount(pending),0);
 // Two reviewers, one reward in the immutable ledger, even while expiry is checked.
 const approve=()=>req('/api/tools/task/'+pending+'/'+rb+'/once/approve','POST',a,{},200);
 const settled=await Promise.allSettled([approve(),approve(),freshRun()]);
 assert.ok(settled.some(x=>x.status==='fulfilled'));assert.equal(await state(pending),'done');assert.equal((await one('SELECT COUNT(*) n FROM puppy_coin_ledger WHERE nonce=?',`task-reward:${pending}:${rb}:once`)).n,1);assert.equal(await balance(rb),9);

 // Failed review after a prior cursor advanced over a submitted entry is still settled.
 const reviewed=await seed({overdue:2});await run("INSERT INTO puppy_task_entries(task_id,relation_id,period,state,submitted_at) VALUES(?,?,'once','submitted',?)",reviewed,rb,T-2000);await freshRun();
 await run("UPDATE puppy_task_entries SET state='failed' WHERE task_id=? AND relation_id=?",reviewed,rb);await freshRun();assert.equal(await state(reviewed),'overdue');assert.equal(await chargeCount(reviewed),1);

 // Rest at the actual deadline is honored even after rest has ended by the next run.
 const rested=await seed({rid:rc,start:T-60000,end:T-30000,overdue:3,follow:'不应生成'});
 await run('INSERT INTO puppy_task_rest(dog,started_at,ended_at,emergency) VALUES(?,?,?,1)',c.uid,T-45000,T-15000);
 await freshRun();assert.equal(await state(rested,rc),'skipped');assert.equal((await one('SELECT rest_skipped FROM puppy_task_entries WHERE task_id=?',rested)).rest_skipped,1);assert.equal(await chargeCount(rested),0);assert.equal((await one('SELECT COUNT(*) n FROM puppy_tasks WHERE source_nonce LIKE ?','task-followup:'+rested+':%')).n,0);

 // An expiry during an account suspension remains safe after the account is restored.
 const suspendedDue=await seed({rid:rc,start:T-12000,end:T-5000,overdue:3,follow:'停用中不应生成'});
 await run('UPDATE users SET suspended=1,suspended_at=?,suspension_reason=? WHERE uid=?',T-10000,'测试停用',c.uid);
 await run("UPDATE users SET suspended=0,suspended_at=NULL,suspension_reason='' WHERE uid=?",c.uid);
 await freshRun();assert.equal(await state(suspendedDue,rc),'skipped');assert.equal(await chargeCount(suspendedDue),0);
 assert.equal((await one('SELECT COUNT(*) n FROM puppy_tasks WHERE source_nonce LIKE ?','task-followup:'+suspendedDue+':%')).n,0);
 assert.equal((await one('SELECT rest_skipped FROM puppy_task_entries WHERE task_id=?',suspendedDue)).rest_skipped,0);
 // Still-suspended accounts do not receive a debit.
 const activeSuspended=await seed({rid:rc,start:T-18000,end:T-10000,overdue:3});
 await run('UPDATE users SET suspended=1,suspended_at=?,suspension_reason=? WHERE uid=?',T-15000,'测试停用',c.uid);
 await freshRun();assert.equal(await state(activeSuspended,rc),'skipped');assert.equal(await chargeCount(activeSuspended),0);
 await run("UPDATE users SET suspended=0,suspended_at=NULL,suspension_reason='' WHERE uid=?",c.uid);

 // Cancelled, opted-out, future, and explicitly skipped dates remain untouched.
 const cancelled=await seed({cancelled:T-10000,overdue:3});const optout=await seed({participation:-1,overdue:3});const future=await seed({start:T+10000,end:T+60000,overdue:3});
 const recurr=await seed({repeat:'daily',start:epoch-DAY+1000,end:epoch-DAY+2000,overdue:0});
 const previous=new Date(epoch-DAY+28800000).toISOString().slice(0,10);await run('INSERT INTO puppy_task_skips(task_id,period) VALUES(?,?)',recurr,previous);
 await freshRun();for(const id of [cancelled,optout,future])assert.equal(await state(id),undefined);assert.equal(await state(recurr,rb,previous),undefined);

 // Automatic follow-up gets its full new window at the time of catchup, not at old deadline.
 const source=await seed({rid:rc,overdue:4,follow:'自动补做',hours:2,start:T-10*DAY,end:T-9*DAY});
 await Promise.all([freshRun(),freshRun()]);
 const penalties=await all('SELECT * FROM puppy_tasks WHERE source_nonce LIKE ?','task-followup:'+source+':%');assert.equal(penalties.length,1);const pen=penalties[0];assert.ok(pen.end_at-pen.start_at===7200000&&pen.start_at>=T);assert.equal(await chargeCount(source),0);assert.equal((await one('SELECT participation FROM puppy_task_targets WHERE task_id=? AND relation_id=?',pen.id,rc)).participation,1);
 await drain(pen.end_at+1);assert.equal(await state(pen.id,rc),'overdue');assert.equal(await chargeCount(pen.id),1);

 // Persistent periodic cursor survives a long outage; repeated bounded runs catch up
 // all elapsed periods after first initialization, rather than dropping them at 31 days.
 const recurring=await seed({repeat:'daily',rid:rb,start:epoch+1,end:epoch+1000,overdue:0});
 const first=epoch+1001;await drain(first);
 const long=first+40*DAY;await drain(long);const allPeriods=(await one('SELECT COUNT(*) n FROM puppy_task_entries WHERE task_id=?',recurring)).n;assert.equal(allPeriods,41);
 await drain(long);assert.equal((await one('SELECT COUNT(*) n FROM puppy_task_entries WHERE task_id=?',recurring)).n,41);
 // Repeating weekdays use calendar eligibility.
 const weekdays=await seed({repeat:'weekdays',rid:rb,start:epoch+1,end:epoch+1000,overdue:0});
 await drain(first+7*DAY);
 const weeks=await all('SELECT period FROM puppy_task_entries WHERE task_id=?',weekdays);
 assert.ok(weeks.length>=5&&weeks.length<=6);for(const row of weeks)assert.ok([1,2,3,4,5].includes(new Date(row.period+'T00:00Z').getUTCDay()));

 // Validate relationship revocation at settlement time.
 const ended=await seed({rid:rb,overdue:7});
 await req('/api/relationships/'+rb+'/end','POST',b,{});await freshRun();assert.equal(await chargeCount(ended),0);
 console.log('PASS '+checks+' scheduler/API checks; concurrent debits/rewards, zero balance replay, manual review, rest, skips, cancellation, automatic penalty, missed runs, recurrence, authorization');
 }finally{if(mf)await mf.dispose();fs.rmSync(file,{force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
