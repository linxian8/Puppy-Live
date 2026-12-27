const {Miniflare}=require('miniflare'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const source=process.argv.includes('--source')?fs.readFileSync('dist/server/assets.mjs','utf8').replaceAll('export const ','const ')+'\n'+fs.readdirSync('modules').filter(f=>f.endsWith('-server.js')).sort().map(f=>fs.readFileSync('modules/'+f,'utf8')).join('\n;\n')+'\n'+fs.readFileSync('worker.mjs','utf8').replace(/^import .*assets\.mjs';\n/,''):null;
 const mf=new Miniflare({modules:true,...(source?{script:source}:{scriptPath:'dist/server/index.js'}),compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});
 let n=0;try{
 const db=await mf.getD1Database('DB');for(const f of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())for(const s of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(s.trim())await db.prepare(s.trim()).run();
 const call=async(path,method='GET',u=null,data=null,status=200)=>{const headers={};if(u)headers.Authorization='Bearer '+u.token;if(data)headers['Content-Type']='application/json';const r=await mf.dispatchFetch('http://local/api'+path,{method,headers,body:data?JSON.stringify(data):undefined});const j=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(j));n++;return j};
 const reg=nickname=>call('/register','POST',null,{nickname,password:'synthetic-test-pass',adult:true},201);
 const a=await reg('甲'),b=await reg('乙'),c=await reg('丙'),d=await reg('丁'),e=await reg('戊'),nicknameCollision=await reg(String(c.uid));
 const f=(u,v)=>call('/users/'+v.uid+'/follow','PUT',u);
 const friend=(u,v)=>call('/users/'+v.uid+'/friend','PUT',u);
 const list=(owner,type,viewer=a)=>call('/users/'+owner.uid+'/'+type,'GET',viewer);
 const lookup=(uid,viewer=a)=>call('/users?q='+uid+'&exact=uid','GET',viewer);
 await f(a,b);await f(b,a);await f(b,c);await f(b,d);await f(b,e);await f(d,a);
 await friend(a,c);await friend(d,a);
 await friend(a,e);await friend(e,a);await friend(b,e);await friend(e,b);
 const vals=p=>[p.following,p.follows_me,p.friend,p.friend_request];
 assert.deepEqual(vals((await list(a,'following'))[0]),[1,1,0,null]);
 assert.deepEqual(vals((await list(a,'followers')).find(x=>x.uid===d.uid)),[0,1,0,'incoming']);
 assert.deepEqual(vals((await list(a,'friends'))[0]),[0,0,1,null]);
 let others=await list(b,'following');
 assert.deepEqual(vals(others.find(x=>x.uid===a.uid)),[0,0,0,null]);
 assert.deepEqual(vals(others.find(x=>x.uid===c.uid)),[0,0,0,'outgoing']);
 assert.deepEqual(vals(others.find(x=>x.uid===e.uid)),[0,0,1,null]);
 assert.deepEqual(vals((await list(b,'following',b)).find(x=>x.uid===c.uid)),[1,0,0,null]);
 assert.deepEqual(vals((await list(b,'friends')).find(x=>x.uid===e.uid)),[0,0,1,null]);
 assert.equal((await lookup(c.uid)).length,1);
 assert.equal((await lookup(c.uid))[0].uid,c.uid);
 assert.deepEqual(vals((await lookup(c.uid))[0]),[0,0,0,'outgoing']);
 assert.ok((await call('/users?q='+c.uid,'GET',a)).some(x=>x.uid===nicknameCollision.uid));
 assert.deepEqual(await lookup(a.uid),[]);
 await call('/users?q=12345&exact=uid','GET',a,null,400);
 await f(a,d);assert.deepEqual(vals((await list(a,'following')).find(x=>x.uid===d.uid)),[1,1,0,'incoming']);
 await call('/users/'+d.uid+'/friend','PUT',a,{accept:true});assert.deepEqual(vals((await list(a,'following')).find(x=>x.uid===d.uid)),[1,1,1,null]);
 await call('/users/'+c.uid+'/block','PUT',a);assert.equal((await list(b,'following')).some(x=>x.uid===c.uid),false);assert.deepEqual(await lookup(c.uid),[]);
 console.log('PASS '+n+' people list and exact UID API checks: viewer-relative follow/friend states, exact search, blocked/self exclusion');
 }finally{await mf.dispose()}
})().catch(e=>{console.error(e);process.exitCode=1});
