const {Miniflare}=require('miniflare'),fs=require('fs'),assert=require('node:assert/strict');
// Can run against assembled distribution, or current source before APK build.
const source=process.env.TREE_TEST_SOURCE==='1';
const script=source?fs.readFileSync('dist/server/assets.mjs','utf8').replaceAll('export const ','const ')+'\n'+fs.readdirSync('modules').filter(x=>x.endsWith('-server.js')).sort().map(x=>fs.readFileSync('modules/'+x,'utf8')).join('\n;\n')+'\n'+fs.readFileSync('worker.mjs','utf8').replace(/^import .*assets\.mjs';\n/,''):null;
(async()=>{
 const mf=new Miniflare({modules:true,...(source?{script}:{scriptPath:'dist/server/index.js'}),compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});
 let checks=0;
 try{
  const db=await mf.getD1Database('DB');
  const migrate=async file=>{for(const stmt of fs.readFileSync('drizzle/'+file,'utf8').split('--> statement-breakpoint'))if(stmt.trim())await db.prepare(stmt.trim()).run()};
  // Pre-existing relation must be private after migration.
  await migrate('0000_social.sql');await migrate('0001_relationships.sql');
  // Friendship is independent from follows in Social.14. Apply its migration before fixtures.
  await migrate('0014_friends.sql');await migrate('0016_relationship_constraints.sql');await migrate('0019_admin.sql');await migrate('0041_relationship_end.sql');
  async function call(path,method='GET',auth=null,body=null,status=200){
   const h={};if(auth)h.Authorization='Bearer '+auth.token;if(body!==null)h['Content-Type']='application/json';
   const r=await mf.dispatchFetch('http://localhost/api'+path,{method,headers:h,body:body===null?undefined:JSON.stringify(body)});
   const j=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(j));checks++;return j;
  }
  const reg=nickname=>call('/register','POST',null,{nickname,password:'safe-test-1234',adult:true},201);
  const a=await reg('主人甲'),b=await reg('小狗乙'),c=await reg('小狗丙'),d=await reg('主人丁'),x=await reg('访客戊');
  const friends=async(owner,dog)=>{await call('/users/'+dog.uid+'/friend','PUT',owner);await call('/users/'+owner.uid+'/friend','PUT',dog)};
  const pair=async(owner,dog,kind,notice1=true,notice2=true)=>{
   await friends(owner,dog);
   const p=await call('/relationships/proposals','POST',owner,{other:dog.uid,role:'owner',kind,terms:{},...(notice1?{tree_notice:true}:{})},201);
   await call('/relationships/proposals/'+p.id,'POST',dog,{action:'accept',version:p.version,terms:{},...(notice2?{tree_notice:true}:{})});
   return (await call('/relationships','GET',owner)).relations.find(r=>r.owner===owner.uid&&r.dog===dog.uid).id
  };
  // Simulate legacy already-established rows before the default migration.
  const legacyPair=async(owner,dog)=>{
   await friends(owner,dog);
   return (await db.prepare('INSERT INTO relationships(owner,dog,version,active,created,updated) VALUES(?,?,1,1,1,1) RETURNING id').bind(owner.uid,dog.uid).first()).id
  };
  const ab=await legacyPair(a,b),ac=await legacyPair(a,c),bd=await legacyPair(b,d),dbid=await legacyPair(d,b);
  await migrate('0012_tree.sql');
  const get=(actor,subject=actor,status=200)=>call('/tree/'+subject.uid,'GET',actor,null,status);
  const show=(actor,id,shown,status=200)=>call('/tree/visibility/'+id,'POST',actor,{shown},status);
  // An existing explicit hide and an existing missing consent remain private after the new default.
  await show(a,ab,true);await show(b,ab,false);
  await migrate('0015_tree_default.sql');
  assert.equal((await get(a)).settings.find(r=>r.id===ab).mine,true);
  assert.equal((await get(b)).settings.find(r=>r.id===ab).mine,false);
  assert.equal((await get(x,c)).trees.length,0);
  const roots=g=>g.trees.map(t=>t.owner.uid);
  const leaves=(g,owner)=>g.trees.find(t=>t.owner.uid===owner.uid)?.dogs.map(p=>p.uid)||[];
  assert.deepEqual(roots(await get(a)),[a.uid]);
  assert.deepEqual(leaves(await get(a),a).sort(),[b.uid,c.uid].sort());
  assert.deepEqual(new Set(roots(await get(b))),new Set([a.uid,b.uid,d.uid]));
  assert.deepEqual(leaves(await get(b),a),[b.uid]); // direct, but no private sibling disclosure
  assert.deepEqual((await get(a)).settings.map(r=>r.shown),[false,false]);
  for(const other of [a,b,c,d]){const g=await get(x,other);assert.equal(g.trees.length,0);assert.equal('settings'in g,false)}
  await call('/tree/'+a.uid,'GET',null,null,401);
  await show(x,ab,true,404);await show(c,ab,true,404);await show(a,ab,'true',400);
  await show(a,ab,true);await show(a,ab,true);
  assert.equal((await get(a)).settings.find(r=>r.id===ab).mine,true);
  assert.equal((await get(b)).settings.find(r=>r.id===ab).mine,false);
  assert.equal((await get(x,a)).trees.length,0);
  await show(b,ab,true);
  let g=await get(x,a);assert.deepEqual(roots(g),[a.uid]);assert.deepEqual(leaves(g,a),[b.uid]);assert.equal('settings'in g,false);
  assert.deepEqual(Object.keys(g.trees[0].dogs[0]).sort(),['avatar','nickname','uid']);
  assert.deepEqual(roots(await get(x,b)),[a.uid]);
  await show(a,ac,true);assert.deepEqual(leaves(await get(x,a),a),[b.uid]);
  await show(c,ac,true);assert.deepEqual(leaves(await get(x,b),a).sort(),[b.uid,c.uid].sort());
  assert.deepEqual(leaves(await get(b),a).sort(),[b.uid,c.uid].sort());
  await show(b,ab,false);
  assert.equal((await get(x,b)).trees.length,0);
  assert.deepEqual(leaves(await get(x,a),a),[c.uid]);
  assert.equal((await get(a)).settings.find(r=>r.id===ab).shown,false);
  await show(b,ab,true);
  await show(b,bd,true);await show(d,bd,true);
  await show(d,dbid,true);await show(b,dbid,true);
  assert.deepEqual(new Set(roots(await get(x,b))),new Set([a.uid,b.uid,d.uid]));
  // Viewer blocking an otherwise public member suppresses that branch.
  await call('/users/'+c.uid+'/block','PUT',x);
  assert.deepEqual(leaves(await get(x,a),a),[b.uid]);await get(x,c,404);
  await call('/users/'+c.uid+'/block','DELETE',x);assert.deepEqual(leaves(await get(x,a),a).sort(),[b.uid,c.uid].sort());
  await call('/relationships/'+ab+'/end','POST',b,{});await show(a,ab,true,404);
  assert.deepEqual(leaves(await get(x,a),a),[c.uid]);
  assert.deepEqual(roots(await get(x,a)),[a.uid]);
  assert.equal((await get(a)).settings.some(r=>r.id===ab),false);
  const restored=await pair(a,b,'restore');assert.equal(restored,ab);
  assert.equal((await get(a)).settings.find(r=>r.id===ab).mine,false);
  assert.equal((await get(b)).settings.find(r=>r.id===ab).mine,false);
  assert.deepEqual(leaves(await get(x,a),a),[c.uid]);
  await show(a,ab,true);await show(b,ab,true);
  // A direct block ends relationship and deletes previous consent.
  await call('/users/'+a.uid+'/block','PUT',b);await get(b,a,404);assert.deepEqual(leaves(await get(x,a),a),[c.uid]);
  await call('/users/'+a.uid+'/block','DELETE',b);
  assert.equal((await get(a)).settings.some(r=>r.id===ab),false);
  assert.equal(await db.prepare('SELECT count(*) n FROM relationship_tree_visibility WHERE relation_id=?').bind(ab).first('n'),0);
  // No private edge leakage via direct requests from unrelated profiles.
  assert.equal((await get(x,c)).trees[0].dogs.some(p=>p.uid===b.uid),false);
  // Newly accepted relations start public, with no extra opt-in step.
  const f=await reg('主人己'),h=await reg('小狗庚');
  const fh=await pair(f,h);
  let fresh=(await get(f)).settings.find(r=>r.id===fh);
  assert.equal(fresh.mine,true);assert.equal(fresh.peer,true);assert.equal(fresh.shown,true);
  assert.deepEqual(leaves(await get(x,f),f),[h.uid]);
  assert.deepEqual(roots(await get(x,h)),[f.uid]);
  await show(h,fh,false);
  assert.equal((await get(x,f)).trees.length,0);
  assert.equal((await get(x,h)).trees.length,0);
  await show(f,fh,true); // The other party's hide cannot be overridden.
  assert.equal((await get(x,f)).trees.length,0);
  await show(h,fh,true);assert.deepEqual(leaves(await get(x,f),f),[h.uid]);
  await call('/relationships/'+fh+'/end','POST',h,{});
  await show(f,fh,true,404);
  assert.equal((await get(x,f)).trees.length,0);
  assert.equal(await pair(f,h,'restore'),fh);
  assert.equal((await get(f)).settings.find(r=>r.id===fh).mine,false);
  assert.equal((await get(h)).settings.find(r=>r.id===fh).mine,false);
  assert.equal((await get(x,f)).trees.length,0);
  await show(f,fh,true);await show(h,fh,true);
  await call('/users/'+f.uid+'/block','PUT',h);
  assert.equal((await get(x,f)).trees.length,0);await show(f,fh,true,404);
  // Old APK notice absent on either side: retain private defaults.
  const i=await reg('主人辛'),j=await reg('小狗壬');
  const ij=await pair(i,j,undefined,false,true);
  assert.equal((await get(i)).settings.find(r=>r.id===ij).shown,false);
  assert.equal((await get(x,i)).trees.length,0);
  const ji=await pair(j,i,undefined,true,false);
  assert.equal((await get(i)).settings.find(r=>r.id===ji).shown,false);
  assert.equal((await get(x,j)).trees.length,0);

  // Counter proposal resets acknowledgement to the new proposer; new acceptance then permits display.
  const k=await reg('主人癸'),l=await reg('小狗甲');
  await friends(k,l);
  let invitation=await call('/relationships/proposals','POST',k,{other:l.uid,role:'owner',terms:{}},201);
  invitation=await call('/relationships/proposals/'+invitation.id,'POST',l,{action:'counter',version:invitation.version,terms:{},tree_notice:true});
  await call('/relationships/proposals/'+invitation.id,'POST',k,{action:'accept',version:invitation.version,tree_notice:true});
  assert.deepEqual(leaves(await get(x,k),k),[l.uid]);
  const m=await reg('主人乙'),n=await reg('小狗丙');
  await friends(m,n);
  invitation=await call('/relationships/proposals','POST',m,{other:n.uid,role:'owner',terms:{},tree_notice:true},201);
  invitation=await call('/relationships/proposals/'+invitation.id,'POST',n,{action:'counter',version:invitation.version,terms:{}});
  await call('/relationships/proposals/'+invitation.id,'POST',m,{action:'accept',version:invitation.version,tree_notice:true});
  assert.equal((await get(x,m)).trees.length,0);

  // Previously accepted private records cannot become public by any unrelated request.
  assert.equal((await get(x,i)).trees.length,0);
  console.log('PASS '+checks+' tree API checks; existing privacy preserved, versioned default visibility, legacy APK, counter disclosure, multi-identity trees, independent hide/show, block and restore.');
 }finally{await mf.dispose()}
})().catch(e=>{console.error(e);process.exitCode=1});
