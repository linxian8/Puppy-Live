const {Miniflare}=require('miniflare'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{const mf=new Miniflare({modules:true,scriptPath:'dist/server/index.js',compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});
let n=0;try{const db=await mf.getD1Database('DB');for(const file of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())for(const stmt of fs.readFileSync('drizzle/'+file,'utf8').split('--> statement-breakpoint')){if(stmt.trim())await db.prepare(stmt.trim()).run()}
async function call(path,method='GET',auth=null,body=null,status=200){const h={};if(auth)h.Authorization='Bearer '+auth.token;if(body&&!(body instanceof FormData))h['Content-Type']='application/json';let payload=body?JSON.stringify(body):undefined;if(body instanceof FormData){const req=new Request('http://localhost',{method:'POST',body});h['Content-Type']=req.headers.get('content-type');payload=await req.arrayBuffer()}const r=await mf.dispatchFetch('http://localhost/api'+path,{method,headers:h,body:payload});const content=await r.text();assert.equal(r.status,status,path+' '+content);n++;try{return JSON.parse(content)}catch{return content}}
let reg=nickname=>call('/register','POST',null,{nickname,password:'test-pass123',adult:true},201);
const a=await reg('测试甲'),b=await reg('测试乙'),c=await reg('测试丙');for(const u of [a,b,c])assert.match(String(u.uid),/^[1-9]\d{7}$/);assert.equal(new Set([a.uid,b.uid,c.uid]).size,3);
await call('/register','POST',null,{nickname:'未成年',password:'test-pass123',adult:false},400);
await call('/login','POST',null,{uid:a.uid,password:'bad-password'},401);await call('/login','POST',null,{uid:a.uid,password:'test-pass123'});
await call('/me','GET',null,null,401);await call('/me','PATCH',a,{nickname:'新昵称',bio:'介绍'});assert.equal((await call('/me','GET',a)).nickname,'新昵称');
assert.equal((await call('/users?q='+a.uid,'GET',b))[0].uid,a.uid);
const p=await call('/posts','POST',a,{title:'我的帖子',body:'正文',category:'日常交流'},201);
assert.equal((await call('/posts','GET',b))[0].id,p.id);assert.equal((await call('/posts?q=我的','GET',b))[0].id,p.id);
await call('/posts/'+p.id+'/comments','POST',b,{body:'评论'},201);assert.equal((await call('/posts/'+p.id+'/comments','GET',c)).length,1);
await call('/posts/'+p.id+'/like','PUT',b);await call('/posts/'+p.id+'/save','PUT',b);assert.equal((await call('/posts?scope=saved','GET',b))[0].id,p.id);await call('/posts/'+p.id,'DELETE',b,null,403);
await call('/chats/'+b.uid,'POST',a,{body:'你好',nonce:'greeting1'},201);
await call('/chats/'+b.uid,'POST',a,{body:'你好',nonce:'greeting1'},200);
await call('/chats/'+b.uid,'POST',a,{body:'第二条',nonce:'greeting2'},409);
assert.equal((await call('/chats/'+a.uid,'GET',b)).messages.length,1);assert.equal((await call('/chats','GET',b))[0].friend,0);assert.equal((await call('/chats','GET',c)).length,0);
await call('/users/'+b.uid+'/follow','PUT',a);await call('/users/'+a.uid+'/follow','PUT',b);
assert.equal((await call('/users/'+a.uid,'GET',b)).following,1);assert.equal((await call('/users/'+a.uid+'/friends','GET',a)).length,0);
await call('/chats/'+b.uid,'POST',a,{body:'仍然陌生人',nonce:'greeting3'},409);
await call('/users/'+b.uid+'/friend','PUT',a);assert.equal((await call('/users/'+a.uid,'GET',b)).friend_request,'incoming');
assert.equal((await call('/friends/requests','GET',b))[0].direction,'incoming');
await call('/users/'+a.uid+'/friend','PUT',b,{accept:true});assert.equal((await call('/users/'+a.uid+'/friends','GET',a)).length,1);
await call('/users/'+a.uid+'/follow','DELETE',b);assert.equal((await call('/users/'+a.uid,'GET',b)).friend,1);
await call('/users/'+a.uid+'/friend','DELETE',b);assert.equal((await call('/users/'+b.uid,'GET',a)).following,1);
await call('/users/'+a.uid+'/friend','PUT',b);await call('/users/'+b.uid+'/friend','PUT',a,{accept:true});
await call('/chats/'+b.uid,'POST',a,{body:'好友聊天',nonce:'friend001'},201);assert.equal((await call('/chats/'+a.uid,'GET',b)).messages.length,2);
await call('/users/'+a.uid+'/mute','PUT',b);assert.equal((await call('/chats','GET',b))[0].muted,1);assert.equal((await call('/users/'+a.uid,'GET',b)).muted,1);await call('/users/'+a.uid+'/mute','DELETE',b);assert.equal((await call('/users/'+a.uid,'GET',b)).muted,0);
const f=new FormData;f.set('purpose','dm');f.set('file',new Blob([Uint8Array.from([255,216,255,224,0,16,74,70,73,70])],{type:'image/jpeg'}),'test.jpg');const image=await call('/upload','POST',a,f,201);await call('/chats/'+b.uid,'POST',a,{body:'',img:image.id,nonce:'image001'},201);
await call('/media/'+image.id,'GET',b);await call('/media/'+image.id,'GET',c,null,404);
await call('/users/'+a.uid+'/block','PUT',b);await call('/chats/'+b.uid,'GET',a,null,404);assert.equal((await call('/posts','GET',b)).length,0);await call('/users/'+a.uid+'/block','DELETE',b);
await call('/me','PATCH',c,{dm_open:false});await call('/chats/'+c.uid,'POST',a,{body:'hi',nonce:'closed001'},400);
await call('/password','POST',a,{old:'test-pass123',password:'new-password123'});await call('/login','POST',null,{uid:a.uid,password:'new-password123'});await call('/logout','POST',a);await call('/me','GET',a,null,401);
await call('/posts/'+p.id,'DELETE',await call('/login','POST',null,{uid:a.uid,password:'new-password123'}));
for(const path of ['/','/app','/style.css','/app.js','/cache.js']){const r=await mf.dispatchFetch('http://localhost'+path);assert.equal(r.status,200);n++}
const manifest=await call('/version');assert.equal(manifest.versionCode,21);const dl=await mf.dispatchFetch('http://localhost/download');if(manifest.available){assert.equal(dl.status,200);const bytes=Buffer.from(await dl.arrayBuffer());assert.equal(manifest.sha256,require('crypto').createHash('sha256').update(bytes).digest('hex'));assert.deepEqual(bytes,fs.readFileSync('android/build/Puppy-Live-Social-21.apk'))}else assert.equal(dl.status,404);n++;console.log('PASS '+n+' API/asset/download checks, three isolated accounts');}finally{await mf.dispose()}})().catch(e=>{console.error(e);process.exitCode=1});
