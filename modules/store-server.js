// Puppy coin and store module. All money-like balances are fictional in-app points.
const storeActive=(alias='r')=>alias+".active=1 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src="+alias+".owner AND b.dst="+alias+".dog) OR (b.src="+alias+".dog AND b.dst="+alias+".owner))";
const storeDay=()=>new Date(now()+8*3600000).toISOString().slice(0,10);
const storeNonce=x=>{if(typeof x!=='string'||!/^[a-zA-Z0-9_-]{8,80}$/.test(x))err('请重新操作',400);return x};
const storeInt=(v,min,max)=>{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<min||v>max)err('请填写有效的整数');return v};
const storeNullable=(v,min,max)=>v===null?null:storeInt(v,min,max);
const storeDate=x=>{if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x)||!Number.isFinite(Date.parse(x))||new Date(x).toISOString().slice(0,10)!==x)err('请选择有效日期');return x};
async function storeRelation(db,me,id,kind='either'){
 const r=await one(db,'SELECT r.*,u.nickname dog_name,u.avatar dog_avatar,a.nickname owner_name,a.avatar owner_avatar,COALESCE((SELECT SUM(amount) FROM puppy_coin_ledger WHERE relation_id=r.id),0) balance FROM relationships r JOIN users u ON u.uid=r.dog JOIN users a ON a.uid=r.owner WHERE r.id=? AND '+storeActive()+' AND '+(kind==='owner'?'r.owner=?':kind==='dog'?'r.dog=?':'(r.owner=? OR r.dog=?)'),...([id,me,...(kind==='either'?[me]:[])]));
 if(!r)err('成员关系已结束或不可查看',404);return r;
}
async function storeOwner(db,me){const rows=await all(db,'SELECT r.id,r.owner,r.dog,u.nickname dog_name,u.avatar dog_avatar,COALESCE((SELECT SUM(amount) FROM puppy_coin_ledger WHERE relation_id=r.id),0) balance FROM relationships r JOIN users u ON u.uid=r.dog WHERE r.owner=? AND '+storeActive()+' ORDER BY u.nickname,r.id',me);if(!rows.length)err('暂无有效成员',404);return rows}
async function storeProduct(db,me,id){await storeOwner(db,me);const p=await one(db,"SELECT * FROM puppy_store_products WHERE id=? AND owner=? AND status<>'deleted'",id,me);if(!p)err('商品已不存在',404);return p}
const storeError=e=>{let m=String(e.message);if(m.includes('STORE_RELATION'))err('成员关系已结束',403);if(m.includes('STORE_BALANCE'))err('Puppy 币余额不足',409);if(m.includes('STORE_SOLD_OUT'))err('商品已售罄',409);if(m.includes('STORE_LIMIT'))err('已达到兑换次数上限',409);if(m.includes('STORE_CHANGED'))err('商品已更新，请刷新后再兑换',409);if(m.includes('STORE_WISH_CHANGED'))err('该愿望已处理',409);if(m.includes('STORE_TICKET_CHANGED'))err('票券已经处理',409);throw e};
function storeProductInput(o,old){
 const name=str(o.name,20,1),price=storeInt(o.price,1,100000000),expires_on=storeDate(o.expires_on);
 if(expires_on<storeDay()&&(!old||expires_on!==old.expires_on))err('有效期不能早于今天');
 return {name,price,expires_on,stock:storeNullable(o.stock,0,1000000),per_dog_limit:storeNullable(o.per_dog_limit,1,1000000)};
}
// Wish IDs, notes and authors never appear on the shared shelf. A converted wish
// keeps a permanent reference even if its regular product is later edited or deleted.
const storeWishProjection="w.id,w.relation_id,w.name,w.note,CASE WHEN p.id IS NOT NULL THEN 'published' ELSE w.status END status,w.created,COALESCE(w.changed,p.created) changed,r.dog,u.nickname dog_name,u.avatar dog_avatar,p.id product_id,p.status product_status";
async function storeWishes(db,me,owner,relation){
 return all(db,`SELECT ${storeWishProjection} FROM puppy_store_wishes w JOIN relationships r ON r.id=w.relation_id JOIN users u ON u.uid=r.dog LEFT JOIN puppy_store_products p ON p.wish_id=w.id WHERE ${storeActive()} AND ${owner?'r.owner=?':'r.dog=? AND r.id=?'} ORDER BY (w.status='pending' AND p.id IS NULL) DESC,w.id DESC LIMIT 200`,me,...(owner?[]:[relation]));
}
async function storeWish(db,me,id,owner){
 const w=await one(db,`SELECT ${storeWishProjection} FROM puppy_store_wishes w JOIN relationships r ON r.id=w.relation_id JOIN users u ON u.uid=r.dog LEFT JOIN puppy_store_products p ON p.wish_id=w.id WHERE w.id=? AND ${storeActive()} AND ${owner?'r.owner=?':'r.dog=?'}`,id,me);
 if(!w)err('愿望不存在或不可查看',404);return w;
}
async function storeWishApi(db,me,tail,method,req){
 if(tail==='/wishes'&&method==='POST'){
  const o=await body(req),rel=await storeRelation(db,me,uid(o.relation_id),'dog'),name=str(o.name,20,1),note=str(o.note||'',500),nonce='store:wish:'+rel.id+':'+storeNonce(o.nonce);
  const replay=await one(db,'SELECT id,name,note FROM puppy_store_wishes WHERE nonce=?',nonce);
  if(replay){if(replay.name!==name||replay.note!==note)err('操作已变更，请重新提交',409);return json(await storeWish(db,me,replay.id,false))}
  const w=await one(db,'INSERT INTO puppy_store_wishes(relation_id,name,note,created,nonce) VALUES(?,?,?,?,?) ON CONFLICT(nonce) DO NOTHING RETURNING id',rel.id,name,note,now(),nonce);
  if(!w){const old=await one(db,'SELECT id,name,note FROM puppy_store_wishes WHERE nonce=?',nonce);if(!old||old.name!==name||old.note!==note)err('操作已变更，请重新提交',409);return json(await storeWish(db,me,old.id,false))}
  return json(await storeWish(db,me,w.id,false),201);
 }
 const m=tail.match(/^\/wishes\/(\d+)\/(publish|decline|withdraw)$/);
 if(!m||method!=='POST')err('页面不存在',404);
 const id=uid(m[1]),action=m[2],w=await storeWish(db,me,id,action!=='withdraw');
 if(action==='publish'){
  if(w.status==='published'){const p=await one(db,'SELECT * FROM puppy_store_products WHERE wish_id=? AND owner=?',id,me);return json(p)}
  if(w.status!=='pending')err('该愿望已处理',409);
  // Owner confirms a complete regular shelf item. No redemption or coin movement.
  const x=storeProductInput(await body(req)),time=now();
  const p=await one(db,`INSERT INTO puppy_store_products(owner,name,price,expires_on,stock,per_dog_limit,created,updated,wish_id)
   SELECT ?,?,?,?,?,?,?,?,w.id FROM puppy_store_wishes w JOIN relationships r ON r.id=w.relation_id
   WHERE w.id=? AND r.owner=? AND w.status='pending' AND ${storeActive()} AND NOT EXISTS(SELECT 1 FROM puppy_store_products p WHERE p.wish_id=w.id)
   RETURNING *`,me,x.name,x.price,x.expires_on,x.stock,x.per_dog_limit,time,time,id,me);
  if(p)return json(p,201);
  const current=await storeWish(db,me,id,true);if(current.status==='published')return json(await one(db,'SELECT * FROM puppy_store_products WHERE wish_id=? AND owner=?',id,me));
  err('该愿望已处理',409);
 }
 const status=action==='decline'?'declined':'withdrawn';if(w.status===status)return json(w);if(w.status!=='pending')err('该愿望已处理',409);
 const changed=await one(db,`UPDATE puppy_store_wishes SET status=?,changed=? WHERE id=? AND status='pending' AND NOT EXISTS(SELECT 1 FROM puppy_store_products p WHERE p.wish_id=puppy_store_wishes.id)
 AND EXISTS(SELECT 1 FROM relationships r WHERE r.id=puppy_store_wishes.relation_id AND ${storeActive()} AND ${action==='decline'?'r.owner=?':'r.dog=?'}) RETURNING id`,status,now(),id,me);
 const current=await storeWish(db,me,id,action!=='withdraw');
 if(!changed&&current.status!==status)err('该愿望已处理',409);return json(current);
}
async function storeApi(db,me,path,method,req,env){try{
 const base='/api/tools/store',tail=path.slice(base.length),q=new URL(req.url).searchParams;
 if(tail==='/wishes'||tail.startsWith('/wishes/'))return await storeWishApi(db,me,tail,method,req);
 if(tail==='/summary'&&method==='GET'){
 const who=q.get('identity')||'owner';
 if(who==='owner'){await storeOwner(db,me);const a=await one(db,"SELECT count(*) n FROM puppy_store_products WHERE owner=? AND status='active' AND expires_on>=? AND (stock IS NULL OR stock<>0)",me,storeDay()),b=await one(db,"SELECT count(*) n FROM puppy_store_tickets t JOIN relationships r ON r.id=t.relation_id WHERE r.owner=? AND "+storeActive()+" AND t.status='pending'",me);return json({products:a.n,pending:b.n})}
 if(!/^dog:\d+$/.test(who))err('请选择有效身份');const rel=await storeRelation(db,me,uid(who.slice(4)),'dog'),t=await one(db,"SELECT count(*) n FROM puppy_store_tickets WHERE relation_id=? AND status='pending'",rel.id);return json({balance:rel.balance,pending:t.n});
 }
 if(tail===''&&method==='GET'){
  const who=q.get('identity')||'owner';
  if(who==='owner'){
   const members=await storeOwner(db,me),products=await all(db,"SELECT * FROM puppy_store_products WHERE owner=? AND status<>'deleted' ORDER BY id DESC LIMIT 200",me);
   const tickets=await all(db,"SELECT t.* FROM puppy_store_tickets t JOIN relationships r ON r.id=t.relation_id WHERE r.owner=? AND "+storeActive()+" ORDER BY (t.status='pending') DESC,t.id DESC LIMIT 300",me);
   return json({members,products,tickets,wishes:await storeWishes(db,me,true),today:storeDay()});
  }
  if(!/^dog:\d+$/.test(who))err('请选择有效身份');
  const rel=await storeRelation(db,me,uid(who.slice(4)),'dog');
  const products=await all(db,"SELECT p.id,p.owner,p.name,p.price,p.expires_on,p.stock,p.per_dog_limit,p.status,p.revision,p.created,p.updated,(SELECT count(*) FROM puppy_store_tickets t WHERE t.product_id=p.id AND t.relation_id=? AND t.status<>'cancelled') owned FROM puppy_store_products p WHERE p.owner=? AND p.status='active' ORDER BY p.id DESC LIMIT 200",rel.id,rel.owner);
  const tickets=await all(db,"SELECT * FROM puppy_store_tickets WHERE relation_id=? ORDER BY (status='pending') DESC,id DESC LIMIT 300",rel.id);
  return json({relation:rel,balance:rel.balance,products,tickets,wishes:await storeWishes(db,me,false,rel.id),today:storeDay()});
 }
 let m=tail.match(/^\/ledger\/(\d+)$/);
 if(m&&method==='GET'){
  const rel=await storeRelation(db,me,uid(m[1]));
  const ledger=await all(db,'SELECT id,amount,reason,created,(SELECT COALESCE(SUM(x.amount),0) FROM puppy_coin_ledger x WHERE x.relation_id=l.relation_id AND x.id<=l.id) balance FROM puppy_coin_ledger l WHERE l.relation_id=? ORDER BY id DESC LIMIT 200',rel.id);
  return json({relation:rel,ledger});
 }
 if(tail==='/coins'&&method==='POST'){
  const o=await body(req),r=await storeRelation(db,me,uid(o.relation_id),'owner'),amount=storeInt(o.amount,-100000000,100000000),reason=str(o.reason,200,1),nonce='store:adjust:'+r.id+':'+storeNonce(o.nonce);
  if(!amount)err('请填写数量');
  const replay=await one(db,'SELECT amount,reason FROM puppy_coin_ledger WHERE nonce=?',nonce);
  if(replay){if(replay.amount!==amount||replay.reason!==reason)err('操作已变更，请重新提交',409);return json({ok:true,balance:(await storeRelation(db,me,r.id,'owner')).balance})}
  const inserted=await one(db,'INSERT INTO puppy_coin_ledger(relation_id,amount,reason,created,nonce) SELECT ?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM puppy_coin_ledger WHERE nonce=?) RETURNING id',r.id,amount,reason,now(),nonce,nonce);
  if(!inserted){const hit=await one(db,'SELECT amount,reason FROM puppy_coin_ledger WHERE nonce=?',nonce);if(!hit||hit.amount!==amount||hit.reason!==reason)err('操作已变更，请重新提交',409)}
  return json({ok:true,balance:(await storeRelation(db,me,r.id,'owner')).balance},inserted?201:200);
 }
 if(tail==='/products'&&method==='POST'){
  await storeOwner(db,me);const x=storeProductInput(await body(req)),t=now();
  const p=await one(db,'INSERT INTO puppy_store_products(owner,name,price,expires_on,stock,per_dog_limit,created,updated) VALUES(?,?,?,?,?,?,?,?) RETURNING *',me,x.name,x.price,x.expires_on,x.stock,x.per_dog_limit,t,t);return json(p,201);
 }
 m=tail.match(/^\/products\/(\d+)$/);
 if(m&&['PATCH','DELETE'].includes(method)){
  const id=uid(m[1]),p=await storeProduct(db,me,id);
  if(method==='DELETE'){await run(db,"UPDATE puppy_store_products SET status='deleted',revision=revision+1,updated=? WHERE id=? AND owner=?",now(),id,me);return json({ok:true})}
  const o=await body(req);if(storeInt(o.revision,1,2147483647)!==p.revision)err('商品已更新，请重新查看',409);
  if(o.status!==undefined){
   if(!['active','removed'].includes(o.status))err('请选择有效状态');
   const next=await one(db,'UPDATE puppy_store_products SET status=?,revision=revision+1,updated=? WHERE id=? AND owner=? AND revision=? RETURNING *',o.status,now(),id,me,p.revision);if(!next)err('商品已更新，请重新查看',409);return json(next);
  }
  const x=storeProductInput(o,p);
  // If stock field was unchanged in the edit form, preserve the current (possibly redeemed) quantity.
  const changeStock=o.change_stock===true;
  const next=await one(db,'UPDATE puppy_store_products SET name=?,price=?,expires_on=?,stock=CASE WHEN ? THEN ? ELSE stock END,per_dog_limit=?,revision=revision+1,updated=? WHERE id=? AND owner=? AND revision=? RETURNING *',x.name,x.price,x.expires_on,Number(changeStock),x.stock,x.per_dog_limit,now(),id,me,p.revision);
  if(!next)err('商品已更新，请重新查看',409);return json(next);
 }
 if(tail==='/redeem'&&method==='POST'){
  const o=await body(req),r=await storeRelation(db,me,uid(o.relation_id),'dog'),id=uid(o.product_id),nonce='store:ticket:'+r.id+':'+storeNonce(o.nonce);
  const replay=await one(db,'SELECT * FROM puppy_store_tickets WHERE nonce=? AND relation_id=?',nonce,r.id);
  if(replay){if(replay.product_id!==id)err('操作已变更，请重新提交',409);return json(replay)}
  const p=await one(db,'SELECT * FROM puppy_store_products WHERE id=? AND owner=?',id,r.owner);
  if(!p||p.status!=='active')err('商品已下架',404);
  const rev=storeInt(o.revision,1,2147483647),price=storeInt(o.price,1,100000000);
  if(rev!==p.revision||price!==p.price)err('商品已更新，请刷新后再兑换',409);
  const t=await one(db,"INSERT INTO puppy_store_tickets(relation_id,product_id,item_name,price,product_revision,owner_name,dog_name,redeemed,nonce) SELECT ?,?,?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM puppy_store_tickets WHERE nonce=?) RETURNING *",r.id,p.id,p.name,price,rev,r.owner_name,r.dog_name,now(),nonce,nonce);
  if(!t){const hit=await one(db,'SELECT * FROM puppy_store_tickets WHERE nonce=? AND relation_id=?',nonce,r.id);if(!hit||hit.product_id!==id)err('操作已变更，请重新提交',409);return json(hit)}return json(t,201);
 }
 m=tail.match(/^\/tickets\/(\d+)\/(use|cancel)$/);
 if(m&&method==='POST'){
  const ticket=await one(db,'SELECT t.* FROM puppy_store_tickets t JOIN relationships r ON r.id=t.relation_id WHERE t.id=? AND '+storeActive()+' AND '+(m[2]==='use'?'r.owner=?':'(r.owner=? OR r.dog=?)'),uid(m[1]),me,...(m[2]==='use'?[]:[me]));if(!ticket)err('票券不存在',404);
  await storeRelation(db,me,ticket.relation_id,m[2]==='use'?'owner':'either');const status=m[2]==='use'?'used':'cancelled';
  if(ticket.status===status)return json(ticket);
  if(ticket.status!=='pending')err('票券已经处理',409);
  const next=await one(db,"UPDATE puppy_store_tickets SET status=?,changed=? WHERE id=? AND status='pending' RETURNING *",status,now(),ticket.id);
  if(!next){const hit=await one(db,'SELECT * FROM puppy_store_tickets WHERE id=?',ticket.id);if(hit?.status===status)return json(hit);err('票券已经处理',409)}return json(next);
 }
 err('页面不存在',404);
}catch(error){storeError(error)}}
