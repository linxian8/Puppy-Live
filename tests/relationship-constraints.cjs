const {Miniflare}=require('miniflare'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const mf=new Miniflare({modules:true,scriptPath:process.env.PUPPY_WORKER_TEST||'dist/server/index.js',compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});
 let checks=0;
 try{
  const db=await mf.getD1Database('DB');
  for(const file of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())for(const stmt of fs.readFileSync('drizzle/'+file,'utf8').split('--> statement-breakpoint'))if(stmt.trim())await db.prepare(stmt.trim()).run();
  const call=async(path,method='GET',auth=null,body=null,status=200)=>{
   const h={};if(auth)h.Authorization='Bearer '+auth.token;let payload;
   if(body){h['Content-Type']='application/json';payload=JSON.stringify(body)}
   const r=await mf.dispatchFetch('http://localhost/api'+path,{method,headers:h,body:payload});const j=await r.json();
   if(Array.isArray(status))assert.ok(status.includes(r.status),path+' '+r.status+' '+JSON.stringify(j));else assert.equal(r.status,status,path+' '+JSON.stringify(j));
   checks++;return {...j,httpStatus:r.status};
  };
  const reg=name=>call('/register','POST',null,{nickname:name,password:'testpass-2000',adult:true},201);
  const a=await reg('约定甲'),b=await reg('约定乙'),c=await reg('约定丙'),d=await reg('约定丁'),e=await reg('约定戊'),f=await reg('约定己');
  const friend=async(x,y)=>{await call('/users/'+y.uid+'/friend','PUT',x,null,[200,201]);await call('/users/'+x.uid+'/friend','PUT',y,null,[200,201])};
  const start=(x,y,role,terms={},kind,status=201)=>call('/relationships/proposals','POST',x,{other:y.uid,role,terms,kind},status);
  const respond=(x,p,action,terms={},status=200)=>call('/relationships/proposals/'+p.id,'POST',x,{action,version:p.version,terms},status);
  const list=x=>call('/relationships','GET',x);
  const relation=async(x,y,role)=>{const owner=role==='owner'?x:y,dog=role==='owner'?y:x;return (await list(x)).relations.find(r=>r.owner===owner.uid&&r.dog===dog.uid)};
  const end=async(x,y,role)=>{const r=await relation(x,y,role);assert.ok(r?.active);await call('/relationships/'+r.id+'/end','POST',x,{})};
  const allFlags={owner_no_owner:true,owner_no_dog:true,dog_no_owner:true,dog_no_dog:true};
  await friend(a,b);await friend(a,c);await friend(b,c);await friend(a,d);
  // Restrictive new terms must take prior unrestricted edges into account.
  const p=await start(a,b,'owner');await respond(b,p,'accept');
  await start(a,c,'owner',{owner_no_dog:true},undefined,409);
  await start(a,c,'dog',{dog_no_dog:true},undefined,409);
  await start(b,c,'owner',{owner_no_owner:true},undefined,409);
  await start(b,c,'dog',{dog_no_owner:true},undefined,409);
  // Neither failed counter nor failed proposal writes a revision or history event.
  let q=await start(a,c,'owner');
  await respond(c,q,'counter',{owner_no_dog:true},409);
  let current=await call('/relationships/proposals/'+q.id,'GET',a);
  assert.equal(current.version,1);assert.equal(current.history.length,1);assert.equal(current.status,'pending');
  await respond(c,q,'accept');
  await start(a,b,'owner',{owner_no_dog:true},'revise',409);
  assert.equal((await relation(a,b,'owner')).owner_no_dog,0);
  // Once mutually accepted, all four restrictions also restrict future edges in the other direction.
  await end(a,c,'owner');
  q=await start(a,b,'owner',allFlags,'revise');await respond(b,q,'accept');
  await start(a,d,'owner',{},undefined,409);
  await start(a,d,'dog',{},undefined,409);
  await start(b,c,'owner',{},undefined,409);
  await start(b,c,'dog',{},undefined,409);
  await start(b,a,'owner',{},undefined,409);
  await start(a,c,'owner',{},'restore',409);
  // Exact edited relation is excluded from counting itself. Other pairs stay independent.
  q=await start(a,b,'owner',allFlags,'revise');await respond(b,q,'accept');
  await friend(e,f);q=await start(e,f,'owner');await respond(f,q,'accept');
  // Relax both sides' terms and restore a previously ended edge; only accepted agreement applies.
  q=await start(a,b,'owner',{},'revise');await respond(b,q,'accept');
  q=await start(a,c,'owner',{},'restore');await respond(c,q,'accept');
  await end(a,b,'owner');
  // Existing edge prohibits a restrictive restore; after ending it, restoration is possible.
  await start(a,b,'owner',{owner_no_dog:true},'restore',409);
  await end(a,c,'owner');
  q=await start(a,b,'owner',{owner_no_dog:true},'restore');await respond(b,q,'accept');
  await end(a,b,'owner');
  // Two simultaneously submitted exclusive invitations: final confirmation guard must serialize.
  const qa=await start(a,b,'owner',{owner_no_dog:true},'restore');
  const qc=await start(a,c,'owner',{owner_no_dog:true},'restore');
  const results=await Promise.all([respond(b,qa,'accept',{},[200,409]),respond(c,qc,'accept',{},[200,409])]);
  assert.deepEqual(results.map(r=>r.httpStatus).sort(),[200,409]);
  let active=(await list(a)).relations.filter(r=>r.active);assert.equal(active.length,1);
  const winner=active[0].dog===b.uid?b:c, loser=winner.uid===b.uid?c:b, losingProposal=loser.uid===b.uid?qa:qc;
  const failed=await call('/relationships/proposals/'+losingProposal.id,'GET',a);assert.equal(failed.status,'pending');
  await end(a,winner,'owner');await respond(loser,losingProposal,'accept');
  active=(await list(a)).relations.filter(r=>r.active);assert.equal(active.length,1);assert.equal(active[0].dog,loser.uid);
  // An open amendment can lose a race to a new relation accepted after proposal submission.
  q=await start(a,loser,'owner',{},'revise');await respond(loser,q,'accept');
  const amendment=await start(a,loser,'owner',{owner_no_dog:true},'revise');
  const later=await start(a,winner,'owner',{},'restore');await respond(winner,later,'accept');
  await respond(loser,amendment,'accept',{},409);
  assert.equal((await relation(a,loser,'owner')).owner_no_dog,0);
  // Both participants can renegotiate when a pending restrictive invitation becomes incompatible.
  const relaxed=await respond(loser,amendment,'counter',{});await respond(a,relaxed,'accept');
  assert.equal((await list(a)).relations.filter(r=>r.active).length,2);
  console.log('PASS '+checks+' relationship constraint/API checks, bidirectional limits, revisions, restores and concurrent confirmations');
 }finally{await mf.dispose()}
})().catch(e=>{console.error(e);process.exitCode=1});
