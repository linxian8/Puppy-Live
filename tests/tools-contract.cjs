const {Miniflare}=require('miniflare'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const mf=new Miniflare({modules:true,scriptPath:process.env.CONTRACT_TEST_WORKER||'dist/server/index.js',compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});
 let checks=0;try{
 const db=await mf.getD1Database('DB');
 for(const f of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())for(const stmt of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(stmt.trim())await db.prepare(stmt.trim()).run();
 const call=async(path,method='GET',auth=null,body=null,status=200)=>{const h={};if(auth)h.Authorization='Bearer '+auth.token;let payload;if(body){h['Content-Type']='application/json';payload=JSON.stringify(body)}const r=await mf.dispatchFetch('http://localhost/api'+path,{method,headers:h,body:payload});const j=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(j));checks++;return j};
 const reg=name=>call('/register','POST',null,{nickname:name,password:'testpass-2000',adult:true},201);
 const a=await reg('测试主人'),b=await reg('测试狗狗'),c=await reg('测试第三人');
 await call('/users/'+b.uid+'/friend','PUT',a);await call('/users/'+a.uid+'/friend','PUT',b);
 const propose=kind=>call('/relationships/proposals','POST',a,{other:b.uid,role:'owner',terms:{},kind},201);
 let p=await propose();await call('/relationships/proposals/'+p.id,'POST',b,{action:'accept',version:p.version,terms:{}});
 const rid=(await call('/relationships','GET',a)).relations[0].id,base='/tools/contract/'+rid;
 let x=await call(base,'GET',a);assert.equal(x.current,null);await call(base,'GET',c,null,404);await call(base,'POST',b,{action:'draft',revision:0,day:'2025-05-01',words:'我的约定'},403);
 await call(base,'POST',a,{action:'invite',revision:0,day:'2025-05-01',words:'测试约定'},400);
 await call(base,'POST',a,{action:'draft',revision:0,day:'2025-02-30',words:'测试约定'},400);
 x=await call(base,'POST',a,{action:'draft',revision:0,day:'2025-05-01',words:'只在本功能内的自愿约定'});
 assert.equal(x.current.state,'draft');assert.equal((await call(base,'GET',b)).current,null);
 const ownerSummary=(await call('/tools/contract?identity=owner','GET',a)).items[0];assert.equal(ownerSummary.current.state,'draft');assert.deepEqual(Object.keys(ownerSummary.current).sort(),['day','id','relation_id','revision','signed_at','state','updated'].sort());
 assert.equal((await call('/tools/contract?identity=owner','GET',c)).items.length,0);
 assert.equal((await call('/tools/contract?identity=dog:'+rid,'GET',b)).items[0].current,null);
 const update=(u,action,extra={},status=200)=>call(base,'POST',u,{id:x.current.id,revision:x.current.revision,action,...extra},status);
 x=await update(a,'invite',{day:x.current.day,words:x.current.words,consent:true});assert.equal(x.current.state,'invited');
 assert.equal((await call('/tools/contract?identity=dog:'+rid,'GET',b)).items[0].current.state,'invited');
 await update(b,'submit',{signature:'测试名字'},400);await update(b,'submit',{consent:true},400);await update(c,'submit',{consent:true,signature:'其他人'},404);
 x=await update(b,'return');assert.equal(x.current.state,'returned');
 x=await update(a,'draft',{day:'2025-05-02',words:'修改后的约定'});assert.equal((await call(base,'GET',b)).current,null);
 x=await update(a,'invite',{day:x.current.day,words:x.current.words,consent:true});assert.equal(x.current.state,'invited');
 await update(b,'submit',{consent:true,ink:[[[0,-1]]]},400);
 await update(b,'submit',{consent:true,signature:'狗狗',voice:'data:audio/webm;base64,abcdefgh'},400);
 x=await update(b,'submit',{consent:true,signature:'狗狗',ink:[[[3,5],[55,80]]]});assert.equal(x.current.state,'review');assert.equal((await call(base,'GET',a)).current.signature,'狗狗');
 await update(b,'approve',{consent:true},403);
 x=await update(b,'withdraw');assert.equal(x.current.signature,'');assert.equal(x.current.state,'invited');
 await call(base,'POST',b,{id:x.current.id,revision:x.current.revision-1,action:'submit',consent:true,signature:'狗狗'},409);
 x=await update(b,'submit',{consent:true,signature:'狗狗'});x=await update(a,'retry');assert.equal(x.current.state,'invited');assert.equal(x.current.signature,'');
 x=await update(b,'submit',{consent:true,signature:'狗狗'});await update(a,'approve',{},400);x=await update(a,'approve',{consent:true});assert.equal(x.current.state,'signed');
 assert.equal((await call(base,'GET',b)).current.signed_at,x.current.signed_at);
 for(const [who,identity] of [[a,'owner'],[b,'dog:'+rid]]){const current=(await call('/tools/contract?identity='+identity,'GET',who)).items[0].current;assert.equal(current.state,'signed');assert.equal(current.signed_at,x.current.signed_at);assert.deepEqual(Object.keys(current).sort(),['day','id','relation_id','revision','signed_at','state','updated'].sort())}
 let chat=await call('/chats/'+a.uid,'GET',b);
 const note=chat.messages.find(m=>m.body==='契约证书已生成');
 assert.equal(note.contract_id,x.current.id);assert.equal(note.contract_relation_id,rid);assert.equal(note.contract_revision,x.current.revision);assert.equal(note.contract_event,'signed');assert.equal(note.contract_status,'signed');
 assert.ok(chat.messages.some(m=>m.contract_event==='invited'));assert.ok(chat.messages.some(m=>m.contract_event==='review'));assert.ok(chat.messages.some(m=>m.contract_event==='returned'));
 // A matching user message is just text, even with a 32-character hex nonce.
 const forged=await call('/chats/'+b.uid,'POST',a,{body:'契约证书已生成',nonce:'deadbeefdeadbeefdeadbeefdeadbeef',contract_id:x.current.id,contract_event:'signed'},201);
 chat=await call('/chats/'+a.uid,'GET',b);const forgedNote=chat.messages.find(m=>m.id===forged.id);
 assert.equal(forgedNote.contract_id,null);assert.equal(forgedNote.contract_event,null);

 // Signed contract amendments are owner-only and require both parties to confirm afresh.
 await update(b,'amend',{day:x.current.day,words:'修改后誓词',consent:true},403);
 await update(a,'amend',{day:x.current.day,words:'修改后誓词'},400);
 x=await update(a,'amend',{day:x.current.day,words:'修改后誓词',consent:true});
 assert.equal(x.current.state,'invited');assert.equal(x.current.signature,'');assert.equal(x.current.ink,'');assert.equal(x.current.voice,'');assert.equal(x.current.signed_at,null);
 assert.equal((await call(base,'GET',b)).current.words,'修改后誓词');
 chat=await call('/chats/'+a.uid,'GET',b);
 const amendNotes=chat.messages.filter(m=>m.contract_event==='amended');
 assert.equal(amendNotes.length,1);assert.equal(amendNotes[0].contract_revision,x.current.revision);
 assert.equal(amendNotes[0].contract_status,'invited');assert.equal(amendNotes[0].contract_id,x.current.id);
 await update(a,'approve',{consent:true},403);
 x=await update(b,'submit',{consent:true,signature:'新签名'});x=await update(a,'approve',{consent:true});assert.equal(x.current.state,'signed');assert.equal(x.current.signature,'新签名');

 x=await update(b,'revoke');assert.equal(x.current,null);assert.equal(x.history.length,1);assert.ok(!('signature' in x.history[0]));
 const redacted=await db.prepare('SELECT words,signature,voice,ink FROM puppy_contracts WHERE relation_id=?').bind(rid).first();assert.deepEqual(redacted,{words:'',signature:'',voice:'',ink:''});
 x=await call(base,'POST',a,{action:'invite',revision:0,day:'2025-05-02',words:'新的自愿约定',consent:true});
 await call('/relationships/'+rid+'/end','POST',b,{});await call(base,'GET',a,null,404);await call(base,'GET',b,null,404);
 p=await propose('restore');await call('/relationships/proposals/'+p.id,'POST',b,{action:'accept',version:p.version,terms:{}});
 x=await call(base,'GET',b);assert.equal(x.current,null);assert.equal(x.history.length,2);
 chat=await call('/chats/'+a.uid,'GET',b);assert.ok(chat.messages.filter(m=>m.contract_id).every(m=>m.contract_status==='unavailable'));
 await call('/tools/contract?identity=dog:'+rid,'GET',a,null,403);
 await call('/tools/contract?identity=dog:'+rid,'GET',c,null,404);
 await call('/users/'+b.uid+'/block','PUT',a);await call(base,'GET',a,null,404);await call(base,'GET',b,null,404);
 assert.equal((await call('/tools/contract?identity=owner','GET',a)).items.length,0);
 await call('/tools/contract?identity=dog:'+rid,'GET',b,null,404);
 console.log('PASS '+checks+' contract/API checks, private draft, bilateral consent, stale revision, redaction, relationship end, restore, block');
 }finally{await mf.dispose()}
})().catch(e=>{console.error(e);process.exitCode=1});
