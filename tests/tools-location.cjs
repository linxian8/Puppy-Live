const fs=require('fs'),assert=require('node:assert/strict'),{Miniflare}=require('miniflare');
(async()=>{
 // Test the current location fragment without rebuilding shared dist during development.
 let script=fs.readFileSync('dist/server/index.js','utf8');
 const fragment=fs.readFileSync('modules/location-server.js','utf8');
 if(script.includes('async function locationApi(')){
  const start=script.indexOf('// Location is a explicit, revocable latest-position grant'),end=script.indexOf('\n;\n',start);
  assert.ok(start>=0&&end>start);script=script.slice(0,start)+fragment+script.slice(end)
 }else{
  script=script.replace('export default {async fetch',fragment+'\nexport default {async fetch').replace("if(path.startsWith('/api/relationships'))","if(path.startsWith('/api/tools/location'))return await locationApi(db,me,path,method,req,env);\nif(path.startsWith('/api/relationships'))");
 }
 const oldLogout="if(path==='/api/logout'&&method==='POST'){await run(db,'DELETE FROM sessions WHERE token=?',digest);return json({ok:true})}";
 script=script.replace(oldLogout,"if(path==='/api/logout'&&method==='POST'){if(typeof locationLogout==='function')await locationLogout(db,me,req);await run(db,'DELETE FROM sessions WHERE token=?',digest);return json({ok:true})}");
 const mf=new Miniflare({modules:true,script,compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});
 let checks=0;
 try{
 const db=await mf.getD1Database('DB');
 for(const filename of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort()){
  for(const stmt of fs.readFileSync('drizzle/'+filename,'utf8').split('--> statement-breakpoint'))if(stmt.trim())await db.prepare(stmt.trim()).run();
 }
 const call=async(path,method='GET',auth=null,body=null,status=200)=>{
  const headers={};if(auth)headers.Authorization='Bearer '+auth.token;
  if(body)headers['Content-Type']='application/json';
  const r=await mf.dispatchFetch('http://localhost/api'+path,{method,headers,body:body?JSON.stringify(body):undefined});
  const j=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(j));checks++;return j;
 };
 const reg=name=>call('/register','POST',null,{nickname:name,password:'location-test-2026',adult:true},201);
 const a=await reg('位置测试甲'),b=await reg('位置测试乙'),c=await reg('位置测试丙'),d=await reg('位置测试丁');
 const bind=async(x,y)=>{await call('/users/'+y.uid+'/friend','PUT',x);await call('/users/'+x.uid+'/friend','PUT',y);const p=await call('/relationships/proposals','POST',x,{other:y.uid,role:'owner',terms:{}},201);await call('/relationships/proposals/'+p.id,'POST',y,{action:'accept',version:p.version,terms:{}});return (await call('/relationships','GET',x)).relations.find(r=>r.owner===x.uid&&r.dog===y.uid).id;};
 const ab=await bind(a,b),ac=await bind(a,c),dbRel=await bind(d,b);
 const L='/tools/location',read=(u,role='owner',rid,status=200)=>call(L+'?role='+role+(rid?'&relation='+rid:''),'GET',u,null,status);
 const start=(u,rid,consent=true,status=201)=>call(L+'/start','POST',u,{relation:rid,consent},status);
 const fix=(u,rid,lease,lat=10,lon=12,status=200)=>call(L+'/fix','POST',u,{relation:rid,lease,lat,lon,accuracy:25},status);
 const stop=(u,rid,lease,status=200)=>call(L+'/stop','POST',u,{relation:rid,lease},status);
 await call(L+'?role=owner','GET',null,null,401);
 assert.equal((await read(a)).sessions.length,2);
 assert.equal((await read(a)).sessions.every(s=>!s.sharing&&!s.fix),true);
 await read(c,'dog',ab,404);await start(a,ab,true,404);await start(b,ac,true,404);await start(b,ab,false,400);
 const first=await start(b,ab),x=first.lease;
 assert.equal((await read(a)).sessions.find(s=>s.id===ab).sharing,true);
 assert.equal((await read(a)).sessions.find(s=>s.id===ab).fix,null);
 await fix(a,ab,x,10,12,404);await fix(c,ab,x,10,12,404);
 await fix(b,ab,x,100,20,400);await fix(b,ab,'not-a-lease',10,12,400);
 await fix(b,ab,x);
 let result=(await read(a)).sessions;
 assert.equal(result.find(s=>s.id===ab).fix.lat,10);assert.equal(result.find(s=>s.id===ac).fix,null);
 assert.equal((await read(b,'dog',ab)).sessions[0].fix.lon,12);
 assert.equal((await read(d)).sessions[0].fix,null);assert.equal((await read(c)).sessions.length,0);
 const summary=await call(L+'/summary?role=owner','GET',a);
 assert.equal(summary.sessions.find(s=>s.id===ab).updatedAt>0,true);assert.equal('fix'in summary.sessions[0],false);assert.equal('lease'in summary.sessions[0],false);
 await stop(c,ab,x,404);await stop(a,ab,x);await fix(b,ab,x,10,12,410);
 assert.equal((await read(a)).sessions.find(s=>s.id===ab).fix,null);
 const y=(await start(b,ab)).lease;const z=(await start(b,ab)).lease;
 assert.notEqual(y,z);await stop(b,ab,y);await fix(b,ab,y,10,12,410);await fix(b,ab,z,20,25);
 assert.equal((await read(a)).sessions.find(s=>s.id===ab).fix.lat,20);
 await db.prepare('UPDATE puppy_live_location SET expires=? WHERE relation_id=?').bind(Date.now()-1,ab).run();
 await fix(b,ab,z,20,25,410);assert.equal((await read(a)).sessions.find(s=>s.id===ab).sharing,false);
 const durable=await call(L+'/start','POST',b,{relation:ab,consent:true,persistent:true},201);
 await fix(b,ab,durable.lease,36,18);
 // Sharer uploads without any owner viewer. Switching account retains the last fix.
 const awaiter=(actor,action,lease=durable.lease,status=200)=>call(L+'/'+action,'POST',actor,{relation:ab,lease},status);
 const beforeSuspend=(await read(a)).sessions.find(s=>s.id===ab);
 await awaiter(a,'suspend',durable.lease,404);await awaiter(c,'resume',durable.lease,404);
 await awaiter(b,'suspend');
 const paused=(await read(a)).sessions.find(s=>s.id===ab);
 assert.equal(paused.suspended,true);assert.equal(paused.sharing,true);assert.equal(paused.online,false);assert.deepEqual(paused.fix,beforeSuspend.fix);assert.equal(paused.updatedAt,beforeSuspend.updatedAt);
 await fix(b,ab,durable.lease,37,19,409);await awaiter(b,'resume','f'.repeat(64),410);
 await awaiter(b,'resume');
 const resumed=(await read(a)).sessions.find(s=>s.id===ab);
 assert.equal(resumed.suspended,false);assert.equal(resumed.online,false);assert.deepEqual(resumed.fix,beforeSuspend.fix);
 await fix(b,ab,durable.lease,36,18);
 await db.prepare('UPDATE puppy_live_location SET expires=?,fixed_at=? WHERE relation_id=?').bind(Date.now()-1,Date.now()-240000,ab).run();
 const offline=(await read(a)).sessions.find(s=>s.id===ab);assert.equal(offline.sharing,true);assert.equal(offline.online,false);assert.equal(offline.fix.lat,36);assert.ok(offline.updatedAt);
 await db.prepare('UPDATE puppy_live_location SET fixed_at=? WHERE relation_id=?').bind(Date.now()-86410000,ab).run();
 const old=(await read(a)).sessions.find(s=>s.id===ab);assert.equal(old.fix,null);assert.ok(old.updatedAt);assert.equal(old.sharing,true);
 await fix(b,ab,durable.lease,42,19);assert.equal((await read(a)).sessions.find(s=>s.id===ab).online,true);
 await awaiter(b,'suspend');await stop(b,ab,durable.lease);await awaiter(b,'resume',durable.lease,410);await fix(b,ab,durable.lease,42,19,410);assert.equal((await read(a)).sessions.find(s=>s.id===ab).fix,null);
 const logoutLease=(await call(L+'/start','POST',c,{relation:ac,consent:true,persistent:true},201)).lease;
 await fix(c,ac,logoutLease,29,18);
 // Explicit logout fallback cannot clear another dog's grant or touch a newer lease.
 const keepLease=(await call(L+'/start','POST',b,{relation:dbRel,consent:true,persistent:true},201)).lease;await fix(b,dbRel,keepLease);
 await call('/logout','POST',c,{locationGrants:[{relation:ac,lease:logoutLease},{relation:dbRel,lease:keepLease}]});
 assert.equal((await read(a)).sessions.find(s=>s.id===ac).sharing,false);assert.equal((await read(d)).sessions.find(s=>s.id===dbRel).sharing,true);
 await stop(b,dbRel,keepLease);
 const t=(await call(L+'/start','POST',b,{relation:ab,consent:true,persistent:true},201)).lease;await fix(b,ab,t,42,11);
 await call('/relationships/'+ab+'/end','POST',a,{});
 assert.equal((await read(a)).sessions.some(s=>s.id===ab),false);await read(b,'dog',ab,404);assert.equal((await db.prepare('SELECT count(*) n FROM puppy_live_location WHERE relation_id=?').bind(ab).first()).n,0);
 // Another owner's relationship does not inherit location sharing.
 assert.equal((await read(b,'dog',dbRel)).sessions[0].sharing,false);
 const other=(await start(b,dbRel)).lease;await fix(b,dbRel,other);await call('/users/'+b.uid+'/block','PUT',d);await read(b,'dog',dbRel,404);
 assert.equal((await db.prepare('SELECT count(*) n FROM puppy_live_location').first()).n,0);
 console.log('PASS '+checks+' location/API checks: consent, active relationship scopes, revocation, restart token, expiry, relationship end and block; no location history.');
 }finally{await mf.dispose()}
})().catch(e=>{console.error(e);process.exitCode=1});

// Exercise collector lifecycle with synthetic browser callbacks, without real coordinates/devices.
const vm=require('node:vm');
(async()=>{
 const calls=[],cleared=[],context={
  serial:10,token:'test-token',screen:'role-tool',param:'location|dog:7',me:{uid:100},
  roleModules:{},roleWidgets:{},roleModuleActions:{},
  document:{hidden:false,addEventListener(){}},window:{addEventListener(){}},
  navigator:{geolocation:{clearWatch:id=>cleared.push(id)}},
  fetch:async(path,opt)=>{calls.push({path,body:JSON.parse(opt.body)});return {ok:true}},
  api:async path=>{calls.push({path});return {sessions:[]}},
  clearInterval(){},setInterval(){return 1},setTimeout(){},localStorage:{getItem(){return null},setItem(){}},$:()=>null,
  assert,cleared,calls,console
 };
 vm.createContext(context);
 const fragment=fs.readFileSync('modules/location-client.js','utf8');
 await vm.runInContext(fragment+`
 (async()=>{
  const v={ctx:{stamp:10,t:'test-token',owner:false,identity:'dog:7'},rows:[{id:7,fix:{lat:1,lon:2}}],epoch:0,pending:true,fetching:false,nativePaused:false,ready:true,map:{id:7},mapAllowed:true};
  locationView=v;
  const a={view:v,relation:7,lease:'first',t:'test-token',watch:4,timer:1};
  locationShare=a;
  locationNativePause();
  assert.equal(locationView,v);assert.equal(locationShare,null);assert.equal(v.pending,false);assert.equal(v.epoch,1);assert.equal(v.rows.length,0);assert.equal(v.map,null);assert.equal(v.mapAllowed,false);
  assert.equal(cleared.length,1);assert.equal(cleared[0],4);assert.equal(calls[0].path,'/api/tools/location/stop');assert.equal(calls[0].body.lease,'first');
  locationNativeResume();await Promise.resolve();assert.equal(v.nativePaused,false);
  assert.equal(calls.some(c=>c.path.includes('/start')),false);
  // A callback from a replaced collector must never revoke the current lease.
  const current={view:v,relation:7,lease:'second',t:'test-token',watch:5,timer:2};locationShare=current;
  await locPublish(a,{coords:{latitude:1,longitude:2,accuracy:5},timestamp:Date.now()});assert.equal(locationShare,current);
  serial++;locationRouteGuard();assert.equal(locationView,null);assert.equal(locationShare,null);
  assert.equal(calls.some(c=>c.body?.lease==='second'),true);
  assert.equal(locMapZoom(19),14);
 })()`,context);
 console.log('PASS location client lifecycle: pause/resume, stale callbacks, navigation stop, coarse map zoom.');
})().catch(e=>{console.error(e);process.exitCode=1});
