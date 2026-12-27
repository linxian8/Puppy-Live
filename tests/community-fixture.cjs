const {Miniflare}=require('miniflare'),fs=require('fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
(async()=>{
const mf=new Miniflare({modules:true,scriptPath:'dist/server/index.js',compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});
let n=0;try{
 const db=await mf.getD1Database('DB');
 for(const file of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort()){
   
   for(const stmt of fs.readFileSync('drizzle/'+file,'utf8').split('--> statement-breakpoint'))if(stmt.trim())await db.prepare(stmt.trim()).run()
 }
 async function call(path,method='GET',auth=null,body=null,status=200,bytes=false){
  const headers={};if(auth)headers.Authorization='Bearer '+auth.token;if(body)headers['Content-Type']='application/json';
  const r=await mf.dispatchFetch('http://localhost/api'+path,{method,headers,body:body?JSON.stringify(body):undefined});
  const data=bytes?Buffer.from(await r.arrayBuffer()):await r.text();assert.equal(r.status,status,path+': '+String(data).slice(0,120));n++;return bytes?data:JSON.parse(data)
 }
 const a=await call('/register','POST',null,{nickname:'测试本人',password:'fixture-test-pass',adult:true},201);
 const b=await call('/register','POST',null,{nickname:'后来注册者',password:'test-password-1',adult:true},201);
 assert.equal((await call('/posts','GET',a)).length,0);
 assert.equal((await call('/posts','GET',b)).length,0);
 // Explicit synthetic fixture; no automatic allowlist or production seed.
 await db.prepare('INSERT INTO community_fixture_users VALUES(?,?,?,?,?,?)').bind(99999991,'示例账号','', '0'.repeat(64),'iVBORw0KGgo=',Date.now()).run();
 await db.prepare('INSERT INTO community_fixture_posts VALUES(?,?,?,?,?,?,?)').bind(800000000001,99999991,'测试标题','测试内容','日常交流',Date.now(),Date.now()).run();
 assert.equal((await call('/posts','GET',a)).length,0);
 const created=await db.prepare('SELECT created FROM users WHERE uid=?').bind(a.uid).first();
 await db.prepare('INSERT INTO community_fixture_viewers VALUES(?,?)').bind(a.uid,created.created).run();
 assert.equal((await call('/posts','GET',a)).length,1);
 assert.equal((await call('/posts','GET',b)).length,0);
 assert.equal((await call('/posts/800000000001','GET',a)).title,'测试标题');
 await call('/posts/800000000001','GET',b,null,404);
 await call('/posts/800000000001/like','PUT',a,null,403);
 await db.prepare('DELETE FROM community_fixture_viewers WHERE uid=?').bind(a.uid).run();
 assert.equal((await call('/posts','GET',a)).length,0);
 console.log('PASS '+n+' fixture API checks; empty default database, explicit synthetic fixture and per-account authorization, revoke verified.');
}finally{await mf.dispose()}})().catch(e=>{console.error(e);process.exitCode=1});
