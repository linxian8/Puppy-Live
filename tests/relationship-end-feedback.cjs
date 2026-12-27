const {Miniflare}=require('miniflare'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const mf=new Miniflare({modules:true,scriptPath:'dist/server/index.js',compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});
 let n=0;
 try{
  const db=await mf.getD1Database('DB');
  for(const f of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())for(const stmt of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(stmt.trim())await db.prepare(stmt.trim()).run();
  const call=async(path,method='GET',auth=null,data=null,status=200)=>{
   const headers={};if(auth)headers.Authorization='Bearer '+auth.token;if(data!==null)headers['Content-Type']='application/json';
   const r=await mf.dispatchFetch('http://local/api'+path,{method,headers,body:data===null?undefined:JSON.stringify(data)});const j=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(j));n++;return j;
  };
  const reg=nickname=>call('/register','POST',null,{nickname,password:'synthetic-end-test',adult:true},201);
  const a=await reg('甲'),b=await reg('乙'),z=await reg('陌生人');
  const friends=async()=>{await call('/users/'+b.uid+'/friend','PUT',a);await call('/users/'+a.uid+'/friend','PUT',b,{accept:true})};
  const relate=async(owner,dog,kind='create')=>{
   const p=await call('/relationships/proposals','POST',owner,{other:dog.uid,role:'owner',kind,terms:{}},201);
   await call('/relationships/proposals/'+p.id,'POST',dog,{action:'accept',version:p.version,terms:{}});
   return (await call('/relationships','GET',owner)).relations.find(r=>r.owner===owner.uid&&r.dog===dog.uid);
  };
  let cursor=new Map;
  const bootstrap=async u=>cursor.set(u.uid,(await call('/notifications','GET',u)).cursor);
  const poll=async u=>{const j=await call('/notifications?cursor='+(cursor.get(u.uid)||0),'GET',u);cursor.set(u.uid,j.cursor);return j.events};
  const detail=(r,u,status=200)=>call('/relationships/'+r.id,'GET',u,null,status);
  const end=(r,u,status=200)=>call('/relationships/'+r.id+'/end','POST',u,{},status);
  await friends();let r=await relate(a,b);
  await bootstrap(a);await bootstrap(b);await bootstrap(z);
  await detail(r,z,404);await end(r,z,404);
  // Concurrent ending of a directional relation generates exactly one durable receipt.
  await Promise.all([end(r,b),end(r,b)]);
  const ended=await detail(r,a);assert.equal(ended.active,0);assert.equal(ended.end_history.length,1);assert.equal(ended.end_history[0].actor,b.uid);
  assert.deepEqual((await poll(a)).map(x=>x.type),['relationship']);assert.deepEqual(await poll(a),[]);assert.deepEqual(await poll(b),[]);assert.deepEqual(await poll(z),[]);
  let rec=(await call('/chats/'+b.uid,'GET',a)).messages.filter(x=>x.end_relation_id===r.id);assert.equal(rec.length,1);assert.equal(rec[0].body,'Puppy 关系已解除');assert.equal(rec[0].end_version,ended.version);
  const ctx=await call('/chat-search?context=1&kind=dm&conversation='+b.uid+'&message='+rec[0].id,'GET',a);assert.equal(ctx.messages.find(x=>x.id===rec[0].id).end_relation_id,r.id);
  assert.equal((await call('/chat-search?q='+encodeURIComponent('Puppy 关系已解除'),'GET',z)).messages.length,0);
  // Manual message can never impersonate a system receipt.
  await call('/chats/'+b.uid,'POST',a,{nonce:'forged-end-test',body:'Puppy 关系已解除'},201);
  assert.ok((await call('/chats/'+a.uid,'GET',b)).messages.some(x=>x.body==='Puppy 关系已解除'&&!x.end_relation_id));
  r=await relate(a,b,'restore');assert.equal((await detail(r,b)).end_history.length,1);
  await bootstrap(a);await bootstrap(b);
  await call('/users/'+b.uid+'/mute','PUT',a);await end(r,b);assert.deepEqual(await poll(a),[]);
  assert.equal((await detail(r,a)).end_history.length,2);
  await call('/users/'+b.uid+'/mute','DELETE',a);assert.deepEqual(await poll(a),[]);
  // Confirmed friend deletion ends both directional records once, without opening old capabilities.
  r=await relate(a,b,'restore');const reverse=await relate(b,a);
  await bootstrap(a);await bootstrap(b);
  await call('/users/'+b.uid+'/friend','DELETE',a,null,409);
  await call('/users/'+b.uid+'/friend?end_relations=1','DELETE',a);
  assert.equal((await detail(r,b)).end_history[0].ending,'friendship');
  assert.equal((await detail(reverse,b)).end_history[0].actor,a.uid);
  assert.deepEqual((await poll(b)).map(x=>x.type),['relationship','relationship']);
  await call('/tools/device/dog/'+r.id,'GET',b,null,404);
  await friends();r=await relate(a,b,'restore');await bootstrap(a);await bootstrap(b);
  await call('/users/'+b.uid+'/block','PUT',a);await detail(r,b,404);assert.deepEqual(await poll(b),[]);
  await call('/users/'+b.uid+'/block','DELETE',a);
  assert.equal((await detail(r,b)).active,0);assert.equal((await detail(r,b)).end_history.length,3);
  console.log('PASS '+n+' end receipt API checks; both directions, idempotence, restoration, forged text, private push, mute, block and revoked sharing');
 }finally{await mf.dispose()}
})().catch(e=>{console.error(e);process.exitCode=1});
