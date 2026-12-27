const {Miniflare}=require('miniflare'),fs=require('fs'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
(async()=>{
 let source={scriptPath:'dist/server/index.js'};
 // Exercise the module alone during parallel development without modifying shared worker files.
 if(process.env.STATUS_ISOLATED==='1'){
  const base=execFileSync('git',['show','HEAD:worker.mjs'],{encoding:'utf8'}).replace(/^import .*assets\.mjs';\n/,'')
   .replace('export default {async fetch',fs.readFileSync('modules/status-server.js','utf8')+'\nexport default {async fetch')
   .replace("if(path.startsWith('/api/relationships'))","if(path.startsWith('/api/tools/status'))return await statusApi(db,me,path,method,req,env);\nif(path.startsWith('/api/relationships'))");
  source={script:"const HOME='',APP='',CSS='',CLIENT='',CACHE='',APK='',RELEASE={};\n"+base};
 }
 const mf=new Miniflare({modules:true,...source,compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});
 let checks=0;
 try{
  const db=await mf.getD1Database('DB');
  const migrations=fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort();
  for(const f of migrations)for(const s of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(s.trim())await db.prepare(s.trim()).run();
  const call=async(path,method='GET',actor=null,o=null,expect=200)=>{const headers={};if(actor)headers.Authorization='Bearer '+actor.token;
   if(o)headers['Content-Type']='application/json';
   const res=await mf.dispatchFetch('http://localhost/api'+path,{method,headers,body:o?JSON.stringify(o):undefined});
   const j=await res.json();assert.equal(res.status,expect,method+' '+path+' '+JSON.stringify(j));checks++;return j};
  const reg=nickname=>call('/register','POST',null,{nickname,password:'testpass-2000',adult:true},201);
  const owner=await reg('主人测试甲'),pet=await reg('小狗测试乙'),otherOwner=await reg('主人测试丙'),otherPet=await reg('小狗测试丁'),stranger=await reg('测试戊');
  const relate=async(o,d,kind='create')=>{
   await call('/users/'+d.uid+'/friend','PUT',o);await call('/users/'+o.uid+'/friend','PUT',d);
   const p=await call('/relationships/proposals','POST',o,{other:d.uid,role:'owner',terms:{},kind},201);
   await call('/relationships/proposals/'+p.id,'POST',d,{action:'accept',version:p.version,terms:{}});
   return (await call('/relationships','GET',o)).relations.find(x=>x.owner===o.uid&&x.dog===d.uid);
  };
  let a=await relate(owner,pet),b=await relate(otherOwner,pet),c=await relate(owner,otherPet);
  const rows=(actor,identity='owner')=>call('/tools/status?identity='+encodeURIComponent(identity),'GET',actor);
  const put=(actor,rel,tags,status=200)=>call('/tools/status/'+rel.id,'PUT',actor,{version:rel.version,tags},status);
  const del=(actor,rel,status=200)=>call('/tools/status/'+rel.id+'?version='+rel.version,'DELETE',actor,null,status);
  const tags=[{label:'戴锁中',icon:'🔒'},{label:'戴肛塞中',icon:'🟣'},{label:'玩玩具中',icon:'🧸'},{label:'窝在被子里',icon:'✨'}];
  await call('/tools/status?identity=owner','GET',null,null,401);
  assert.equal((await rows(owner)).rows.length,2);
  assert.equal((await rows(owner)).rows[0].tags.length,0);
  assert.equal((await rows(pet,'dog:'+a.id)).rows[0].tags.length,0);
  await put(owner,a,tags,404);
  await put(stranger,a,tags,404);
  await put(otherPet,a,tags,404);
  await call('/tools/status?identity=dog:'+a.id,'GET',stranger,null,404);
  await call('/tools/status?identity=dog:'+a.id,'GET',owner,null,404);
  await call('/tools/status?identity=personal','GET',pet,null,400);
  await put(pet,a,[],400);
  await put(pet,a,[{label:'休息',icon:'<svg>'}],400);
  await put(pet,a,[{label:'a · b',icon:'✨'}],400);
  await put(pet,a,[{label:'相同',icon:'✨'},{label:'相同',icon:'☕'}],400);
  await put(pet,a,[{label:'a'.repeat(41),icon:'✨'}],400);
  await call('/tools/status/'+a.id,'PUT',pet,{version:a.version+1,tags},409);
  const published=await put(pet,a,tags);assert.deepEqual(published.tags,tags);
  assert.ok(published.updated_at>0);
  let own=(await rows(owner)).rows;assert.deepEqual(own.find(x=>x.relationship_id===a.id).tags,tags);assert.deepEqual(own.find(x=>x.relationship_id===c.id).tags,[]);
  assert.deepEqual((await rows(otherOwner)).rows[0].tags,[]);
  assert.deepEqual((await rows(stranger)).rows,[]);
  assert.equal((await rows(pet,'dog:'+a.id)).rows[0].owner_name,'主人测试甲');
  const peerTags=[{label:'休息中',icon:'😴'}];
  await put(pet,b,peerTags);
  assert.deepEqual((await rows(otherOwner)).rows[0].tags,peerTags);
  await del(owner,a,404);
  await del(pet,a);assert.deepEqual((await rows(owner)).rows[0].tags,[]);
  assert.deepEqual((await rows(otherOwner)).rows[0].tags,peerTags);
  await put(pet,a,tags);
  await call('/relationships/'+a.id+'/end','POST',pet,{});
  assert.equal((await rows(owner)).rows.some(x=>x.relationship_id===a.id),false);
  await put(pet,a,tags,404);
  assert.equal((await db.prepare('SELECT 1 FROM puppy_relation_status WHERE relationship_id=?').bind(a.id).first()),null);
  const restored=await relate(owner,pet,'restore');assert.equal(restored.id,a.id);
  assert.deepEqual((await rows(owner)).rows.find(x=>x.relationship_id===a.id).tags,[]);
  await put(pet,a,tags,409);
  await put(pet,restored,tags);
  await call('/users/'+pet.uid+'/block','PUT',owner);
  assert.equal((await rows(owner)).rows.some(x=>x.relationship_id===a.id),false);
  assert.equal((await db.prepare('SELECT 1 FROM puppy_relation_status WHERE relationship_id=?').bind(a.id).first()),null);
  assert.deepEqual((await rows(otherOwner)).rows[0].tags,peerTags);
  console.log('PASS '+checks+' scoped status API checks, explicit sharing, custom tags, independent relationships, revoke/end/restore/block isolation');
 }finally{await mf.dispose()}
})().catch(e=>{console.error(e);process.exitCode=1});
