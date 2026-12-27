const {Miniflare}=require('miniflare'),fs=require('fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
(async()=>{
 const key=crypto.randomBytes(32).toString('hex'),keyHash=crypto.createHash('sha256').update(key).digest('hex');
 const options={modules:true,scriptPath:process.env.PUPPY_ADMIN_TEST_WORKER||'dist/server/index.js',compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']};
 let n=0;
 const mf=new Miniflare({...options,bindings:{PUPPY_ADMIN_KEY_HASH:keyHash}});
 try{
  const db=await mf.getD1Database('DB');
  for(const file of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())for(const part of fs.readFileSync('drizzle/'+file,'utf8').split('--> statement-breakpoint'))if(part.trim())await db.prepare(part.trim()).run();
  async function call(path,method='GET',auth=null,body=null,status=200){
   const headers={};if(auth)headers.Authorization='Bearer '+auth.token;
   let payload;
   if(body instanceof FormData){const r=new Request('http://localhost',{method:'POST',body});headers['Content-Type']=r.headers.get('content-type');payload=await r.arrayBuffer()}
   else if(body!==null){headers['Content-Type']='application/json';payload=JSON.stringify(body)}
   const r=await mf.dispatchFetch('http://localhost/api'+path,{method,headers,body:payload});
   const text=await r.text();assert.equal(r.status,status,path+' '+text);
   if(path.startsWith('/admin/'))assert.equal(r.headers.get('Cache-Control'),'no-store');
   n++;try{return JSON.parse(text)}catch{return text}
  }
  const reg=nickname=>call('/register','POST',null,{nickname,password:'admin-test-ordinary-user',adult:true},201);
  const a=await reg('普通测试甲'),b=await reg('普通测试乙');
  const login=()=>call('/admin/login','POST',null,{key});
  await call('/admin/stats','GET',null,null,401);
  await call('/admin/stats','GET',a,null,401);
  await call('/admin/login','POST',null,{key:'0000'},401);
  const admin=await login();
  assert.match(admin.token,/^[a-f0-9]{64}$/);assert.ok(admin.expires>Date.now());
  assert.notEqual(admin.token,key);
  await call('/me','GET',admin,null,401);
  let stats=await call('/admin/stats','GET',admin);
  assert.equal(stats.users,2);assert.equal(stats.suspended_users,0);
  let users=await call('/admin/users?q=普通测试&limit=1','GET',admin);
  assert.equal(users.items.length,1);assert.equal(users.total,2);assert.equal(users.offset,0);
  assert.ok(!Object.hasOwn(users.items[0],'password'));assert.ok(!Object.hasOwn(users.items[0],'salt'));
  let page2=await call('/admin/users?q=普通测试&limit=1&offset=1','GET',admin);
  assert.equal(page2.items.length,1);assert.notEqual(page2.items[0].uid,users.items[0].uid);
  await call('/admin/users?limit=9999','GET',admin,null,400);
  await call('/admin/users?status=wrong','GET',admin,null,400);
  await call('/admin/users?q=%25','GET',admin);
  await call('/admin/users/'+a.uid,'PATCH',b,{suspended:true,reason:'unauthorized'},401);
  await call('/admin/users/'+a.uid,'PATCH',admin,{suspended:true},400);
  await call('/admin/users/'+a.uid,'PATCH',admin,{suspended:'true',reason:'wrong type'},400);
  await call('/admin/users/'+a.uid,'PATCH',admin,{suspended:true,reason:'测试暂停'});
  assert.equal((await call('/admin/users?status=suspended','GET',admin)).items[0].uid,a.uid);
  await call('/me','GET',a,null,401); // sessions revoked by suspension trigger
  await call('/login','POST',null,{uid:a.uid,password:'admin-test-ordinary-user'},403);
  await call('/admin/users/'+a.uid,'PATCH',admin,{suspended:false});
  const ar=await call('/login','POST',null,{uid:a.uid,password:'admin-test-ordinary-user'});
  await call('/me','GET',a,null,401); // reinstatement does not restore old session
  assert.equal((await call('/me','GET',ar)).uid,a.uid);
  const restored=(await call('/admin/users?q='+a.uid,'GET',admin)).items[0];assert.equal(restored.suspended,0);assert.equal(restored.suspension_reason,'');
  const f=new FormData;f.set('purpose','post');f.set('file',new Blob([Uint8Array.from([255,216,255,224,0,16,74,70,73,70])],{type:'image/jpeg'}),'sample.jpg');
  const image=await call('/upload','POST',ar,f,201);
  const p=await call('/posts','POST',ar,{title:'测试帖子',body:'可逆的内容',category:'日常交流',img:image.id},201);
  await call('/posts/'+p.id+'/comments','POST',b,{body:'保留的评论'},201);
  await call('/posts/'+p.id+'/save','PUT',b);
  await call('/media/'+image.id,'GET',b);
  const pub=(await call('/posts?q=测试帖子','GET',b))[0];assert.equal(pub.id,p.id);assert.ok(!Object.hasOwn(pub,'moderation_reason'));
  await call('/admin/posts/'+p.id,'PATCH',b,{hidden:true,reason:'unauthorized'},401);
  await call('/admin/posts/'+p.id,'PATCH',admin,{hidden:true},400);
  await call('/admin/posts/'+p.id,'PATCH',admin,{hidden:true,reason:'审核中'});
  const hidden=(await call('/admin/posts?status=hidden','GET',admin)).items[0];assert.equal(hidden.id,p.id);assert.equal(hidden.moderation_reason,'审核中');
  assert.equal((await call('/posts?q=测试帖子','GET',b)).length,0);
  assert.equal((await call('/posts?scope=saved','GET',b)).length,0);
  await call('/posts/'+p.id,'GET',b,null,404);
  await call('/posts/'+p.id+'/comments','GET',b,null,404);
  await call('/posts/'+p.id+'/like','PUT',b,null,404);
  await call('/media/'+image.id,'GET',b,null,404);
  await call('/admin/posts/'+p.id,'DELETE',admin,null,404); // moderation never hard deletes
  await call('/admin/posts/'+p.id,'PATCH',admin,{hidden:false,pinned:true,featured:true});
  assert.equal((await call('/posts?scope=featured','GET',b))[0].id,p.id);
  assert.equal((await call('/posts/'+p.id+'/comments','GET',b))[0].body,'保留的评论');
  assert.equal((await call('/posts?scope=saved','GET',b))[0].id,p.id);
  await call('/media/'+image.id,'GET',b);
  assert.equal((await call('/admin/posts?status=visible','GET',admin)).items[0].moderation_reason,'');
  await call('/reports','POST',b,{type:'post',target:p.id,reason:'举报内容只给管理员'});
  const report=(await call('/admin/reports?status=pending','GET',admin)).items[0];
  assert.equal(report.uid,b.uid);assert.equal(report.target,p.id);assert.equal(report.reason,'举报内容只给管理员');
  await call('/admin/reports','GET',ar,null,401);
  await call('/admin/reports/'+report.id,'PATCH',admin,{status:'nonsense'},400);
  await call('/admin/reports/'+report.id,'PATCH',admin,{status:'resolved',note:'已经核查'});
  let reportDone=(await call('/admin/reports?status=resolved','GET',admin)).items[0];
  assert.equal(reportDone.note,'已经核查');assert.ok(reportDone.processed_at);
  await call('/admin/reports/'+report.id,'PATCH',admin,{status:'pending',note:''});
  assert.equal((await call('/admin/reports?status=pending','GET',admin)).items[0].processed_at,null);
  await call('/feedback','POST',null,{body:'unauthenticated'},401);
  await call('/feedback','POST',b,{body:''},400);
  const feedback=await call('/feedback','POST',b,{body:'私人意见，管理员看得到'},201);
  await call('/feedback','GET',ar,null,404);
  await call('/feedback','GET',b,null,404);
  await call('/admin/feedback','GET',ar,null,401);
  assert.equal((await call('/posts?q=私人意见','GET',ar)).length,0);
  const feedbackItem=(await call('/admin/feedback?q=私人意见','GET',admin)).items[0];
  assert.equal(feedbackItem.id,feedback.id);assert.equal(feedbackItem.uid,b.uid);
  await call('/admin/feedback/'+feedback.id,'PATCH',admin,{status:'dismissed',note:'收到，已归档'});
  const processed=(await call('/admin/feedback?status=dismissed','GET',admin)).items[0];assert.equal(processed.note,'收到，已归档');
  await call('/admin/announcements','POST',b,{title:'bad',body:'bad',active:true},401);
  await call('/admin/announcements','POST',admin,{title:'坏范围',body:'测试',min_version:20,max_version:1},400);
  const general=await call('/admin/announcements','POST',admin,{title:'普通公告',body:'大家好',active:true,type:'general',popup:false},201);
  const targeted=await call('/admin/announcements','POST',admin,{title:'版本公告',body:'请按需更新',active:true,type:'update',popup:true,min_version:10,max_version:16},201);
  const draft=await call('/admin/announcements','POST',admin,{title:'未发布',body:'草稿',active:false},201);
  await call('/announcements','GET',null,null,401);
  let publicA=await call('/announcements?version=15','GET',b);
  assert.deepEqual(new Set(publicA.map(x=>x.id)),new Set([general.id,targeted.id]));
  assert.equal(publicA.find(x=>x.id===targeted.id).type,'update');
  assert.deepEqual((await call('/announcements?version=17','GET',b)).map(x=>x.id),[general.id]);
  assert.deepEqual((await call('/announcements','GET',b)).map(x=>x.id),[general.id]);
  assert.deepEqual((await call('/announcements?version=9','GET',b)).map(x=>x.id),[general.id]);
  await call('/announcements?version=x','GET',b,null,400);
  await call('/admin/announcements/'+targeted.id,'PATCH',admin,{active:false});
  assert.deepEqual((await call('/announcements?version=15','GET',b)).map(x=>x.id),[general.id]);
  await call('/admin/announcements/'+draft.id,'PATCH',admin,{active:true,min_version:null,max_version:16});
  assert.equal((await call('/admin/announcements?status=active','GET',admin)).total,2);
  assert.deepEqual(new Set((await call('/announcements?version=16','GET',b)).map(x=>x.id)),new Set([general.id,draft.id]));
  await call('/admin/announcements/'+general.id,'PATCH',admin,{title:'修订公告'});
  assert.equal((await call('/announcements?version=17','GET',b))[0].title,'修订公告');
  stats=await call('/admin/stats','GET',admin);
  assert.equal(stats.users,2);assert.equal(stats.posts,1);assert.equal(stats.hidden_posts,0);assert.equal(stats.reports_pending,1);assert.equal(stats.feedback_pending,0);assert.equal(stats.announcements_active,2);
  assert.ok((await db.prepare('SELECT count(*) n FROM puppy_admin_audit').first()).n>=12);
  await call('/admin/logout','POST',admin);
  await call('/admin/stats','GET',admin,null,401);
  const rotated=await login();
  // A different key version or expired session cannot authorize any admin route.
  await db.prepare('UPDATE puppy_admin_sessions SET key_tag=?').bind('other-generation').run();
  await call('/admin/stats','GET',rotated,null,401);
  const expiring=await login();
  await db.prepare('UPDATE puppy_admin_sessions SET expires=0').run();
  await call('/admin/stats','GET',expiring,null,401);
  const unconfigured=new Miniflare(options);
  try{
   const r=await unconfigured.dispatchFetch('http://localhost/api/admin/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key})});
   assert.equal(r.status,503);n++;
  }finally{await unconfigured.dispose()}
  console.log('PASS '+n+' admin/API checks (isolated auth, reversible moderation, private feedback, announcement targeting, session logout/expiry/rotation)');
 }finally{await mf.dispose()}
})().catch(e=>{console.error(e);process.exitCode=1});
