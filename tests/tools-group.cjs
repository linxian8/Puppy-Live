const {Miniflare}=require('miniflare'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const src="const HOME='',APP='',CSS='',CLIENT='',CACHE='',TOOLS='',TOOLS_CSS='',APK='',RELEASE={};\n"+fs.readdirSync('modules').filter(x=>x.endsWith('-server.js')).sort().map(x=>fs.readFileSync('modules/'+x,'utf8')).join('\n;\n')+'\n'+fs.readFileSync('worker.mjs','utf8').replace(/^import .*assets\.mjs';\n/,'');
 const mf=new Miniflare({modules:true,...(process.env.GROUP_TEST_SOURCE==='1'?{script:src}:{scriptPath:'dist/server/index.js'}),compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});
 let n=0;
 try{
  const db=await mf.getD1Database('DB');
  const files=fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort();
  async function migrate(list){for(const file of list)for(const stmt of fs.readFileSync('drizzle/'+file,'utf8').split('--> statement-breakpoint'))if(stmt.trim())await db.prepare(stmt.trim()).run()}
  await migrate(files.filter(x=>x<'0011_groups.sql'));
  async function call(path,method='GET',auth=null,body=null,status=200){
   const h={};if(auth)h.Authorization='Bearer '+auth.token;let payload=body?JSON.stringify(body):undefined;
   if(body&&!(body instanceof FormData))h['Content-Type']='application/json';
   if(body instanceof FormData){const q=new Request('http://localhost',{method:'POST',body});h['Content-Type']=q.headers.get('content-type');payload=await q.arrayBuffer()}
   const r=await mf.dispatchFetch('http://localhost/api'+path,{method,headers:h,body:payload});const value=await r.text();assert.equal(r.status,status,path+' '+value);n++;try{return JSON.parse(value)}catch{return value}
  }
  const reg=nickname=>call('/register','POST',null,{nickname,password:'test-pass123',adult:true},201);
  const owner=await reg('甲主人'),dog=await reg('乙小狗'),newdog=await reg('丙小狗'),outsider=await reg('其他用户');
  const path='/groups/'+owner.uid;
  const groupList=who=>call('/groups','GET',who);
  const fetchGroup=who=>call(path,'GET',who);
  const send=(who,body,nonce,status=201,img=null)=>call(path,'POST',who,{body,nonce,img},status);
  const settings=(who,action,more={},status=200)=>call(path+'/settings','POST',who,{action,...more},status);
  async function relate(o,d,kind='create'){
    if(kind==='create'){await call('/users/'+d.uid+'/friend','PUT',o);await call('/users/'+o.uid+'/friend','PUT',d)}
    const p=await call('/relationships/proposals','POST',o,{other:d.uid,role:'owner',kind,terms:{}},201);
    return call('/relationships/proposals/'+p.id,'POST',d,{action:'accept',version:p.version});
  }
  const first={relation_id:1};
  await db.prepare("INSERT INTO follows(src,dst,created) VALUES(?,?,?),(?,?,?)").bind(owner.uid,dog.uid,Date.now(),dog.uid,owner.uid,Date.now()).run();
  await db.prepare("INSERT INTO relationships(id,owner,dog,version,active,created,updated) VALUES(1,?,?,1,1,?,?)").bind(owner.uid,dog.uid,Date.now(),Date.now()).run();
  // Migration must backfill active, pre-existing relationships without manual setup.
  await migrate(files.filter(x=>x>='0011_groups.sql'));
  assert.equal((await groupList(newdog)).length,0);
  await call('/groups/'+newdog.uid,'GET',newdog,null,404);
  await call(path,'GET',null,null,401);
  assert.equal((await groupList(owner))[0].member_count,2);
  assert.equal((await groupList(dog))[0].nickname,'甲主人的狗狗群');
  assert.equal((await groupList(outsider)).length,0);
  await call(path,'GET',outsider,null,404);
  await send(outsider,'越权发送','outside01',404);
  await call(path+'/members','GET',outsider,null,404);
  assert.deepEqual((await fetchGroup(owner)).members.map(x=>[x.uid,x.group_owner]),[[owner.uid,1],[dog.uid,0]]);
  const msg1=await send(owner,'旧消息','message01');
  assert.equal((await send(owner,'旧消息','message01',200)).id,msg1.id);
  assert.equal((await groupList(dog))[0].unread,1);
  assert.equal((await fetchGroup(dog)).messages.length,1);
  assert.equal((await groupList(dog))[0].unread,0);
  await send(dog,'群聊回复','message02');
  assert.equal((await groupList(owner))[0].unread,1);
  // Direct messages and default group are independent.
  await call('/chats/'+dog.uid,'POST',owner,{body:'私聊',nonce:'private01'},201);
  assert.equal((await fetchGroup(owner)).messages.some(x=>x.body==='私聊'),false);
  assert.equal((await call('/chats/'+dog.uid,'GET',owner)).messages.some(x=>x.body==='群聊回复'),false);
  const second=await relate(owner,newdog);
  assert.equal((await groupList(newdog))[0].member_count,3);
  assert.equal((await fetchGroup(newdog)).messages.length,0);
  await send(owner,'新成员加入后的消息','message03');
  assert.deepEqual((await fetchGroup(newdog)).messages.map(x=>x.body),['新成员加入后的消息']);
  assert.equal((await fetchGroup(dog)).messages.length,3);
  // Group mute affects alerts but keeps unread count visible.
  await settings(dog,'mute',{muted:true});
  await send(owner,'提醒静音测试','message04');
  assert.equal((await groupList(dog))[0].muted,1);
  assert.equal((await groupList(dog))[0].unread,1);
  await settings(dog,'mute',{muted:false});
  const f=new FormData();f.set('purpose','group');f.set('file',new Blob([Uint8Array.from([255,216,255,224,0,16,74,70,73,70])],{type:'image/jpeg'}),'test.jpg');
  const image=await call('/upload','POST',owner,f,201);
  const photo=await send(owner,'','message05',201,image.id);
  assert.equal((await send(owner,'','message05',200,image.id)).id,photo.id);
  const imageResult=await mf.dispatchFetch('http://localhost/api/group-media/'+image.id,{headers:{Authorization:'Bearer '+newdog.token}});
  assert.equal(imageResult.status,200);assert.equal(imageResult.headers.get('cache-control'),'no-store');n++;
  await call('/group-media/'+image.id,'GET',outsider,null,404);
  await call('/media/'+image.id,'GET',newdog,null,404);
  // A dog leaving group cannot access even formerly visible data; relationship unchanged.
  await settings(dog,'leave');
  assert.equal((await groupList(dog)).length,0);
  assert.equal((await call('/groups?includeLeft=1','GET',dog))[0].left_group,1);
  assert.equal((await call('/relationships/'+first.relation_id,'GET',dog)).active,1);
  await call(path,'GET',dog,null,404);
  await call('/group-media/'+image.id,'GET',dog,null,404);
  await send(dog,'离开后发送','left0001',404);
  await send(owner,'离开期间','message06');
  await settings(dog,'join');
  assert.equal((await fetchGroup(dog)).messages.length,0);
  await call('/group-media/'+image.id,'GET',dog,null,404);
  await send(owner,'重新加入后','message07');
  assert.deepEqual((await fetchGroup(dog)).messages.map(x=>x.body),['重新加入后']);
  // Active relationships ended and restored; history cutoff reset, membership reactivated.
  await call('/relationships/'+second.relation_id+'/end','POST',newdog);
  await call(path,'GET',newdog,null,404);
  await call('/group-media/'+image.id,'GET',newdog,null,404);
  await send(owner,'关系结束后','message08');
  await relate(owner,newdog,'restore');
  assert.equal((await fetchGroup(newdog)).messages.length,0);
  // Revision never changes current membership epoch.
  await send(owner,'已有历史','message09');
  await relate(owner,newdog,'revise');
  assert.deepEqual((await fetchGroup(newdog)).messages.map(x=>x.body),['已有历史']);
  // Dog-to-dog blocking filters roster, messages, and photos.
  await send(newdog,'屏蔽前的内容','message10');
  await call('/users/'+newdog.uid+'/block','PUT',dog);
  assert.equal((await fetchGroup(dog)).members.some(x=>x.uid===newdog.uid),false);
  assert.equal((await fetchGroup(dog)).messages.some(x=>x.src===newdog.uid),false);
  await call('/users/'+dog.uid+'/block','PUT',owner);
  assert.equal((await groupList(dog)).length,0);
  await call(path,'GET',dog,null,404);
  assert.equal((await fetchGroup(owner)).members.some(x=>x.uid===dog.uid),false);
  // Owner cannot voluntarily leave their own default group.
  await settings(owner,'leave',{},400);
  console.log('PASS '+n+' default group API checks');
 }finally{await mf.dispose()}
})().catch(e=>{console.error(e);process.exitCode=1});
