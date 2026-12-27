const {Miniflare}=require('miniflare'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const mf=new Miniflare({modules:true,scriptPath:'dist/server/index.js',compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});let checks=0;
 try{
  const db=await mf.getD1Database('DB');for(const f of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())for(const stmt of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(stmt.trim())await db.prepare(stmt.trim()).run();
  const request=(p,who,m,b)=>mf.dispatchFetch('http://localhost/api'+p,{method:m,headers:{...(who?{Authorization:'Bearer '+who.token}:{}),...(b?{'Content-Type':'application/json'}:{})},body:b?JSON.stringify(b):null});
  const call=async(p,who,m='GET',b=null,status=200)=>{const res=await request(p,who,m,b),out=await res.json();assert.equal(res.status,status,p+' '+JSON.stringify(out));checks++;return out};
  const reg=n=>call('/register',null,'POST',{nickname:n,password:'synthetic-password',adult:true},201);
  const a=await reg('主人甲'),b=await reg('小狗乙'),c=await reg('小狗丙'),d=await reg('外部用户');
  const pair=async x=>{await call('/users/'+x.uid+'/friend',a,'PUT');await call('/users/'+a.uid+'/friend',x,'PUT');const p=await call('/relationships/proposals',a,'POST',{other:x.uid,role:'owner',terms:{}},201);await call('/relationships/proposals/'+p.id,x,'POST',{action:'accept',version:p.version,terms:{}});return (await call('/relationships',x)).relations.find(y=>y.owner===a.uid).id};
  const rb=await pair(b),rc=await pair(c),store='/tools/store',task='/tools/task';
  const goods=(x,s)=>call(store+'?identity='+encodeURIComponent(s),x);
  const wish=(x,relation,name,nonce,status=201)=>call(store+'/wishes',x,'POST',{relation_id:relation,name,note:'仅双方可见的记录',nonce},status);
  const w=await wish(b,rb,'一起看电影','wish-internal-1');assert.equal(w.status,'pending');assert.equal((await wish(b,rb,'一起看电影','wish-internal-1',200)).id,w.id);
  await wish(b,rb,'另一个愿望','wish-internal-1',409);await wish(c,rb,'无权加入','wish-internal-2',404);
  assert.equal((await goods(a,'owner')).wishes[0].note,'仅双方可见的记录');
  assert.equal((await goods(b,'dog:'+rb)).wishes.length,1);
  assert.equal((await goods(c,'dog:'+rc)).wishes.length,0);
  const tomorrow=new Date(Date.now()+3*86400000).toISOString().slice(0,10),payload={name:'电影时光',price:15,expires_on:tomorrow,stock:null,per_dog_limit:2};
  const path=store+'/wishes/'+w.id+'/publish';await call(path,c,'POST',payload,404);await call(path,b,'POST',payload,404);await call(path,a,'POST',{...payload,price:0},400);
  const res=await Promise.all([request(path,a,'POST',payload),request(path,a,'POST',payload)]);assert.deepEqual(res.map(x=>x.status).sort(),[200,201]);
  const ps=await Promise.all(res.map(x=>x.json()));assert.equal(ps[0].id,ps[1].id);
  const dogProducts=(await goods(c,'dog:'+rc)).products;assert.equal(dogProducts.length,1);assert.equal(dogProducts[0].name,'电影时光');assert.equal('wish_id' in dogProducts[0],false);
  assert.equal((await goods(b,'dog:'+rb)).wishes[0].status,'published');assert.equal((await goods(b,'dog:'+rb)).balance,0);
  assert.equal((await db.prepare('SELECT count(*) n FROM puppy_coin_ledger').first()).n,0);
  const w2=await wish(b,rb,'第二愿望','wish-internal-3');await call(store+'/wishes/'+w2.id+'/withdraw',a,'POST',{},404);await call(store+'/wishes/'+w2.id+'/withdraw',b,'POST',{});await call(store+'/wishes/'+w2.id+'/publish',a,'POST',payload,409);
  const w3=await wish(c,rc,'第三愿望','wish-internal-4');await call(store+'/wishes/'+w3.id+'/decline',a,'POST',{});assert.equal((await goods(c,'dog:'+rc)).wishes[0].status,'declined');
  const w4=await wish(b,rb,'第四愿望','wish-internal-5');
  // Tasks are separately scoped, and the calendar never creates records or ledger entries.
  await call(task+'/permission',b,'POST',{scope:'dog:'+rb,enabled:true,consent:true});await call(task+'/permission',c,'POST',{scope:'dog:'+rc,enabled:true,consent:true});
  const now=Date.now(),day=new Date(now+8*3600000).toISOString().slice(0,10),month=day.slice(0,7),start=Date.parse(day+'T00:00+08:00');
  const next=new Date(month+'-01T00:00Z');next.setUTCMonth(next.getUTCMonth()+1);const nextMonth=next.toISOString().slice(0,7);
  const make=async(extra)=>call(task,a,'POST',{title:'阅读计划',description:'阅读',kind:'task',visibility:'private',response:'confirm',review:'auto',repeat:'once',start:now-1000,end:now+3600000,publish:null,reward:0,targets:[rb],nonce:'task-cal-'+Math.random().toString(36),...extra},201);
  const one=await make({});await call(task+'/'+one.id+'/'+rb+'/once/submit',b,'POST',{confirm:true});
  const daily=await make({title:'每天阅读',repeat:'daily',start,end:start+86400000-1});
  const nextDay=nextMonth+'-02';await call(task+'/'+daily.id+'/dates',a,'POST',{periods:[nextDay]});
  const privateOther=await make({title:'同伴的任务',visibility:'public',targets:[rc]});
  const future=await make({title:'未来任务',publish:now+2*86400000,start:now+2*86400000,end:now+3*86400000});
  const cal=(who,scope,mo,status=200)=>call(task+'/calendar?scope='+encodeURIComponent(scope)+'&month='+mo,who,'GET',null,status);
  await cal(d,'dog:'+rb,month,403);await cal(b,'dog:'+rb,'2026-13',400);
  const current=await cal(b,'dog:'+rb,month);assert.equal(current.items.find(x=>x.id===one.id).state,'done');assert.ok(current.items.find(x=>x.id===one.id).submitted);assert.ok(!current.items.some(x=>x.id===privateOther.id||x.id===future.id));
  const nextView=await cal(b,'dog:'+rb,nextMonth),rec=nextView.items.filter(x=>x.id===daily.id);assert.equal(rec.length,new Date(next.getUTCFullYear(),next.getUTCMonth()+1,0).getDate());assert.equal(rec.find(x=>x.period===nextDay).state,'cancelled');assert.ok(rec.some(x=>x.state==='upcoming'));
  const ownerCurrent=await cal(a,'owner',month);assert.ok(ownerCurrent.items.some(x=>x.id===privateOther.id));
  const ownerFuture=await cal(a,'owner',new Date(now+2*86400000+8*3600000).toISOString().slice(0,7));assert.ok(ownerFuture.items.some(x=>x.id===future.id));
  const count=await db.prepare('SELECT count(*) n FROM puppy_task_entries').first();assert.equal(count.n,1);
  // End revokes access, and pending wishes do not silently become active after restore.
  await call('/relationships/'+rb+'/end',b,'POST',{});
  await cal(b,'dog:'+rb,month,403);await call(store+'?identity=dog:'+rb,b,'GET',null,404);
  await call(store+'/wishes/'+w4.id+'/publish',a,'POST',payload,404);
  assert.equal((await db.prepare('SELECT status FROM puppy_store_wishes WHERE id=?').bind(w4.id).first()).status,'withdrawn');
  console.log('PASS '+checks+' request checks + calendar recurrence/visibility, no writes, wish privacy and atomic conversion');
 }finally{await mf.dispose()}
})().catch(e=>{console.error(e);process.exitCode=1});
