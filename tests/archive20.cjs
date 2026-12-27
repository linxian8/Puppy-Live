const fs=require('node:fs'),assert=require('node:assert/strict'),{Miniflare}=require('miniflare');
(async()=>{
 const src="const HOME='',APP='',CSS='',CLIENT='',CACHE='',TOOLS='',TOOLS_CSS='',APK='',RELEASE={};\n"+fs.readdirSync('modules').filter(x=>x.endsWith('-server.js')).sort().map(x=>fs.readFileSync('modules/'+x,'utf8')).join('\n;\n')+'\n'+fs.readFileSync('worker.mjs','utf8').replace(/^import .*assets\.mjs';\n/,'');
 const mf=new Miniflare({modules:true,script:src,compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});
 let n=0;
 try{
  const db=await mf.getD1Database('DB'),bucket=await mf.getR2Bucket('BUCKET');
  const run=(q,...a)=>db.prepare(q).bind(...a).run(),one=(q,...a)=>db.prepare(q).bind(...a).first();
  for(const file of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())for(const stmt of fs.readFileSync('drizzle/'+file,'utf8').split('--> statement-breakpoint'))if(stmt.trim())await db.prepare(stmt.trim()).run();
  async function call(path,method='GET',auth=null,body=null,status=200,bytes=false){
   const headers={};if(auth)headers.Authorization='Bearer '+auth.token;let payload;
   if(body instanceof FormData){const req=new Request('http://localhost',{method:'POST',body});headers['Content-Type']=req.headers.get('content-type');payload=await req.arrayBuffer()}
   else if(body!==null){headers['Content-Type']='application/json';payload=JSON.stringify(body)}
   const r=await mf.dispatchFetch('http://localhost/api'+path,{method,headers,body:payload}),b=Buffer.from(await r.arrayBuffer());
   assert.equal(r.status,status,path+' '+b.toString().slice(0,300));n++;
   if(bytes){assert.equal(r.headers.get('cache-control'),'no-store');return {b,mime:r.headers.get('content-type'),disposition:r.headers.get('content-disposition')}}
   try{return JSON.parse(b)}catch{return b}
  }
  const reg=name=>call('/register','POST',null,{nickname:name,password:'test-pass123',adult:true},201);
  const owner=await reg('团体甲'),dog=await reg('小狗乙'),peer=await reg('小狗丙'),other=await reg('团体外'),otherDog=await reg('另团成员');
  async function relate(o,d,kind='create'){
   if(kind==='create'){await call('/users/'+d.uid+'/friend','PUT',o);await call('/users/'+o.uid+'/friend','PUT',d)}
   const p=await call('/relationships/proposals','POST',o,{other:d.uid,role:'owner',terms:{},kind},201);
   await call('/relationships/proposals/'+p.id,'POST',d,{action:'accept',version:p.version,terms:{}});
   return (await one('SELECT id FROM relationships WHERE owner=? AND dog=?',o.uid,d.uid)).id;
  }
  const dogRid=await relate(owner,dog),otherRid=await relate(other,otherDog),dogScope='dog:'+dogRid;
  const suffix=scope=>'?scope='+encodeURIComponent(scope),base='/tools/archive',list=(who,scope,extra='',status=200)=>call(base+suffix(scope)+extra,'GET',who,null,status);
  const item=(who,scope,key,status=200)=>call(base+'/item/'+encodeURIComponent(key)+suffix(scope),'GET',who,null,status);
  const file=(who,scope,key,status=200)=>call(base+'/file/'+encodeURIComponent(key)+suffix(scope),'GET',who,null,status,status===200);
  const favorite=(who,scope,key,flag=true,status=200)=>call(base+'/favorite'+suffix(scope),'POST',who,{key,favorite:flag},status);
  const photo=Buffer.from([255,216,255,224,0,16,74,70,73,70,0,1]);
  const form=(title,message,nonce,f=null,share='yes')=>{let data=new FormData();data.set('title',title);data.set('message',message);data.set('nonce',nonce);data.set('share',share);if(f)data.set('file',new Blob([f.b],{type:f.mime||'application/octet-stream'}),f.name);return data};
  const manual=(who,scope,data,status=201)=>call(base+suffix(scope),'POST',who,data,status);
  const upload=async(who,purpose)=>{const f=new FormData();f.set('purpose',purpose);f.set('file',new Blob([photo],{type:'image/jpeg'}),'photo.jpg');return (await call('/upload','POST',who,f,201)).id};
  const keys=d=>d.rows.map(r=>r.item_key);
  await list(other,'dog:'+dogRid,'',403);
  await list(dog,'owner','',404);
  await list(null,'owner','',401);
  assert.deepEqual(keys(await list(owner,'owner')),[]);
  const oldImage=await upload(owner,'group');
  const oldGroup=await call('/groups/'+owner.uid,'POST',owner,{nonce:'group-old-001',body:'群内旧相册',img:oldImage},201);
  const oldKey='g:'+oldGroup.id;
  assert.deepEqual(keys(await list(dog,dogScope)),[oldKey]);
  const f=await file(dog,dogScope,oldKey),original=await call('/group-media/'+oldImage,'GET',dog,null,200,true);assert.deepEqual(f.b,original.b);
  assert.deepEqual(f.b,photo);
  // A normal DM attachment never emerges as an archive record.
  const dm=await upload(owner,'dm');await call('/chats/'+dog.uid,'POST',owner,{nonce:'private-001',body:'绝密私聊',img:dm},201);
  assert.equal((await list(dog,dogScope,'&q='+encodeURIComponent('绝密私聊'))).rows.length,0);
  const note=await manual(owner,'owner',form('小窝的旧留言','第一天的回忆','manual-old-001'));
  const noteKey='m:'+note.id;
  assert.equal((await item(dog,dogScope,noteKey)).message,'第一天的回忆');
  assert.equal((await list(owner,'owner','&category=text')).rows.length,1);
  await new Promise(r=>setTimeout(r,10));const peerRid=await relate(owner,peer),peerScope='dog:'+peerRid;
  // The new member does not acquire historical group messages or prior manual shares.
  assert.deepEqual(keys(await list(peer,peerScope)),[]);
  await item(peer,peerScope,oldKey,404);await file(peer,peerScope,oldKey,404);await item(peer,peerScope,noteKey,404);
  // No cross-circle access, even with a valid identity from another circle and a known item key.
  await item(otherDog,'dog:'+otherRid,noteKey,404);
  // Files reference the original group message and R2 storage key, not copies.
  const newGroupImg=await upload(dog,'group'),newGroup=await call('/groups/'+owner.uid,'POST',dog,{nonce:'group-new-001',body:'新相册',img:newGroupImg},201),newKey='g:'+newGroup.id;
  assert.ok(keys(await list(peer,peerScope)).includes(newKey));
  const groupObjectCount=(await bucket.list({prefix:'media/'})).objects.length;await list(owner,'owner');await list(peer,peerScope);assert.equal((await bucket.list({prefix:'media/'})).objects.length,groupObjectCount);
  // Seed three source check-ins; compare the source endpoint and archive access.
  async function makeTask(visibility,publicPhoto,revoked,title){
   const t=Date.now(),r=await one("INSERT INTO puppy_tasks(owner,title,kind,visibility,response_mode,review_mode,repeat_mode,publish_at,start_at,end_at,created) VALUES(?,?,'task',?,'photo','manual','once',?,?,?,?) RETURNING id",owner.uid,title,visibility,t-10000,t-9000,t+3600000,t-10000);
   const key='task-photo/fixture-'+r.id;await bucket.put(key,photo);
   await run('INSERT INTO puppy_task_targets(task_id,relation_id,participation,accepted_at) VALUES(?,?,1,?)',r.id,dogRid,t-10000);
   await run("INSERT INTO puppy_task_entries(task_id,relation_id,period,state,submitted_at,photo_key,photo_mime,photo_public,photo_revoked) VALUES(?,?,'once','submitted',?,?,'image/jpeg',?,?)",r.id,dogRid,t,key,publicPhoto,revoked);
   return {id:r.id,key:'t:'+r.id+':'+dogRid+':once',path:'/tools/task/'+r.id+'/'+dogRid+'/once/photo'};
  }
  const priv=await makeTask('private',0,0,'私密打卡'),pub=await makeTask('public',1,0,'公开打卡'),nonpub=await makeTask('public',0,0,'不分享打卡'),rev=await makeTask('public',1,1,'撤销分享打卡');
  for(const source of [priv,pub,nonpub])for(const [who,scope] of [[dog,dogScope],[owner,'owner']]){
   const got=await file(who,scope,source.key),orig=await call(source.path,'GET',who,null,200,true);assert.deepEqual(got.b,orig.b);
  }
  assert.equal((await file(peer,peerScope,pub.key)).mime,'image/jpeg');await call(pub.path,'GET',peer,null,200,true);
  for(const source of [priv,nonpub,rev]){await file(peer,peerScope,source.key,404);await call(source.path,'GET',peer,null,404);assert.ok(!keys(await list(peer,peerScope)).includes(source.key))}
  await call(rev.path,'GET',owner,null,404);await file(owner,'owner',rev.key,404);assert.ok(keys(await list(dog,dogScope)).includes(rev.key));
  // Contract text/audio visible only to the two current signed parties.
  const voice=Buffer.from('OggSfixture-audio'),ts=Date.now();
  const contract=await one("INSERT INTO puppy_contracts(relation_id,revision,state,shared,day,words,signature,voice,created,updated,signed_at) VALUES(?,3,'signed',1,'2026-12-24','双方祝福','签名',?,?,?,?) RETURNING id",dogRid,'data:audio/ogg;base64,'+voice.toString('base64'),ts,ts,ts);
  const audioKey='a:'+contract.id+':3',contractKey='c:'+contract.id+':3';
  assert.deepEqual((await file(owner,'owner',audioKey)).b,voice);
  assert.equal((await file(dog,dogScope,audioKey)).mime,'audio/ogg');
  assert.ok((await item(dog,dogScope,contractKey)).message.includes('双方祝福'));
  await file(peer,peerScope,audioKey,404);await item(peer,peerScope,contractKey,404);await call('/tools/contract/'+dogRid,'GET',peer,null,404);
  const shared=await manual(peer,peerScope,form('新成员留言','团体大家一起看','manual-new-001'));
  assert.equal((await item(owner,'owner','m:'+shared.id)).title,'新成员留言');
  // Leaving and rejoining the chat cannot revoke a still-active relationship's
  // manual archive rights, while group attachments retain chat-specific rules.
  await call('/groups/'+owner.uid+'/settings','POST',peer,{action:'leave'});
  assert.equal((await item(peer,peerScope,'m:'+shared.id)).title,'新成员留言');
  await file(peer,peerScope,newKey,404);
  await call('/groups/'+owner.uid+'/settings','POST',peer,{action:'join'});
  assert.equal((await item(peer,peerScope,'m:'+shared.id)).title,'新成员留言');
  await file(peer,peerScope,newKey,404);
  await favorite(dog,dogScope,'m:'+shared.id);
  assert.deepEqual(keys(await list(dog,dogScope,'&category=favorite')),['m:'+shared.id]);
  assert.deepEqual(keys(await list(owner,'owner','&category=favorite')),[]);
  await favorite(dog,dogScope,'m:'+shared.id,false);
  await favorite(peer,peerScope,contractKey,true,404);
  const imageUp=await manual(dog,dogScope,form('手动照片','图片正文','manual-img-01',{name:'a.jpg',b:photo,mime:'image/jpeg'})),imgKey='m:'+imageUp.id;
  assert.equal((await item(peer,peerScope,imgKey)).kind,'image');
  assert.deepEqual((await file(peer,peerScope,imgKey)).b,photo);
  const video=Buffer.from([0,0,0,24,102,116,121,112,105,115,111,109,0,0,0,0]),v=await manual(owner,'owner',form('小窝视频','','manual-mp4-01',{name:'video.mp4',b:video,mime:'video/mp4'})),videoKey='m:'+v.id;
  assert.equal((await item(peer,peerScope,videoKey)).kind,'video');
  assert.equal((await file(dog,dogScope,videoKey)).mime,'video/mp4');
  // Generic files are only downloaded as octet-stream, regardless of supplied MIME and extension.
  const html=Buffer.from('<html><script>alert(1)</script></html>'),generic=await manual(owner,'owner',form('附件','','generic-file1',{name:'../../unsafe.html',b:html,mime:'text/html'})),genericKey='m:'+generic.id;
  const raw=await file(peer,peerScope,genericKey);assert.equal(raw.mime,'application/octet-stream');assert.match(raw.disposition,/^attachment;/);assert.deepEqual(raw.b,html);
  assert.equal((await item(owner,'owner',genericKey)).file_name.includes('/'),false);
  assert.ok(keys(await list(peer,peerScope,'&category=file')).includes(genericKey));
  await manual(owner,'owner',form('','','manual-empty1'),400);
  await manual(owner,'owner',form('不共享','','manual-no-share',null,'no'),400);
  await manual(owner,'owner',form('超限','','manual-large1',{name:'bad.bin',b:Buffer.alloc(10*1024*1024+1)}),413);
  const saved=(await bucket.list({prefix:'archive/'})).objects.length;
  const duplicate=await manual(dog,dogScope,form('重复','同样的nonce','manual-img-01',{name:'a.jpg',b:photo,mime:'image/jpeg'}));assert.equal(duplicate.id,imageUp.id);assert.equal((await bucket.list({prefix:'archive/'})).objects.length,saved);
  assert.deepEqual(keys(await list(peer,peerScope,'&q='+encodeURIComponent('手动照片'))),[imgKey]);
  await call(base+'/remove'+suffix(peerScope),'POST',peer,{key:imgKey},403);
  await call(base+'/remove'+suffix(dogScope),'POST',dog,{key:newKey},403); // auto records never removed here
  await call(base+'/remove'+suffix(dogScope),'POST',dog,{key:imgKey});
  await item(peer,peerScope,imgKey,404);await file(owner,'owner',imgKey,404);
  await favorite(dog,dogScope,newKey);
  await call('/chat-list/group/'+owner.uid,'POST',dog,{action:'clear'});
  assert.ok(!keys(await list(dog,dogScope)).includes(newKey));assert.deepEqual(keys(await list(dog,dogScope,'&category=favorite')),[]);
  await file(dog,dogScope,newKey,404);await call('/group-media/'+newGroupImg,'GET',dog,null,404);
  assert.ok(keys(await list(owner,'owner')).includes(newKey));
  // Revoking source artifacts immediately removes their archive references.
  await run('UPDATE puppy_task_entries SET photo_key=NULL WHERE task_id=? AND relation_id=?',pub.id,dogRid);
  await file(peer,peerScope,pub.key,404);assert.ok(!keys(await list(peer,peerScope)).includes(pub.key));
  await run("UPDATE puppy_contracts SET state='revoked',revision=revision+1,voice='',words='' WHERE id=?",contract.id);
  await file(owner,'owner',audioKey,404);await item(dog,dogScope,contractKey,404);
  // A suspended relation/author loses access and source records stay protected.
  await call('/relationships/'+dogRid+'/end','POST',dog,{});
  await list(dog,dogScope,'',403);await file(peer,peerScope,newKey,404);
  await file(owner,'owner',priv.key,404);
  // Paging is stable even when many share the same timestamp; favorites remain private.
  const st=Date.now();for(let i=0;i<65;i++)await run("INSERT INTO puppy_archive_uploads(owner,author,nonce,kind,title,message,created) VALUES(?,?,?,'text',?,'分页',?)",owner.uid,owner.uid,'pagination-'+i,'分页'+i,st);
  let page1=await list(owner,'owner','&q='+encodeURIComponent('分页'));assert.equal(page1.rows.length,60);assert.equal(page1.more,true);
  const end=page1.rows.at(-1);const page2=await list(owner,'owner','&q='+encodeURIComponent('分页')+'&before='+end.created+'&beforeKey='+encodeURIComponent(end.item_key));
  assert.equal(page2.rows.length,5);assert.equal(new Set([...keys(page1),...keys(page2)]).size,65);
  assert.equal(await one("SELECT COUNT(*) n FROM puppy_archive_uploads WHERE storage_key IS NOT NULL AND deleted IS NULL").then(x=>x.n),2);
  console.log('archive20:',n,'API checks passed');
 }finally{await mf.dispose()}
})().catch(e=>{console.error(e);process.exit(1)});
