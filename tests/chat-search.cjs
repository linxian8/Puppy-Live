const {Miniflare}=require('miniflare'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const files=fs.readdirSync('modules').filter(f=>f.endsWith('-server.js')).sort();
 const stub="const HOME='',APP='',CSS='',CLIENT='',CACHE='',TOOLS='',TOOLS_CSS='',APK='',RELEASE={};\n";
 const moduleCode=files.map(f=>fs.readFileSync('modules/'+f,'utf8')).join('\n;\n');
 const worker=fs.readFileSync('worker.mjs','utf8').replace(/^import .*assets\.mjs';\n/,'');
 const mf=new Miniflare({modules:true,script:stub+moduleCode+'\n'+worker,compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});
 let checks=0;
 try{
  const db=await mf.getD1Database('DB');
  for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort()){
   const statements=fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint');
   for(const sql of statements)if(sql.trim())await db.prepare(sql.trim()).run()
  }
  async function call(path,method='GET',who=null,body=null,status=200){
   const headers={};if(who)headers.Authorization='Bearer '+who.token;if(body)headers['Content-Type']='application/json';
   const r=await mf.dispatchFetch('http://localhost/api'+path,{method,headers,body:body?JSON.stringify(body):undefined});
   const value=await r.text();assert.equal(r.status,status,path+' '+value);checks++;
   if(path.startsWith('/chat-search'))assert.equal(r.headers.get('Cache-Control'),'no-store');return JSON.parse(value)
  }
  const reg=name=>call('/register','POST',null,{nickname:name,password:'test-pass123',adult:true},201);
  const owner=await reg('一起旅行主人'),dog=await reg('一起旅行小狗'),late=await reg('后来小狗'),outsider=await reg('一起旅行陌生人'),friend=await reg('一起旅行好友');
  async function friendship(a,b){await call('/users/'+b.uid+'/friend','PUT',a);await call('/users/'+a.uid+'/friend','PUT',b)}
  async function relate(a,b){
   await friendship(a,b);
   const r=await call('/relationships/proposals','POST',a,{other:b.uid,role:'owner',kind:'create',terms:{}},201);
   return await call('/relationships/proposals/'+r.id,'POST',b,{action:'accept',version:r.version})
  }
  const context=(who,kind,id,message,status=200)=>call('/chat-search?context=1&kind='+kind+'&conversation='+id+'&message='+message,'GET',who,null,status);
  const find=(who,q)=>call('/chat-search?q='+encodeURIComponent(q),'GET',who);
  const dm=(a,b,body,nonce)=>call('/chats/'+b.uid,'POST',a,{body,nonce},201);
  const group=(a,body,nonce)=>call('/groups/'+owner.uid,'POST',a,{body,nonce},201);
  await relate(owner,dog);await friendship(dog,friend);
  const old=await dm(dog,friend,'DM_ONLY一起旅行%','pvt-one-00001');
  // Seed 160 newer messages without a send-rate bottleneck to test historical jump.
  await db.batch(Array.from({length:160},(_,i)=>db.prepare('INSERT INTO messages(src,dst,body,nonce,created) VALUES(?,?,?,?,?)').bind(dog.uid,friend.uid,'recent '+i,'history-new-'+i,Date.now()+1000+i)));await dm(owner,outsider,'OTHER秘密一起旅行','pvt-two-00002');
  const firstGroup=await group(owner,'BEFORE一起旅行','group-before-01');
  await relate(owner,late);
  const afterGroup=await group(dog,'AFTER一起旅行','group-after-001');
  await group(owner,'prefix-'+('a'.repeat(300))+'VERY-DEEP-KEYWORD','group-long-0001');
  await call('/chat-search?q=test','GET',null,null,401);
  let res=await find(dog,'一起旅行');
  assert.ok(res.contacts.some(x=>x.uid===owner.uid));
  assert.ok(res.contacts.some(x=>x.uid===friend.uid));
  assert.ok(!res.contacts.some(x=>x.uid===outsider.uid),'no global user search');
  assert.ok(res.groups.some(x=>x.owner===owner.uid));
  assert.ok(res.messages.some(x=>x.kind==='dm'&&x.conversation===friend.uid&&x.preview.includes('DM_ONLY')));
  assert.ok(res.messages.some(x=>x.kind==='group'&&x.conversation===owner.uid&&x.preview.includes('BEFORE')));
  assert.ok(!res.messages.some(x=>x.preview.includes('OTHER秘密')));
  const history=await context(dog,'dm',friend.uid,old.id);assert.equal(history.messages[0].id,old.id);assert.match(history.messages[0].body,/DM_ONLY/);assert.ok(history.messages.length<=61);
  assert.equal((await context(friend,'dm',dog.uid,old.id)).message,old.id);
  await context(outsider,'dm',dog.uid,old.id,404);
  await context(late,'group',owner.uid,firstGroup.id,404);
  assert.equal((await context(late,'group',owner.uid,afterGroup.id)).messages[0].id,afterGroup.id);
  await context(outsider,'group',owner.uid,afterGroup.id,404);
  assert.ok(!(await find(outsider,'BEFORE')).messages.length,'no unrelated group content');
  assert.ok(!(await find(outsider,'DM_ONLY')).messages.length,'no unrelated direct content');
  res=await find(late,'一起旅行');assert.ok(!res.messages.some(x=>x.preview.includes('BEFORE')),'no prejoin group content');
  assert.ok(res.messages.some(x=>x.preview.includes('AFTER')));
  res=await find(late,'very-deep-keyword');assert.match(res.messages[0].preview,/VERY-DEEP-KEYWORD/i);assert.ok(res.messages[0].preview.length<=222);
  res=await find(dog,'%');assert.ok(res.messages.some(x=>x.preview.includes('%')));assert.ok(res.messages.every(x=>x.preview.includes('%')),'literal percent');
  assert.equal((await find(dog,' ')).messages.length,0);
  assert.ok((await find(dog,String(friend.uid))).contacts.some(x=>x.uid===friend.uid));
  // Searches must not mark chat messages read.
  const unread=await db.prepare('SELECT read_at FROM messages WHERE nonce=?').bind('pvt-one-00001').first();assert.equal(unread.read_at,null);
  await call('/groups/'+owner.uid+'/settings','POST',late,{action:'leave'});
  res=await find(late,'一起旅行');assert.ok(!res.groups.length);assert.ok(!res.messages.some(x=>x.kind==='group'),'no content after leaving');
  await call('/groups/'+owner.uid+'/settings','POST',late,{action:'join'});
  res=await find(late,'AFTER');assert.ok(!res.messages.length,'join epoch reset');
  await group(dog,'NEW一起旅行','group-next-0001');
  assert.ok((await find(late,'NEW')).messages.length);
  // Peer blocking hides sender messages from a mutually accessible group.
  await call('/users/'+dog.uid+'/block','PUT',late);
  assert.ok(!(await find(late,'NEW')).messages.length);
  // Blocked DM peer messages and names no longer appear.
  await call('/users/'+friend.uid+'/block','PUT',dog);
  assert.ok(!(await find(dog,'DM_ONLY')).messages.length);await context(dog,'dm',friend.uid,old.id,404);
  assert.ok(!(await find(dog,'一起旅行好友')).contacts.length);
  console.log('PASS '+checks+' chat search API checks: own records only, current group membership, join cutoff, block filters, literal keyword and no read side effects')
 }finally{await mf.dispose()}
})().catch(e=>{console.error(e);process.exitCode=1})
