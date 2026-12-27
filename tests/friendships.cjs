const {Miniflare}=require('miniflare'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const mf=new Miniflare({modules:true,scriptPath:'dist/server/index.js',compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});
 let n=0;try{
 const db=await mf.getD1Database('DB'),migrate=async files=>{for(const f of files)for(const s of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(s.trim())await db.prepare(s.trim()).run()};
 const files=fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort();
 const q=(sql,...args)=>db.prepare(sql).bind(...args).run();
 const call=async(path,method='GET',u=null,data=null,status=200)=>{const headers={};if(u)headers.Authorization='Bearer '+u.token;if(data)headers['Content-Type']='application/json';const r=await mf.dispatchFetch('http://local/api'+path,{method,headers,body:data?JSON.stringify(data):undefined});const j=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(j));n++;return j};
 await migrate(files.filter(x=>x<'0014_friends.sql'));
 const reg=nickname=>call('/register','POST',null,{nickname,password:'synthetic-test-pass',adult:true},201);
 const a=await reg('甲'),b=await reg('乙'),c=await reg('丙'),d=await reg('丁');
 const t=Date.now();
 await q('INSERT INTO follows VALUES(?,?,?),(?,?,?),(?,?,?)',a.uid,b.uid,t,b.uid,a.uid,t,a.uid,d.uid,t);
 await q('INSERT INTO relationships(owner,dog,version,active,created,updated) VALUES(?,?,1,1,?,?)',a.uid,c.uid,t,t);
 await migrate(files.filter(x=>x>='0014_friends.sql'));
 const endpoint=u=>'/users/'+u.uid+'/friend';
 const profile=(u,v)=>call('/users/'+v.uid,'GET',u);
 assert.equal((await profile(a,b)).friend,1);assert.equal((await profile(a,c)).friend,1);assert.equal((await profile(a,d)).friend,0);
 await call('/users/'+b.uid+'/follow','DELETE',a);
 assert.equal((await profile(a,b)).friend,1);
 await call(endpoint(d),'PUT',a);assert.equal((await profile(d,a)).friend_request,'incoming');
 await call(endpoint(a)+'?pending_only=1','DELETE',d);
 await call(endpoint(a),'PUT',d,{accept:true},409);
 await call(endpoint(d),'PUT',a);await call(endpoint(a),'PUT',d,{accept:true});
 await call(endpoint(d)+'?pending_only=1','DELETE',a,null,409);
 assert.equal((await profile(a,d)).friend,1);
 await call(endpoint(c),'DELETE',a,null,409);
 const r=(await call('/relationships','GET',a)).relations.find(x=>x.dog===c.uid);assert.equal(r.active,1);
 await call(endpoint(c)+'?end_relations=1','DELETE',a);
 assert.equal((await call('/relationships/'+r.id,'GET',a)).active,0);
 assert.equal((await profile(a,c)).friend,0);
 const p=await call('/relationships/proposals','POST',a,{other:d.uid,role:'owner'},201);
 await call('/users/'+d.uid+'/follow','DELETE',a);
 assert.equal((await call('/relationships/proposals/'+p.id,'GET',a)).status,'pending');
 await call(endpoint(d),'DELETE',a);
 assert.equal((await call('/relationships/proposals/'+p.id,'GET',a)).status,'cancelled');
 await call(endpoint(b),'PUT',a);await call('/users/'+b.uid+'/block','PUT',a);
 await call('/users/'+b.uid+'/block','DELETE',a);assert.equal((await profile(a,b)).friend,0);
 // Different requests on the same pair converge on a single friendship.
 const both=await Promise.all([call(endpoint(b),'PUT',a),call(endpoint(a),'PUT',b)]);
 assert.ok(both.some(x=>x.status==='accepted'));assert.equal((await profile(a,b)).friend,1);
 console.log('PASS '+n+' independent friendship migration, lifecycle, deletion, blocking and stale request checks');
 }finally{await mf.dispose()}
})().catch(e=>{console.error(e);process.exitCode=1});
