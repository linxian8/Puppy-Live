const {Miniflare}=require('miniflare'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 let worker=fs.readFileSync('worker.mjs','utf8').replace(/^import .*assets\.mjs';\n/,'');
 // Independent source fixture can run before packaging; final integration must contain the route.
 if(!worker.includes("return await notificationApi(")&&!worker.includes("return notificationApi(")){
  if(process.env.NOTIFICATION_ISOLATED!=='1')throw Error('notification API route missing');
  worker=worker.replace('const me=s.uid;', "const me=s.uid;if(path==='/api/notifications'&&method==='GET')return await notificationApi(db,me,path,method,req);");
 }
 const src="const HOME='',APP='',CSS='',CLIENT='',CACHE='',TOOLS='',TOOLS_CSS='',APK='',RELEASE={};\n"+fs.readdirSync('modules').filter(x=>x.endsWith('-server.js')).sort().map(x=>fs.readFileSync('modules/'+x,'utf8')).join('\n;\n')+'\n'+worker;
 const mf=new Miniflare({modules:true,script:src,compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});let n=0;try{
 const db=await mf.getD1Database('DB');
 const files=fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort();
 for(const f of files)for(const stmt of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(stmt.trim())await db.prepare(stmt.trim()).run();
 const call=async(path,method='GET',auth=null,data=null,status=200)=>{const headers={};if(auth)headers.Authorization='Bearer '+auth.token;let body;if(data!==null){headers['Content-Type']='application/json';body=JSON.stringify(data)}const r=await mf.dispatchFetch('http://local/api'+path,{method,headers,body});const j=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(j));n++;return j};
 const run=(q,...args)=>db.prepare(q).bind(...args).run();
 const reg=nickname=>call('/register','POST',null,{nickname,password:'testpass-2026',adult:true},201);
 const a=await reg('私密姓名甲'),b=await reg('私密姓名乙'),c=await reg('第三人'),d=await reg('外部用户');
 const cursor=new Map;
 const poll=async(u,bootstrap=false)=>{const p=await call('/notifications'+(bootstrap?'':'?cursor='+(cursor.get(u.uid)||0)),'GET',u);assert.ok(Number.isSafeInteger(p.cursor));assert.equal(typeof p.hasMore,'boolean');for(const row of p.events){assert.deepEqual(Object.keys(row).sort(),['body','created','id','title','type']);assert.equal(row.title,'Puppy Live');assert.ok(!JSON.stringify(row).includes('私密'));assert.ok(!JSON.stringify(row).includes(String(a.uid)));assert.ok(!JSON.stringify(row).includes(String(b.uid)))}cursor.set(u.uid,p.cursor);return p.events};
 const types=(events)=>events.map(x=>x.type);
 const friends=async(x,y)=>{await call('/users/'+y.uid+'/friend','PUT',x);await call('/users/'+x.uid+'/friend','PUT',y,{accept:true})};
 await call('/notifications','GET',null,null,401);await call('/notifications?cursor=-1','GET',b,null,400);await call('/notifications?cursor=1.1','GET',b,null,400);
 // Bootstrap does not flood an existing install.
 await call('/users/'+b.uid+'/friend','PUT',a);
 assert.deepEqual(await poll(b,true),[]);assert.deepEqual(await poll(b),[]);
 await poll(a,true);await poll(c,true);await poll(d,true);
 await call('/users/'+a.uid+'/friend','PUT',b,{accept:true});await call('/users/'+a.uid+'/friend','PUT',b,{accept:true});assert.deepEqual(types(await poll(a)),['friend']);assert.deepEqual(await poll(d),[]);
 await call('/users/'+c.uid+'/friend','PUT',a);assert.deepEqual(types(await poll(c)),['friend']);await call('/users/'+a.uid+'/friend','PUT',c,{accept:true});assert.deepEqual(types(await poll(a)),['friend']);
 const dm=(from,to,nonce,body='私密内容',status=201)=>call('/chats/'+to.uid,'POST',from,{body,nonce},status);
 const before=cursor.get(b.uid);
 await dm(a,b,'notify0001');await dm(a,b,'notify0001','私密内容',200);
 const first=await poll(b);assert.deepEqual(types(first),['chat']);assert.deepEqual(await poll(b),[]);
 const replay=await call('/notifications?cursor='+before,'GET',b);assert.deepEqual(replay.events,first);assert.deepEqual(await poll(d),[]);
 await dm(a,b,'notify0002');await call('/chats/'+a.uid,'GET',b);assert.deepEqual(await poll(b),[]);
 await dm(a,b,'notify0003');await call('/users/'+a.uid+'/mute','PUT',b);await dm(a,b,'notify0004');await call('/users/'+a.uid+'/mute','DELETE',b);assert.deepEqual(await poll(b),[]);
 await dm(a,b,'notify0005');await call('/me','PATCH',b,{alerts:false});await dm(a,b,'notify0006');assert.deepEqual(await poll(b),[]);await call('/me','PATCH',b,{alerts:true});assert.deepEqual(await poll(b),[]);
 await dm(a,b,'notify0007');assert.deepEqual(types(await poll(b)),['chat']);
 const relate=async(dog,kind='create')=>{const p=await call('/relationships/proposals','POST',a,{other:dog.uid,role:'owner',kind,terms:{}},201);assert.deepEqual(types(await poll(dog)),['relationship']);await call('/relationships/proposals/'+p.id,'POST',dog,{action:'accept',version:p.version,terms:{}});assert.deepEqual(types(await poll(a)),['relationship']);return (await call('/relationships','GET',dog)).relations.find(x=>x.owner===a.uid).id};
 const rb=await relate(b),rc=await relate(c);
 const group='/groups/'+a.uid;
 const groupSend=(from,nonce)=>call(group,'POST',from,{body:'私密群聊内容',nonce},201);
 const groupSettings=(u,action,data={})=>call(group+'/settings','POST',u,{action,...data});
 await groupSend(a,'groupnotify1');assert.deepEqual(types(await poll(b)),['group']);assert.deepEqual(types(await poll(c)),['group']);assert.deepEqual(await poll(a),[]);assert.deepEqual(await poll(d),[]);
 await groupSend(a,'groupnotify2');await groupSettings(b,'mute',{muted:true});await groupSend(a,'groupnotify3');await groupSettings(b,'mute',{muted:false});assert.deepEqual(await poll(b),[]);await poll(c);
 await groupSend(a,'groupnotify4');await call(group,'GET',b);assert.deepEqual(await poll(b),[]);await poll(c);
 await groupSend(a,'groupnotify5');await groupSettings(b,'leave');await groupSend(a,'groupnotify6');await groupSettings(b,'join');assert.deepEqual(await poll(b),[]);await poll(c);
 await groupSend(a,'groupnotify7');assert.deepEqual(types(await poll(b)),['group']);await poll(c);
 await call('/users/'+c.uid+'/block','PUT',b);await groupSend(c,'groupnotify8');assert.deepEqual(await poll(b),[]);assert.deepEqual(types(await poll(a)),['group']);await call('/users/'+c.uid+'/block','DELETE',b);
 const contract='/tools/contract/'+rb;
 let result=await call(contract,'POST',a,{action:'invite',revision:0,day:'2025-06-01',words:'私密契约内容',consent:true});
 assert.deepEqual(types(await poll(b)),['contract']);assert.deepEqual(await poll(c),[]);assert.deepEqual(await poll(d),[]);
 result=await call(contract,'POST',b,{action:'submit',id:result.current.id,revision:result.current.revision,signature:'私密签名',consent:true});assert.deepEqual(types(await poll(a)),['contract']);
 result=await call(contract,'POST',a,{action:'approve',id:result.current.id,revision:result.current.revision,consent:true});assert.deepEqual(types(await poll(b)),['contract']);
 await dm(a,b,'notifyforged','有一份新的契约邀请');assert.deepEqual(types(await poll(b)),['chat']);
 result=await call(contract,'POST',a,{action:'amend',id:result.current.id,revision:result.current.revision,day:'2025-06-01',words:'私密修改内容',consent:true});
 await call(contract,'POST',b,{action:'revoke',id:result.current.id,revision:result.current.revision});assert.deepEqual(await poll(b),[]);
 const task='/tools/task';
 await call(task+'/permission','POST',b,{scope:'dog:'+rb,enabled:true,consent:true});
 let seq=0;const make=(extra={})=>call(task,'POST',a,{title:'私密任务标题',description:'私密说明',kind:'task',visibility:'private',response:'confirm',review:'manual',repeat:'once',start:Date.now()-60000,end:Date.now()+3600000,publish:null,targets:[rb],reward:0,nonce:'notify-task-'+(++seq),...extra},201);
 const t=(await make()).id;assert.deepEqual(types(await poll(b)),['task']);assert.deepEqual(await poll(c),[]);assert.deepEqual(await poll(d),[]);assert.deepEqual(await poll(b),[]);
 await call(task+'/'+t+'/'+rb+'/once/submit','POST',b,{confirm:true});assert.deepEqual(types(await poll(a)),['task']);
 await call(task+'/'+t+'/'+rb+'/once/approve','POST',a,{});assert.deepEqual(types(await poll(b)),['task']);
 const future=Date.now()+100000,scheduled=(await make({publish:future,start:future,end:future+3600000})).id;assert.deepEqual(await poll(b),[]);
 // Simulate arrival of scheduled publish time without waiting or changing production state.
 await run('UPDATE puppy_tasks SET publish_at=?,start_at=? WHERE id=?',Date.now(),Date.now()-10000,scheduled);assert.deepEqual(types(await poll(b)),['task']);assert.deepEqual(await poll(b),[]);
 await call('/me','PATCH',b,{alerts:false});await make();await new Promise(r=>setTimeout(r,50));await call('/me','PATCH',b,{alerts:true});assert.deepEqual(await poll(b),[]);
 await make();await call(task+'/permission','POST',b,{scope:'dog:'+rb,enabled:false});assert.deepEqual(await poll(b),[]);
 await groupSend(a,'groupnotify9');await call('/relationships/'+rb+'/end','POST',b,{});assert.deepEqual(await poll(b),[]);
 await dm(a,b,'notifyblocked');await call('/users/'+a.uid+'/block','PUT',b);assert.deepEqual(await poll(b),[]);
 console.log('PASS '+n+' notification API checks: scope/auth, bootstrap, dedup/cursor, read/mute/alerts, friendship, relationship, contract, group rejoin/block, scheduled tasks, permission and end');
 }finally{await mf.dispose()}
})().catch(e=>{console.error(e);process.exitCode=1});
