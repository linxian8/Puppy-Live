const {Miniflare}=require('miniflare'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const source="const HOME='',APP='',CSS='',CLIENT='',CACHE='',TOOLS='',TOOLS_CSS='',APK='',RELEASE={};\n"+fs.readdirSync('modules').filter(x=>x.endsWith('-server.js')).sort().map(x=>fs.readFileSync('modules/'+x,'utf8')).join('\n;\n')+'\n'+fs.readFileSync('worker.mjs','utf8').replace(/^import .*assets\.mjs';\n/,'');
 const mf=new Miniflare({modules:true,script:source,compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});
 try{
 const db=await mf.getD1Database('DB');
 for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())for(const s of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(s.trim())await db.prepare(s.trim()).run();
 let checks=0;
 const call=async(path,method='GET',auth=null,value=null,status=200)=>{
  const headers={};if(auth)headers.Authorization='Bearer '+auth.token;
  if(value!==null)headers['Content-Type']='application/json';
  const r=await mf.dispatchFetch('http://localhost/api'+path,{method,headers,body:value!==null?JSON.stringify(value):undefined});
  const text=await r.text();assert.equal(r.status,status,path+' '+text);checks++;return JSON.parse(text)
 };
 const reg=nickname=>call('/register','POST',null,{nickname,password:'test-pass123',adult:true},201);
 const a=await reg('甲主人'),b=await reg('乙小狗'),c=await reg('第三好友'),d=await reg('外部账号');
 const friend=async(x,y)=>{await call('/users/'+y.uid+'/friend','PUT',x);await call('/users/'+x.uid+'/friend','PUT',y,{accept:true})};
 await friend(a,b);await friend(a,c);
 const dm=async(x,y,nonce)=>call('/chats/'+y.uid,'POST',x,{body:nonce,nonce},201);
 await dm(b,a,'older001');await dm(c,a,'newest01');
 const prefs=(auth,kind,target,action,status=200)=>call('/chat-list/'+kind+'/'+target,'POST',auth,{action},status);
 const dmList=who=>call('/chats','GET',who);
 const row=async(who,target)=>(await dmList(who)).find(x=>x.uid===target);
 const groupRow=async(who,target)=>(await call('/groups','GET',who)).find(x=>x.owner===target);
 assert.equal((await dmList(a))[0].uid,c.uid);
 const pin=await prefs(a,'dm',b.uid,'pin');assert.ok(pin.pinned_at>0);
 assert.equal((await dmList(a))[0].uid,b.uid);assert.equal((await row(b,a.uid)).pinned_at,0);
 assert.equal((await prefs(a,'dm',b.uid,'pin')).pinned_at,pin.pinned_at);
 await prefs(a,'dm',b.uid,'unpin');assert.equal((await dmList(a))[0].uid,c.uid);
 await prefs(a,'dm',b.uid,'read');assert.equal((await row(a,b.uid)).unread,0);
 const receipt=await db.prepare("SELECT read_at FROM messages WHERE src=? AND dst=?").bind(b.uid,a.uid).first();assert.ok(receipt.read_at);
 await prefs(a,'dm',b.uid,'unread');let reminder=await row(a,b.uid);assert.equal(reminder.marked_unread,1);assert.equal(reminder.unread,0);
 assert.equal((await row(b,a.uid)).marked_unread,0);
 assert.deepEqual(await db.prepare("SELECT read_at FROM messages WHERE src=? AND dst=?").bind(b.uid,a.uid).first(),receipt);
 await call('/chats/'+b.uid,'GET',a);assert.equal((await row(a,b.uid)).marked_unread,0);
 await prefs(a,'dm',b.uid,'unread');await dm(b,a,'incoming02');reminder=await row(a,b.uid);assert.equal(reminder.unread,1);assert.equal(reminder.marked_unread,1);
 await prefs(a,'dm',b.uid,'read');assert.equal((await row(a,b.uid)).unread,0);assert.equal((await row(a,b.uid)).marked_unread,0);
 await prefs(d,'dm',a.uid,'read',404);await prefs(null,'dm',a.uid,'pin',401);await prefs(a,'dm',b.uid,'bad',400);
 const p=await call('/relationships/proposals','POST',a,{other:b.uid,role:'owner',terms:{}},201);
 await call('/relationships/proposals/'+p.id,'POST',b,{action:'accept',version:p.version});
 await call('/groups/'+a.uid,'POST',a,{body:'群消息',nonce:'group001'},201);
 assert.equal((await groupRow(b,a.uid)).unread,1);
 await prefs(b,'group',a.uid,'pin');assert.ok((await groupRow(b,a.uid)).pinned_at);assert.equal((await groupRow(a,a.uid)).pinned_at,0);
 assert.equal((await row(b,a.uid)).pinned_at,0,'DM and same-owner group have distinct preferences');
 await prefs(b,'group',a.uid,'read');assert.equal((await groupRow(b,a.uid)).unread,0);
 const cursor=await db.prepare('SELECT read_after FROM puppy_group_members WHERE owner=? AND uid=?').bind(a.uid,b.uid).first();
 assert.ok(cursor.read_after);
 await prefs(b,'group',a.uid,'unread');assert.equal((await groupRow(b,a.uid)).marked_unread,1);
 assert.deepEqual(await db.prepare('SELECT read_after FROM puppy_group_members WHERE owner=? AND uid=?').bind(a.uid,b.uid).first(),cursor);
 await call('/groups/'+a.uid,'GET',b);assert.equal((await groupRow(b,a.uid)).marked_unread,0);
 await prefs(b,'group',a.uid,'unread');await call('/groups/'+a.uid+'/settings','POST',b,{action:'leave'});
 await prefs(b,'group',a.uid,'read',404);await prefs(c,'group',a.uid,'pin',404);await call('/groups/'+a.uid+'/settings','POST',b,{action:'join'});
 assert.equal((await groupRow(b,a.uid)).marked_unread,0);
 await call('/users/'+b.uid+'/block','PUT',a);
 await prefs(a,'dm',b.uid,'unread',404);await prefs(b,'group',a.uid,'pin',404);
 console.log('PASS '+checks+' chat-list API requests, private pin/reminders, real read cursors, group/DM distinction, authorization and isolation');
 }finally{await mf.dispose()}
})().catch(e=>{console.error(e);process.exitCode=1});
