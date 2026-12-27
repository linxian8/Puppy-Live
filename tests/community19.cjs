const {Miniflare}=require('miniflare'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
const mf=new Miniflare({modules:true,scriptPath:'dist/server/index.js',compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});let n=0;
try{
 const db=await mf.getD1Database('DB');
 for(const file of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())for(const stmt of fs.readFileSync('drizzle/'+file,'utf8').split('--> statement-breakpoint'))if(stmt.trim())await db.prepare(stmt.trim()).run();
 async function call(path,method='GET',auth=null,body=null,status=200){
  const headers=auth?{Authorization:'Bearer '+auth.token}:{};if(body)headers['Content-Type']='application/json';
  const r=await mf.dispatchFetch('http://localhost/api'+path,{method,headers,body:body?JSON.stringify(body):undefined});const text=await r.text();assert.equal(r.status,status,path+' '+text);n++;return JSON.parse(text);
 }
 const reg=nickname=>call('/register','POST',null,{nickname,password:'community-pass',adult:true},201);
 const a=await reg('内测甲'),b=await reg('内测乙'),c=await reg('内测丙');
 const create=(v,who=a,status=201)=>call('/posts','POST',who,{title:'测试',body:'内容',category:'日常交流',...v},status);
 // Old post shape and new types. No generated users or public seeded records.
 const old=await create({title:'旧帖子'}),q=await create({title:'问题',kind:'question'}),daily=await create({title:'记录',kind:'checkin'}),poll=await create({title:'投票',body:'',kind:'poll',options:['茶','咖啡','水']});
 assert.equal((await call('/posts/'+old.id,'GET',b)).kind,'discussion');
 assert.equal((await call('/posts/'+q.id,'GET',b)).kind,'question');
 assert.equal((await call('/posts/'+daily.id,'GET',b)).kind,'checkin');
 assert.deepEqual((await call('/posts?kind=question','GET',b)).map(p=>p.id),[q.id]);
 await create({kind:'weird'},a,400);await create({kind:'poll',options:['同一项']},a,400);await create({kind:'poll',options:['A','a']},a,400);await create({kind:'poll',options:['','选择']},a,400);await create({kind:'poll',options:Array(7).fill('A')},a,400);
 const vote=(who,choice,id=poll.id,status=200)=>call('/posts/'+id+'/vote','PUT',who,{choice},status);
 let p=await call('/posts/'+poll.id,'GET',b);assert.equal(p.poll.choice,null);assert.equal(p.poll.total,0);assert.equal(p.poll_options,undefined);
 p=await vote(b,0);assert.equal(p.choice,0);assert.equal(p.total,1);
 p=await vote(b,0);assert.equal(p.total,1);
 p=await vote(c,1);assert.equal(p.choice,1);assert.equal(p.total,2);assert.deepEqual(p.options.map(o=>o.votes),[1,1,0]);
 p=await vote(b,2);assert.deepEqual(p.options.map(o=>o.votes),[0,1,1]);assert.equal(p.total,2);
 const feed=await call('/posts','GET',a),seen=feed.find(x=>x.id===poll.id).poll;assert.equal(seen.choice,null);assert.equal(seen.total,2);assert.equal(seen.options.some(x=>'uid'in x),false);
 await vote(b,-1,poll.id,400);await vote(b,1.5,poll.id,400);await vote(b,3,poll.id,400);await vote(b,0,q.id,400);
 await vote(null,0,poll.id,401);
 // Explicit views, not GET side effects. Viewer-scoped history, including clear.
 const history=who=>call('/posts?scope=history','GET',who),view=(who,id,status=200)=>call('/posts/'+id+'/view','POST',who,{},status);
 assert.deepEqual(await history(b),[]);
 await view(b,old.id);await view(b,q.id);await view(b,old.id);
 assert.equal((await history(b)).length,2);assert.equal((await history(b))[0].id,old.id);assert.deepEqual(await history(c),[]);
 await view(c,poll.id);assert.deepEqual((await history(c)).map(x=>x.id),[poll.id]);
 await call('/posts/history','DELETE',b);assert.deepEqual(await history(b),[]);assert.equal((await history(c)).length,1);
 await call('/posts/'+q.id+'/like','PUT',b);await call('/posts/'+q.id+'/comments','POST',b,{body:'回答'},201);assert.equal((await call('/posts/'+q.id,'GET',a)).replies,1);
 // No historical or poll leakage on blocks and moderator hide.
 await view(b,poll.id);await call('/users/'+a.uid+'/block','PUT',b);
 assert.deepEqual(await history(b),[]);await view(b,poll.id,404);await vote(b,0,poll.id,404);await call('/posts/'+poll.id,'GET',b,null,404);
 await call('/users/'+a.uid+'/block','DELETE',b);
 await db.prepare('UPDATE posts SET hidden=1 WHERE id=?').bind(poll.id).run();
 assert.deepEqual(await history(c),[]);await view(c,poll.id,404);await vote(c,0,poll.id,404);
 await db.prepare('UPDATE posts SET hidden=0 WHERE id=?').bind(poll.id).run();
 await call('/posts/'+poll.id,'DELETE',a);
 assert.equal((await db.prepare('SELECT count(*) n FROM puppy_post_votes WHERE post=?').bind(poll.id).first()).n,0);
 // Explicit opt-in tags: separate private read; /me profile updates atomic with tags.
 const tags=(who,id='')=>call('/profile-tags'+(id?'/'+id:''),'GET',who);
 const input={role:'自定义身份',interests:['绘画','游戏'],is_public:false};
 await call('/me','PATCH',a,{bio:'新的介绍',tags:input});
 assert.deepEqual(await tags(a),input);assert.deepEqual(await tags(b,a.uid),{role:'',interests:[],is_public:false});
 const bare=await call('/users/'+a.uid,'GET',b);assert.equal(bare.role,undefined);assert.equal(bare.interests,undefined);
 await call('/profile-tags/'+a.uid,'PUT',b,{...input,is_public:true},403);
 await call('/profile-tags','PUT',a,{...input,is_public:true});assert.deepEqual(await tags(b,a.uid),{...input,is_public:true});
 await call('/users/'+a.uid+'/block','PUT',b);await call('/profile-tags/'+a.uid,'GET',b,null,404);await call('/users/'+a.uid+'/block','DELETE',b);
 await call('/me','PATCH',a,{nickname:'不应更新',tags:{...input,interests:['画','画']}},400);
 assert.equal((await call('/me','GET',a)).nickname,'内测甲');
 await call('/profile-tags','PUT',a,{...input,role:'a'.repeat(25)},400);await call('/profile-tags','PUT',a,{...input,is_public:'true'},400);
 await call('/profile-tags','PUT',a,{role:'',interests:[],is_public:false});assert.deepEqual(await tags(b,a.uid),{role:'',interests:[],is_public:false});
 console.log('PASS '+n+' community API checks: types, poll voting, privacy/clear history, moderation, opt-in tags and atomic profile edits');
}finally{await mf.dispose()}})().catch(e=>{console.error(e);process.exitCode=1})
