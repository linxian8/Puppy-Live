const {Miniflare}=require('miniflare'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const mf=new Miniflare({modules:true,scriptPath:process.env.PUPPY_WORKER_TEST||'dist/server/index.js',compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});
 let checks=0;try{
 const db=await mf.getD1Database('DB');
 // Start with prior schema and stored account data, then exercise the additive production migration.
 for(const stmt of fs.readFileSync('drizzle/0000_social.sql','utf8').split('--> statement-breakpoint'))if(stmt.trim())await db.prepare(stmt.trim()).run();
 const call=async(path,method='GET',auth=null,body=null,status=200)=>{const h={};if(auth)h.Authorization='Bearer '+auth.token;let payload;if(body){h['Content-Type']='application/json';payload=JSON.stringify(body)}const r=await mf.dispatchFetch('http://localhost/api'+path,{method,headers:h,body:payload});const j=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(j));checks++;return j};
 const reg=name=>call('/register','POST',null,{nickname:name,password:'testpass-2000',adult:true},201);
 const a=await reg('测试甲'),b=await reg('测试乙'),c=await reg('测试丙'),d=await reg('测试丁');
 // Seed using the old table shape; the current Worker requires migrated moderation columns.
 await db.prepare('INSERT INTO posts(uid,title,body,category,created,updated) VALUES(?,?,?,?,?,?)').bind(a.uid,'旧帖','迁移前数据','日常交流',Date.now(),Date.now()).run();
 for(const file of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')&&f!=='0000_social.sql').sort())for(const stmt of fs.readFileSync('drizzle/'+file,'utf8').split('--> statement-breakpoint'))if(stmt.trim())await db.prepare(stmt.trim()).run();
 assert.equal((await call('/posts','GET',a))[0].title,'旧帖');
 assert.equal((await call('/relationships','GET',a)).relations.length,0);
 const follow=async(x,y)=>{await call('/users/'+y.uid+'/friend','PUT',x);await call('/users/'+x.uid+'/friend','PUT',y)};
 const start=(x,y,role,terms={},kind,status=201)=>call('/relationships/proposals','POST',x,{other:y.uid,role,terms,kind},status);
 const respond=(x,p,action,terms={},status=200)=>call('/relationships/proposals/'+p.id,'POST',x,{action,version:p.version,terms},status);
 const list=x=>call('/relationships','GET',x);
 await start(a,b,'owner',{},undefined,403);await follow(a,b);await follow(a,c);await follow(b,c);await follow(c,d);await follow(a,d);
 let conflict=await start(b,c,'owner');let p=await start(a,b,'owner');assert.equal(p.owner_no_owner,0);assert.equal(p.owner_no_dog,0);assert.equal(p.dog_no_owner,0);assert.equal(p.dog_no_dog,0);
 await start(a,b,'owner',{},undefined,409);await call('/relationships/proposals/'+p.id,'GET',c,null,404);await respond(a,p,'accept',{},403);
 let msgs=await call('/chats/'+a.uid,'GET',b);assert.equal(msgs.messages[0].proposal_id,p.id);assert.equal(msgs.messages[0].relationship_event,'proposed');
 let revised=await respond(b,p,'counter',{dog_no_dog:true});assert.equal(revised.version,2);await respond(a,p,'accept',{},409);
 let accepted=await respond(a,revised,'accept');assert.equal(accepted.status,'accepted');assert.equal((await list(a)).relations[0].active,1);assert.equal((await list(c)).relations.length,0);
 await respond(a,revised,'accept',{},409);let revHist=await call('/relationships/proposals/'+p.id,'GET',b);assert.equal(revHist.history.length,2);assert.equal(revHist.history[0].dog_no_dog,1);
 // B's dog-role promise constrains future owner-role relationships, not friends or the existing relation.
 await respond(c,conflict,'accept',{},409);await respond(b,conflict,'withdraw');await start(b,c,'owner',{},undefined,409);
 // reverse relation normally allowed, but B's current proposed restriction prevents B from becoming owner.
 await start(b,a,'owner',{},undefined,409);
 // revise active agreement; old agreement remains effective until both approve
 let amend=await start(a,b,'owner',{},'revise');assert.equal((await list(b)).relations[0].dog_no_dog,1);await respond(b,amend,'accept');assert.equal((await list(b)).relations[0].dog_no_dog,0);
 let reverse=await start(b,a,'owner');await respond(a,reverse,'accept');assert.equal((await list(a)).relations.filter(x=>x.active).length,2);
 // Multiple owners/dogs allowed by default.
 let multi=await start(a,c,'owner');await respond(c,multi,'accept');assert.equal((await list(a)).relations.filter(x=>x.active).length,3);
 const forward=(await list(b)).relations.find(x=>x.owner===a.uid&&x.dog===b.uid);
 await call('/relationships/'+forward.id,'GET',c,null,404);await call('/relationships/'+forward.id+'/end','POST',c,{},404);
 await call('/relationships/'+forward.id+'/end','POST',b,{});assert.equal((await list(a)).relations.find(x=>x.id===forward.id).active,0);assert.equal((await list(a)).relations.find(x=>x.owner===b.uid&&x.dog===a.uid).active,1);
 await start(a,b,'owner',{},undefined,409);let restore=await start(b,a,'dog',{},'restore');await respond(a,restore,'accept');assert.equal((await list(b)).relations.find(x=>x.id===forward.id).active,1);
 let pend=await start(c,d,'owner');await call('/users/'+d.uid+'/friend','DELETE',c);await respond(d,pend,'accept',{},409);
 await call('/users/'+b.uid+'/block','PUT',a);assert.equal((await list(a)).relations.filter(x=>x.owner===b.uid||x.dog===b.uid).length,0);assert.equal((await list(b)).relations.filter(x=>x.owner===a.uid||x.dog===a.uid).length,0);await call('/users/'+b.uid+'/block','DELETE',a);assert.equal((await list(a)).relations.filter(x=>x.active&&(x.owner===b.uid||x.dog===b.uid)).length,0);
 // Pending invitation is private and has clear textual fallback in old app's chat list.
 await follow(c,d);let q=await start(d,c,'owner');assert.equal((await call('/chats','GET',c)).find(x=>x.uid===d.uid).body,'建立关系邀请');await respond(c,q,'reject');
 assert.equal((await list(d)).proposals.find(x=>x.id===q.id).status,'rejected');
 console.log('PASS '+checks+' relationship/API checks, migration retained prior posts, four accounts');
 }finally{await mf.dispose()}
})().catch(e=>{console.error(e);process.exitCode=1});
