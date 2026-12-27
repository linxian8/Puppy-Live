// Integration test: uses actual Store migration and worker source against a temporary D1.
const {Miniflare}=require('miniflare'),fs=require('fs'),assert=require('node:assert/strict'),os=require('os'),path=require('path');
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'puppy-store-test-'));let mf;
 try{
  mf=new Miniflare({modules:true,scriptPath:'dist/server/index.js',compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});
  let checks=0;const db=await mf.getD1Database('DB');
  for(const file of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())for(const stmt of fs.readFileSync('drizzle/'+file,'utf8').split('--> statement-breakpoint'))if(stmt.trim())await db.prepare(stmt.trim()).run();
  const call=async(path,method='GET',auth=null,body=null,status=200)=>{const h={};if(auth)h.Authorization='Bearer '+auth.token;let payload;if(body!==null){h['Content-Type']='application/json';payload=JSON.stringify(body)}const r=await mf.dispatchFetch('http://localhost/api'+path,{method,headers:h,body:payload});const j=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(j));checks++;return j};
  const reg=name=>call('/register','POST',null,{nickname:name,password:'testpass-2000',adult:true},201);
  const a=await reg('测试甲'),b=await reg('测试乙'),c=await reg('测试丙'),d=await reg('测试丁');
  const relate=async(x,y)=>{
   await call('/users/'+y.uid+'/friend','PUT',x);await call('/users/'+x.uid+'/friend','PUT',y);
   const pr=await call('/relationships/proposals','POST',x,{other:y.uid,role:'owner',terms:{}},201);
   await call('/relationships/proposals/'+pr.id,'POST',y,{action:'accept',version:pr.version,terms:{}});
   return (await call('/relationships','GET',x)).relations.find(r=>r.owner===x.uid&&r.dog===y.uid)
  }
  const r=await relate(a,b),r2=await relate(a,c),rev=await relate(b,d);
  const base='/tools/store',get=(who,id='owner')=>call(base+'?identity='+encodeURIComponent(id),'GET',who);
  const coins=(who,rel,amount,nonce,status=201)=>call(base+'/coins','POST',who,{relation_id:rel.id,amount,reason:'测试记账',nonce},status);
  await coins(a,r,50,'test-coin-1234');await coins(a,r,50,'test-coin-1234',200);await coins(a,r,-51,'test-coin-2345',409);
  await coins(b,r,20,'test-coin-3456',404);await coins(d,r,20,'test-coin-4567',404);
  await coins(a,r2,50,'test-coin-5678');await coins(b,rev,12,'test-coin-6789');
  assert.equal((await get(b,'dog:'+r.id)).balance,50);
  assert.equal((await get(b,'owner')).members[0].balance,12);
  await call(base+'/ledger/'+r.id,'GET',c,null,404);
  const ledger=await call(base+'/ledger/'+r.id,'GET',b);assert.equal(ledger.ledger.length,1);assert.equal(ledger.ledger[0].balance,50);
  const tomorrow=new Date(Date.now()+3*86400000).toISOString().slice(0,10);
  const payload={name:'一起看电影',price:12,expires_on:tomorrow,stock:2,per_dog_limit:1};
  const p=await call(base+'/products','POST',a,payload,201);
  assert.equal((await get(a)).products.length,1);
  assert.equal((await get(b,'dog:'+r.id)).products[0].price,12);
  assert.equal((await get(d,'dog:'+rev.id)).products.length,0);
  await call(base+'/products/'+p.id,'DELETE',b,null,404);
  await call(base+'/products/'+p.id,'PATCH',a,{...payload,revision:700},409);
  const redeem=(who,rel,product,nonce,status=201)=>call(base+'/redeem','POST',who,{relation_id:rel.id,product_id:product.id,revision:product.revision,price:product.price,nonce},status);
  await redeem(c,r,p,'purchase-invalid',404);
  const t=await redeem(b,r,p,'purchase-first-123');assert.equal(t.item_name,payload.name);assert.equal((await get(b,'dog:'+r.id)).balance,38);
  const retry=await redeem(b,r,p,'purchase-first-123',200);assert.equal(retry.id,t.id);
  await redeem(b,r,p,'purchase-first-456',409);
  const t2=await redeem(c,r2,p,'purchase-second-123');assert.equal((await get(a)).products[0].stock,0);
  await call(base+'/tickets/'+t.id+'/use','POST',b,{},404);
  await call(base+'/tickets/'+t.id+'/use','POST',a,{});await call(base+'/tickets/'+t.id+'/cancel','POST',a,{},409);
  const patched=await call(base+'/products/'+p.id,'PATCH',a,{name:'电影时光',price:20,expires_on:tomorrow,stock:2,per_dog_limit:1,revision:p.revision,change_stock:false});
  assert.equal(patched.stock,0);
  await call(base+'/tickets/'+t2.id+'/cancel','POST',a,{});await call(base+'/tickets/'+t2.id+'/cancel','POST',a,{});
  assert.equal((await get(c,'dog:'+r2.id)).balance,50);
  assert.equal((await get(a)).products[0].stock,1);
  const hist=(await get(a)).tickets.find(x=>x.id===t2.id);assert.equal(hist.price,12);assert.equal(hist.item_name,payload.name);
  await redeem(c,r2,p,'stale-old-price-123',409);
  const t3=await redeem(c,r2,patched,'new-price-123');
  assert.equal((await get(c,'dog:'+r2.id)).balance,30);
  await call(base+'/products/'+p.id,'DELETE',a);assert.equal((await get(a)).products.length,0);
  await call(base+'/tickets/'+t3.id+'/cancel','POST',c,{});
  assert.equal((await get(c,'dog:'+r2.id)).balance,50);
  assert.equal((await get(a)).tickets.length,3);
  const p2=await call(base+'/products','POST',a,{name:'库存竞争',price:5,expires_on:tomorrow,stock:1,per_dog_limit:null},201);
  const req=(who,rel,n)=>mf.dispatchFetch('http://localhost/api'+base+'/redeem',{method:'POST',headers:{Authorization:'Bearer '+who.token,'Content-Type':'application/json'},body:JSON.stringify({relation_id:rel.id,product_id:p2.id,revision:p2.revision,price:p2.price,nonce:n})});
  const rs=await Promise.all([req(b,r,'racing-purchase-b'),req(c,r2,'racing-purchase-c')]);assert.deepEqual(rs.map(x=>x.status).sort(),[201,409]);checks+=2;
  assert.equal((await get(a)).products[0].stock,0);
  assert.equal((await get(a)).tickets.filter(x=>x.product_id===p2.id).length,1);
  const p3=await call(base+'/products','POST',a,{name:'同单重复提交',price:5,expires_on:tomorrow,stock:1,per_dog_limit:null},201);
  const reqDup=()=>mf.dispatchFetch('http://localhost/api'+base+'/redeem',{method:'POST',headers:{Authorization:'Bearer '+b.token,'Content-Type':'application/json'},body:JSON.stringify({relation_id:r.id,product_id:p3.id,revision:p3.revision,price:p3.price,nonce:'duplicate-racing-123'})});
  const dup=await Promise.all([reqDup(),reqDup()]);assert.deepEqual(dup.map(x=>x.status).sort(),[200,201]);checks+=2;
  assert.equal((await get(a)).tickets.filter(x=>x.product_id===p3.id).length,1);
  // Dissolved relation must no longer have readable or writable module data.
  await call('/relationships/'+r.id+'/end','POST',b,{});
  await call(base+'?identity='+encodeURIComponent('dog:'+r.id),'GET',b,null,404);
  await call(base+'/ledger/'+r.id,'GET',a,null,404);
  await coins(a,r,1,'ended-rel-1234',404);
  assert.equal((await get(a)).members.length,1);
  console.log('PASS '+checks+' store API checks: balances, idempotency, atomic purchase/refund, snapshots, access isolation, concurrency');
 }finally{if(mf)await mf.dispose();fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
