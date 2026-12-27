const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const lease='a'.repeat(64),lease2='c'.repeat(64),auth='b'.repeat(64),auth2='d'.repeat(64),started=[],stopped=[],suspended=[],requests=[],data={'puppy_location_grants_v1_101':JSON.stringify([{relation:7,lease}]),'puppy_location_grants_v1_102':JSON.stringify([{relation:9,lease:lease2}])};
 const markers=new Set(),active=new Set(),server=new Map([[7,{id:7,sharing:true,persistent:true,lease,suspended:false,auth}],[9,{id:9,sharing:true,persistent:true,lease:lease2,suspended:false,auth:auth2}]]);
 const native={permitted:()=>true,stopped:(r,l)=>markers.has(r+':'+l),start:(r,l,t)=>{assert.ok(!markers.has(r+':'+l));active.add(r);started.push([r,l,t])},suspend:(r,l)=>{active.delete(r);suspended.push([r,l])},stop:(r,l)=>{active.delete(r);markers.add(r+':'+l);stopped.push([r,l])}};
 let delayed=null,failStop=false;
 const ctx={token:auth,me:{uid:101},window:{PuppyLocation:native,addEventListener(){}},document:{hidden:false,addEventListener(){}},roleModules:{},roleWidgets:{},roleModuleActions:{},localStorage:{getItem:k=>data[k],setItem:(k,v)=>data[k]=v},
 request:async(path,method,body,t)=>{
  requests.push({path,method,body,t});const r=server.get(body?.relation??Number(path.split('relation=')[1]));
  if(!r||r.auth!==t)throw Object.assign(new Error('invalid relation'),{status:404});
  if(method==='GET'){if(delayed)await delayed;return{sessions:[{...r}]}}
  assert.equal(r.lease,body.lease);
  if(path.endsWith('/suspend'))r.suspended=true;
  else if(path.endsWith('/resume'))r.suspended=false;
  else throw Error(path);
  return{ok:true}
 },
 fetch:async(path,opt)=>{const body=JSON.parse(opt.body);requests.push({path,body,t:opt.headers.Authorization.slice(7)});if(failStop)return{ok:false};const r=server.get(body.relation);if(r?.lease===body.lease&&r.auth===opt.headers.Authorization.slice(7))server.delete(body.relation);return{ok:true}},
 clearInterval(){},setInterval(){},setTimeout(){},assert,console};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync('modules/location-client.js','utf8'),ctx);
 const run=s=>vm.runInContext(s,ctx);
 await run('locRestoreAccount()');assert.equal(started.length,1);assert.deepEqual(started[0],[7,lease,auth]);
 // Suspend A, switch to B immediately, and verify no cross-account resume.
 const suspendA=run('locAccountSuspend()');ctx.token=auth2;ctx.me={uid:102};await run('locRestoreAccount()');await suspendA;
 assert.deepEqual(suspended,[[7,lease]]);assert.equal(server.get(7).suspended,true);assert.equal(markers.size,0);assert.deepEqual(JSON.parse(data.puppy_location_grants_v1_101),[{relation:7,lease}]);assert.deepEqual([...active],[9]);assert.deepEqual(started[1],[9,lease2,auth2]);
 const suspendB=run('locAccountSuspend()');ctx.token=auth;ctx.me={uid:101};await run('locRestoreAccount()');await suspendB;
 assert.equal(server.get(9).suspended,true);assert.equal(server.get(7).suspended,false);assert.deepEqual([...active],[7]);assert.deepEqual(started[2],[7,lease,auth]);
 assert.equal(requests.filter(r=>r.path.endsWith('/resume')&&r.t===auth).length,1);
 // Pending server read from a replaced account cannot start a collector.
 let unlock;delayed=new Promise(r=>unlock=r);
 const stale=run('locRestoreAccount()');const suspendAgain=run('locAccountSuspend()');ctx.token=auth2;ctx.me={uid:102};delayed=null;await run('locRestoreAccount()');unlock();await stale;await suspendAgain;
 assert.deepEqual([...active],[9]);assert.equal(server.get(7).suspended,true);assert.equal(started.length,4);
 // Explicit stop including offline stop must never auto-restore.
 failStop=true;await run('locAccountStop()');assert.deepEqual([...active],[]);assert.equal(JSON.parse(data.puppy_location_grants_v1_102)[0].revoked,true);assert.equal(markers.has('9:'+lease2),true);
 const count=started.length;failStop=false;await run('locRestoreAccount()');assert.equal(started.length,count);assert.equal(server.has(9),false);assert.deepEqual(JSON.parse(data.puppy_location_grants_v1_102),[]);
 // A native notification stop for the other account also blocks restart.
 ctx.me={uid:101};ctx.token=auth;markers.add('7:'+lease);await run('locRestoreAccount()');assert.equal(started.length,count);assert.equal(server.has(7),false);assert.deepEqual(JSON.parse(data.puppy_location_grants_v1_101),[]);
 // Invalid/removed account stays revoked even after a fresh login.
 data.puppy_location_grants_v1_101=JSON.stringify([{relation:7,lease}]);server.set(7,{id:7,sharing:true,persistent:true,lease,suspended:true,auth});
 run('locForgetAccount(101)');await run('locRestoreAccount()');assert.equal(started.length,count);assert.equal(server.has(7),false);
 console.log('PASS location persistent grant: two-account suspend/restore, stale async guard, offline explicit stop, notification stop, account removal, account isolation');
})().catch(e=>{console.error(e);process.exitCode=1});
