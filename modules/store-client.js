// Store: independent role page; identity-specific balances and receipts.
let storeState=null,storePoll=null,storeTear=null,storeBusy=false;
const storePath='/tools/store';
const storeStill=ctx=>ctx&&ctx.stamp===serial&&ctx.t===token&&screen==='role-tool'&&param==='store|'+ctx.identity;
const storeFetch=ctx=>api(storePath+'?identity='+encodeURIComponent(ctx.identity));
const storeRefreshCtx=()=>storeState?.ctx;
const storeNum=n=>Number(n||0).toLocaleString('zh-CN');
const storeTime=t=>t?new Date(Number(t)).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'—';
const storeNewNonce=()=>crypto.randomUUID().replaceAll('-','');
const storeStatus={pending:'待使用',used:'已使用',cancelled:'已取消'};
const storeWishStatus={pending:'待处理',published:'已上架',declined:'未采纳',withdrawn:'已撤回'};
const storeEmpty=s=>'<div class="store-empty">'+icon('paw')+'<p>'+e(s)+'</p></div>';
const storeChip=s=>'<span class="store-chip">'+e(s)+'</span>';
const storeCoin=n=>'<span class="store-coin"><b>'+storeNum(n)+'</b> 币</span>';
function storeProductCard(p,d,owner){
 let expired=p.expires_on<d.today,sold=p.stock===0,limit=p.per_dog_limit!==null&&Number(p.owned)>=Number(p.per_dog_limit),insufficient=Number(d.balance)<Number(p.price),status=p.status==='removed'?'已下架':expired?'已过期':sold?'已售罄':limit?'已兑满':'在售';
 const detail='有效期至 '+p.expires_on+' · '+(p.stock===null?'库存不限':'剩 '+p.stock+' 份')+(p.per_dog_limit===null?'':' · 每人限兑 '+p.per_dog_limit+' 次'+(!owner?' / 已兑 '+p.owned+' 次':''));
 return '<article class="store-product"><div class="store-product-body"><div class="store-product-name"><strong>'+e(p.name)+'</strong>'+storeChip(status)+'</div><p>'+e(detail)+'</p>'+storeCoin(p.price)+'</div>'+(owner?'<div class="store-product-actions">'+button('编辑','store-edit',p.id,'secondary')+button(p.status==='active'?'下架':'重新上架','store-toggle',p.id,'secondary')+button('删除','store-delete',p.id,'secondary store-warn')+'</div>':(!(expired||sold||limit||insufficient)&&p.status==='active'?button('兑换','store-redeem',p.id,'primary store-redeem'):'<button disabled class="secondary store-redeem">'+e(expired?'已过期':sold?'已售罄':limit?'已兑满':insufficient?'余额不足':'已下架')+'</button>'))+'</article>';
}
function storeTicket(t,owner,tear=false){
 const pending=t.status==='pending',status=tear?'pending':t.status;
 return '<div class="store-ticket-wrap"><article class="store-ticket '+(status!=='pending'?'store-ticket-muted':'')+(tear?' store-ticket-tearing':'')+'"><div class="store-ticket-main"><div class="store-ticket-top"><span>'+icon('paw')+' PUPPY TICKET</span>'+storeChip(storeStatus[status])+'</div><h3>'+e(t.item_name)+'</h3><dl><div><dt>小狗</dt><dd>'+e(t.dog_name)+'</dd></div><div><dt>主人</dt><dd>'+e(t.owner_name)+'</dd></div><div><dt>兑换时间</dt><dd>'+e(storeTime(t.redeemed))+'</dd></div><div><dt>'+(status==='cancelled'?'取消时间':'使用时间')+'</dt><dd>'+e(status==='pending'?'等待确认':storeTime(t.changed))+'</dd></div></dl><p class="store-ticket-hint">'+(status==='pending'?'等主人确认后，撕下票根':status==='used'?'票根已经收好啦':'已取消，Puppy 币已返还')+'</p>'+(status==='used'||tear?'<span class="store-stamp">'+icon('paw')+'</span>':'')+'</div><div class="store-stub"><small>PUPPY 票根</small><small>NO. '+String(t.id).padStart(6,'0')+'</small>'+storeCoin(t.price)+'<span class="store-barcode"></span></div></article>'+(!tear&&pending?'<div class="store-ticket-actions">'+(owner?button('确认使用','store-ticket-use',t.id,'primary'):'')+button('取消并退币','store-ticket-cancel',t.id,'secondary')+'</div>':'')+'</div>';
}
function storeTabs(state){
 const {ctx,tab}=state,items=ctx.owner?[['goods','货架'],['coins','Puppy 币'],['tickets','小狗的票夹'],['wishes','愿望清单']]:[['goods','货架'],['tickets','我的票夹'],['wishes','愿望清单']];
 return '<div class="store-tabs">'+items.map(([id,txt])=>button(txt,'store-tab',id,id===tab?'store-tab current':'store-tab')).join('')+'</div>';
}
function storeWishCard(w,owner){
 const status=storeWishStatus[w.status]||'待处理';
 return '<article class="store-product store-wish-card"><div class="store-product-body"><div class="store-product-name"><strong>'+e(w.name)+'</strong>'+storeChip(status)+'</div>'+(owner?'<div class="store-wish-person">'+av({nickname:w.dog_name,avatar:w.dog_avatar},'sm')+' <strong>'+e(w.dog_name)+'</strong></div>':'')+(w.note?'<p class="store-wish-note">'+e(w.note)+'</p>':'')+'<p>'+e(storeTime(w.created))+'</p>'+(w.status==='published'&&w.product_status!=='active'?'<small>商品已下架</small>':'')+'</div>'+(w.status==='pending'?'<div class="store-product-actions">'+(owner?button('转为商品','store-wish-publish',w.id,'primary')+button('暂不采纳','store-wish-decline',w.id,'secondary'):button('撤回愿望','store-wish-withdraw',w.id,'secondary'))+'</div>':'')+'</article>';
}
function storeLedgerView(data,owner){const r=data.relation;return '<section class="store-balance"><span>'+e(owner?r.dog_name+' 的 Puppy 币':'我的 Puppy 币')+'</span><strong>'+storeNum(r.balance)+' <small>币</small></strong></section><h2>币流水</h2>'+(data.ledger.map(x=>'<div class="store-ledger-row"><div><strong>'+e(x.reason)+'</strong><small>'+e(storeTime(x.created))+' · 余额 '+storeNum(x.balance)+'</small></div><b class="'+(x.amount>0?'store-positive':'store-negative')+'">'+(x.amount>0?'+':'')+storeNum(x.amount)+'</b></div>').join('')||storeEmpty('还没有流水'));}
function storeRender(s=storeState){
 if(!s||!storeStill(s.ctx)||!s.data)return;
 const {ctx,data:d,tab}=s;let content='',title=ctx.owner?'我的商店':'主人的商店';
 if(s.form==='product'){
  const p=s.edit||s.publishWish||{};content='<div class="store-form-head">'+button('‹ 返回商店','store-return','','secondary')+'</div><h2>'+(s.edit?'编辑物品':s.publishWish?'愿望转为商品':'上架新物品')+'</h2>'+(s.publishWish?'<p class="store-wish-explain">上架后所有小狗均可兑换，愿望内容仅双方可见。</p>':'')+'<form id="store-product-form" class="store-form"><label>物品名称<input name="name" required maxlength="20" placeholder="例如：一起看一场电影" value="'+e(p.name||'')+'"></label><label>兑换价格（Puppy 币）<input type="number" name="price" required min="1" max="100000000" value="'+e(p.price??'')+'" placeholder="例如：30"></label><div class="store-form-grid"><label>库存<input type="number" name="stock" min="0" max="1000000" placeholder="留空不限" value="'+e(p.stock??'')+'"></label><label>每人限兑<input type="number" name="limit" min="1" max="1000000" placeholder="留空不限" value="'+e(p.per_dog_limit??'')+'"></label></div><label>有效期至（含当天）<input type="date" name="expires" required value="'+e(p.expires_on||'')+'" '+(!s.edit?'min="'+e(d.today)+'"':'')+'></label><button class="primary" type="submit">'+(s.edit?'保存修改':'确认上架')+'</button></form>';
 }else if(s.form==='wish'){
  content='<div class="store-form-head">'+button('‹ 返回愿望清单','store-return','','secondary')+'</div><h2>新愿望</h2><form id="store-wish-form" class="store-form"><label>愿望<input name="name" maxlength="20" required placeholder="例如：一起看电影"></label><label>想对主人说<textarea name="note" maxlength="500" rows="4" placeholder="可选"></textarea></label><button type="submit" class="primary">提交愿望</button></form>';
 }else if(s.form==='coin'){
  const r=d.members.find(x=>x.id===s.relationId);if(!r)return;
  content='<div class="store-form-head">'+button('‹ 返回商店','store-return','','secondary')+'</div><h2>'+e(s.sign>0?'给 '+r.dog_name+' 加币':'给 '+r.dog_name+' 扣币')+'</h2><div class="store-balance"><span>当前余额</span><strong>'+storeNum(r.balance)+' <small>币</small></strong></div><form id="store-adjust-form" class="store-form"><label>数量<input type="number" name="amount" required min="1" max="'+e(s.sign<0?Math.max(1,r.balance):100000000)+'" placeholder="输入数量"></label><label>原因 <span class="store-required">*</span><textarea name="reason" required maxlength="200" rows="3" placeholder="'+(s.sign>0?'为什么加币？':'为什么扣币？')+'"></textarea></label><button type="submit" class="'+(s.sign>0?'primary':'secondary store-warn')+'">确认'+(s.sign>0?'加币':'扣币')+'</button></form>';
 }else if(s.form==='ledger'){
  content='<div class="store-form-head">'+button('‹ 返回商店','store-return','','secondary')+'</div>'+ (s.ledger?storeLedgerView(s.ledger,ctx.owner):'<h2>币流水</h2><p class="muted">正在更新流水…</p>');
 }else{
  if(!ctx.owner)content+='<section class="store-balance"><span>我的 Puppy 币</span><strong>'+storeNum(d.balance)+' <small>币</small></strong>'+button('查看流水','store-ledger',d.relation.id,'store-ledger-link')+'</section>';
  content+=storeTabs(s);
  if(tab==='goods')content+='<div class="store-section-heading"><h2>'+'货架'+'</h2>'+(ctx.owner?button(icon('plus')+' 上架','store-add','','primary'):'')+'</div><div class="store-list">'+(d.products.map(p=>storeProductCard(p,d,ctx.owner)).join('')||storeEmpty(ctx.owner?'货架上还没有物品':'暂无物品'))+'</div>';
  else if(tab==='tickets'){
   const pending=d.tickets.filter(t=>t.status==='pending').length;
   content+='<div class="store-section-heading"><h2>'+(ctx.owner?'小狗的票夹':'我的票夹')+'</h2>'+storeChip(pending+' 张待使用')+'</div><div class="store-list">'+(d.tickets.map(t=>storeTicket(t,ctx.owner)).join('')||storeEmpty('还没有兑换记录'))+'</div>';
  }else if(tab==='wishes'){
   const wishes=d.wishes||[];
   content+='<div class="store-section-heading"><h2>愿望清单</h2>'+(!ctx.owner?button(icon('plus')+' 新愿望','store-wish-add','','primary'):storeChip(wishes.filter(w=>w.status==='pending').length+' 项待处理'))+'</div><div class="store-list">'+(wishes.map(w=>storeWishCard(w,ctx.owner)).join('')||storeEmpty('还没有愿望'))+'</div>';
  }else if(tab==='coins'&&ctx.owner){
   content+='<h2>小狗的 Puppy 币</h2><div class="store-list">'+d.members.map(r=>'<article class="store-member"><div class="store-member-top">'+av({nickname:r.dog_name,avatar:r.dog_avatar})+'<strong>'+e(r.dog_name)+'</strong>'+storeCoin(r.balance)+'</div><div class="store-member-actions">'+button('+ 加币','store-adjust-add',r.id,'primary')+button('− 扣币','store-adjust-sub',r.id,'secondary')+button('流水','store-ledger',r.id,'secondary')+'</div></article>').join('')+'</div>';
  }
 }
 shell(sub(title,button(icon('refresh'),'store-refresh','','iconbutton'))+'<div class="pagepad store-page">'+content+'</div>');hydrate();
 const prod=$('#store-product-form');if(prod)prod.addEventListener('submit',storeProductSubmit);
 const wish=$('#store-wish-form');if(wish)wish.addEventListener('submit',storeWishSubmit);
 const coin=$('#store-adjust-form');if(coin)coin.addEventListener('submit',storeCoinSubmit);
}
async function storeLoad(s=storeState,{quiet=false}={}){
 if(!s||!storeStill(s.ctx))return;
 try{
  const d=await storeFetch(s.ctx);if(!storeStill(s.ctx)||s!==storeState)return;
  const previous=s.data,justUsed=!s.ctx.owner&&previous&&d.tickets.find(t=>t.status==='used'&&previous.tickets.some(x=>x.id===t.id&&x.status==='pending'));
  s.data=d;if(!quiet||JSON.stringify(previous)!==JSON.stringify(d)){if(!s.form)storeRender(s)}
  if(justUsed)storeTearTicket(justUsed,s.ctx);
 }catch(ex){if(!storeStill(s.ctx)||s!==storeState)return;if([401,403,404,410].includes(ex.status))s.data=null;if(!quiet||!s.data){toast(ex.message);if(!s.data)shell(sub(s.ctx.title)+'<div class="pagepad store-page">'+storeEmpty('商店暂时加载失败')+button('重试','store-refresh','','primary')+'</div>')}}
}
function storeCold(s){const ctx=s.ctx;shell(sub(ctx.owner?'我的商店':'主人的商店',button(icon('refresh'),'store-refresh','','iconbutton'))+'<div class="pagepad store-page">'+(!ctx.owner?'<section class="store-balance"><span>我的 Puppy 币</span><strong>— <small>币</small></strong><button class="store-ledger-link" disabled>查看流水</button></section>':'')+storeTabs(s)+'<div class="store-section-heading"><h2>'+(s.tab==='tickets'?(ctx.owner?'小狗的票夹':'我的票夹'):s.tab==='coins'?'小狗的 Puppy 币':s.tab==='wishes'?'愿望清单':'货架')+'</h2></div><div class="store-list"><p class="muted" role="status">正在更新…</p></div></div>');}
roleModules.store=async ctx=>{
 clearInterval(storePoll);storeState={ctx,data:typeof modulePeek==='function'?modulePeek(storePath+'?identity='+encodeURIComponent(ctx.identity)):null,tab:'goods',form:null,ledger:null,nonces:new Map()};const s=storeState;
 if(s.data)storeRender(s);else storeCold(s);
 await storeLoad(s);if(!storeStill(ctx))return;
 storePoll=setInterval(()=>{if(!storeStill(ctx)){clearInterval(storePoll);return}if(document.hidden||storeBusy||activeDialog||s.form||storeTear)return;storeLoad(s,{quiet:true})},6000);
};
roleWidgets.store=async (ctx,cached=false)=>{const path=storePath+'/summary?identity='+encodeURIComponent(ctx.identity),d=cached?modulePeek(path):await api(path);if(!d)return '';return ctx.owner?'<div class="store-widget"><span>货架在售 <b>'+e(d.products)+'</b> 件</span><span>待使用票券 <b>'+e(d.pending)+'</b> 张</span></div>':'<div class="store-widget"><span>我的 Puppy 币 <b>'+storeNum(d.balance)+'</b></span><span>待使用票券 <b>'+e(d.pending)+'</b> 张</span></div>';};
async function storeMutate(fn){
 const s=storeState;if(!s||!storeStill(s.ctx)||storeBusy)return;storeBusy=true;
 try{const out=await fn(s);if(!storeStill(s.ctx)||storeState!==s)return;return out}catch(ex){if(storeStill(s.ctx))toast(ex.message)}finally{storeBusy=false}
}
async function storeProductSubmit(ev){
 ev.preventDefault();const form=ev.currentTarget,btn=form.querySelector('[type=submit]');btn.disabled=true;
 await storeMutate(async s=>{
  const f=new FormData(form),p=s.edit,stock=f.get('stock')===''?null:Number(f.get('stock')),payload={name:f.get('name'),price:Number(f.get('price')),expires_on:f.get('expires'),stock,per_dog_limit:f.get('limit')===''?null:Number(f.get('limit'))};
  if(p){payload.revision=p.revision;payload.change_stock=stock!==p.stock}
  await api(s.publishWish?storePath+'/wishes/'+s.publishWish.id+'/publish':storePath+'/products'+(p?'/'+p.id:''),p?'PATCH':'POST',payload);
  if(!storeStill(s.ctx))return;s.form=null;s.tab='goods';s.publishWish=null;toast(p?'已保存修改':'已上架');await storeLoad(s);storeRender(s);
 });btn.disabled=false;
}
async function storeWishSubmit(ev){
 ev.preventDefault();const form=ev.currentTarget,btn=form.querySelector('[type=submit]');btn.disabled=true;
 await storeMutate(async s=>{
  if(s.ctx.owner)return;
  const f=new FormData(form),name=String(f.get('name')).trim(),note=String(f.get('note')).trim(),fp=JSON.stringify([s.data.relation.id,name,note]);
  if(!name){toast('请填写愿望');return}
  if(s.wishFingerprint!==fp){s.wishFingerprint=fp;s.wishNonce=storeNewNonce()}
  await api(storePath+'/wishes','POST',{relation_id:s.data.relation.id,name,note,nonce:s.wishNonce});
  if(!storeStill(s.ctx))return;s.form=null;s.tab='wishes';s.wishNonce=null;s.wishFingerprint=null;toast('愿望已送达');await storeLoad(s);storeRender(s);
 });btn.disabled=false;
}
async function storeCoinSubmit(ev){
 ev.preventDefault();const form=ev.currentTarget,btn=form.querySelector('[type=submit]');btn.disabled=true;
 await storeMutate(async s=>{
  const f=new FormData(form),amount=Number(f.get('amount'))*s.sign,reason=String(f.get('reason')).trim();if(!reason){toast('请填写原因');return}
  const fp=JSON.stringify([s.relationId,amount,reason]);if(s.coinFingerprint!==fp){s.coinNonce=storeNewNonce();s.coinFingerprint=fp}
  await api(storePath+'/coins','POST',{relation_id:s.relationId,amount,reason,nonce:s.coinNonce});
  if(!storeStill(s.ctx))return;s.form=null;s.tab='coins';toast(s.sign>0?'已加币':'已扣币');await storeLoad(s);storeRender(s);
 });btn.disabled=false;
}
function storeTearTicket(t,ctx){
 if(!storeStill(ctx)||storeTear)return;
 const node=document.createElement('div');node.className='store-tear-overlay';node.setAttribute('role','status');node.innerHTML='<div class="store-tear-stage">'+storeTicket(t,false,true)+'<p>票根已收好啦 · 轻触跳过</p></div>';document.body.append(node);storeTear=node;let timer;
 const done=()=>{clearTimeout(timer);node.remove();if(storeTear===node)storeTear=null};node.onclick=done;timer=setTimeout(done,2200);
}
Object.assign(roleModuleActions,{
 'store-tab':id=>{const s=storeState;if(!s||!storeStill(s.ctx)||!['goods','tickets','wishes',...(s.ctx.owner?['coins']:[])].includes(id))return;s.form=null;s.publishWish=null;s.tab=id;if(s.data)storeRender(s);else storeCold(s)},
 'store-refresh':async()=>{const s=storeState;if(!s||!storeStill(s.ctx))return;if(s.form==='ledger'){s.ledger=await api(storePath+'/ledger/'+s.relationId);storeRender(s)}else await storeLoad(s)},
 'store-return':()=>{const s=storeState;if(!s||!storeStill(s.ctx))return;s.form=null;s.publishWish=null;storeRender(s)},
 'store-add':()=>{const s=storeState;if(!s||!storeStill(s.ctx)||!s.ctx.owner)return;s.form='product';s.edit=null;s.publishWish=null;storeRender(s)},
 'store-edit':id=>{const s=storeState;if(!s||!storeStill(s.ctx)||!s.ctx.owner)return;s.edit=s.data.products.find(x=>x.id===Number(id));if(!s.edit)return;s.publishWish=null;s.form='product';storeRender(s)},
 'store-toggle':id=>storeMutate(async s=>{const p=s.data.products.find(x=>x.id===Number(id));if(!p||!s.ctx.owner)return;const status=p.status==='active'?'removed':'active';await api(storePath+'/products/'+p.id,'PATCH',{status,revision:p.revision});await storeLoad(s);if(storeStill(s.ctx))toast(status==='active'?'已重新上架':'已下架')}),
 'store-delete':id=>storeMutate(async s=>{const p=s.data.products.find(x=>x.id===Number(id));if(!p||!s.ctx.owner)return;if(!await askConfirm('删除「'+p.name+'」？','已兑换的票券保留，待使用的票券仍可确认或退币。','删除',true)||!storeStill(s.ctx))return;await api(storePath+'/products/'+p.id,'DELETE');await storeLoad(s);if(storeStill(s.ctx))toast('已删除')}),
 'store-redeem':id=>storeMutate(async s=>{const d=s.data,p=d.products.find(x=>x.id===Number(id));if(!p||s.ctx.owner)return;if(!await askConfirm('兑换「'+p.name+'」？','花费 '+p.price+' 币，存入票夹。','确认兑换')||!storeStill(s.ctx))return;const k=p.id+':'+p.revision;let nonce=s.nonces.get(k);if(!nonce){nonce=storeNewNonce();s.nonces.set(k,nonce)}await api(storePath+'/redeem','POST',{relation_id:d.relation.id,product_id:p.id,revision:p.revision,price:p.price,nonce});if(!storeStill(s.ctx))return;s.nonces.delete(k);s.tab='tickets';await storeLoad(s);toast('已放入票夹')}),
 'store-ticket-use':id=>storeMutate(async s=>{const t=s.data.tickets.find(x=>x.id===Number(id));if(!t||!s.ctx.owner)return;if(!await askConfirm('确认使用「'+t.item_name+'」？','这张票券将标记为已使用。','确认使用')||!storeStill(s.ctx))return;const out=await api(storePath+'/tickets/'+t.id+'/use','POST',{});if(!storeStill(s.ctx))return;await storeLoad(s);storeTearTicket(out,s.ctx)}),
 'store-ticket-cancel':id=>storeMutate(async s=>{const t=s.data.tickets.find(x=>x.id===Number(id));if(!t)return;if(!await askConfirm('取消「'+t.item_name+'」？','将返还 '+t.price+' 币。','取消并退币',true)||!storeStill(s.ctx))return;await api(storePath+'/tickets/'+t.id+'/cancel','POST',{});await storeLoad(s);if(storeStill(s.ctx))toast('已取消，Puppy 币已返还')}),
 'store-wish-add':()=>{const s=storeState;if(!s||!storeStill(s.ctx)||s.ctx.owner||!s.data)return;s.form='wish';s.wishFingerprint=null;s.wishNonce=null;storeRender(s)},
 'store-wish-publish':id=>{const s=storeState;if(!s||!storeStill(s.ctx)||!s.ctx.owner)return;const w=(s.data.wishes||[]).find(x=>x.id===Number(id)&&x.status==='pending');if(!w)return;s.edit=null;s.publishWish=w;s.form='product';storeRender(s)},
 'store-wish-decline':id=>storeMutate(async s=>{const w=(s.data.wishes||[]).find(x=>x.id===Number(id)&&x.status==='pending');if(!w||!s.ctx.owner||!await askConfirm('暂不采纳愿望？','','确认')||!storeStill(s.ctx))return;await api(storePath+'/wishes/'+w.id+'/decline','POST',{});await storeLoad(s);if(storeStill(s.ctx))toast('已处理愿望')}),
 'store-wish-withdraw':id=>storeMutate(async s=>{const w=(s.data.wishes||[]).find(x=>x.id===Number(id)&&x.status==='pending');if(!w||s.ctx.owner||!await askConfirm('撤回愿望？','','撤回')||!storeStill(s.ctx))return;await api(storePath+'/wishes/'+w.id+'/withdraw','POST',{});await storeLoad(s);if(storeStill(s.ctx))toast('已撤回')}),
 'store-adjust-add':id=>storeAdjust(id,1),
 'store-adjust-sub':id=>storeAdjust(id,-1),
 'store-ledger':async id=>{const s=storeState;if(!s||!storeStill(s.ctx))return;s.form='ledger';s.relationId=Number(id);s.ledger=typeof modulePeek==='function'?modulePeek(storePath+'/ledger/'+id):null;storeRender(s);try{const d=await api(storePath+'/ledger/'+id);if(storeStill(s.ctx)&&s===storeState&&s.form==='ledger'&&s.relationId===Number(id)){s.ledger=d;storeRender(s)}}catch(ex){if(storeStill(s.ctx))toast(ex.message)}}
});
function storeAdjust(id,sign){const s=storeState;if(!s||!storeStill(s.ctx)||!s.ctx.owner)return;s.relationId=Number(id);s.sign=sign;s.form='coin';s.coinFingerprint=null;s.coinNonce=null;storeRender(s)}
