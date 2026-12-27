// Private keepsake contract module, isolated from actual relationship agreements.
const contractLabels={draft:'契约草稿',invited:'待签署',returned:'待修改',review:'待确认',signed:'已签署',revoked:'已解除'};
const contractDate=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10);
const contractDays=d=>Math.max(1,Math.round((Date.parse(contractDate())-Date.parse(d))/86400000)+1);
const contractTemplate='我自愿认你为主人，成为你的小狗。\n我愿忠诚于你，珍惜你的信任，守好我们的约定。\n我愿服从你的指引，认真完成你交给我的任务。';
let contractCtx=null,contractRecordCleanup=null;
function contractValid(c){return c&&c.stamp===serial&&c.t===token&&(c.chat?screen==='contract-chat'&&param===c.chat:screen==='role-tool'&&param==='contract|'+c.identity)}
function contractBackList(ctx){return ctx.owner&&!ctx.chat?'<div class="contract-back">'+button('返回列表','contract-list','','secondary')+'</div>':''}
function contractCleanup(){if(contractRecordCleanup){contractRecordCleanup();contractRecordCleanup=null}contractStopWatch()}
function contractShell(ctx,content,right=''){if(!contractValid(ctx))return;contractCleanup();shell(sub('认主契约',right)+'<div class="pagepad role-tool-page contract-page">'+content+'</div>');}
function contractPeer(r,owner){return owner?{uid:r.dog,nickname:r.dog_name,avatar:r.dog_avatar}:{uid:r.owner,nickname:r.owner_name,avatar:r.owner_avatar}}
const contractSummaryPath=identity=>'/tools/contract?identity='+encodeURIComponent(identity);
function contractPeek(identity){return identity&&typeof modulePeek==='function'?modulePeek(contractSummaryPath(identity)):null}
// Signed-certificate documents are separate from the general read cache. The on-device
// copy is scoped to the current logged-in account/session and never includes recordings.
// A stored document is not itself permission: only a recent server-authorized detail
// or a fresh matching contract summary in this running session permits its display.
const contractCacheKey='puppy_signed_certificate_v1',contractLeaseMs=20000,contractCacheAge=86400000;
let contractCacheScope='',contractCacheEpoch=0,contractCacheRows=new Map,contractLeases=new Map,contractPending=new Map,contractRelationEpoch=new Map,contractAvatarImages=new Map,contractAvatarPending=new Map;
function contractScope(){return token&&me?.uid?String(me.uid)+':'+token.slice(-24):''}
function contractCacheSelect(){
 const scope=contractScope();if(scope===contractCacheScope)return;
 contractCacheScope=scope;contractCacheEpoch++;contractCacheRows.clear();contractLeases.clear();contractPending.clear();contractRelationEpoch.clear();contractAvatarImages.clear();contractAvatarPending.clear();
 try{const saved=JSON.parse(localStorage.getItem(contractCacheKey)||'null');
 if(saved?.scope===scope&&scope){for(const [id,row] of saved.rows||[])if(row?.data?.current?.state==='signed'&&contractParties(row.data.relation)&&typeof row.data.current.words==='string'&&typeof row.data.current.day==='string'&&String(row.data.relation.id)===String(id)&&Date.now()-row.at<contractCacheAge)contractCacheRows.set(String(id),row)}
 else localStorage.removeItem(contractCacheKey);
 }catch{}
}
function contractCacheSave(){
 if(!contractCacheScope)return;
 try{let raw=JSON.stringify({scope:contractCacheScope,rows:[...contractCacheRows]});
 while(contractCacheRows.size>8||raw.length>550000){const first=contractCacheRows.keys().next().value;contractCacheRows.delete(first);contractLeases.delete(first);raw=JSON.stringify({scope:contractCacheScope,rows:[...contractCacheRows]})}
 localStorage.setItem(contractCacheKey,raw)}catch{}
}
function contractCacheClear(){
 contractCacheScope='';contractCacheEpoch++;contractCacheRows.clear();contractLeases.clear();contractPending.clear();contractRelationEpoch.clear();contractAvatarImages.clear();contractAvatarPending.clear();
 try{localStorage.removeItem(contractCacheKey)}catch{}
}
function contractForget(id){id=String(id);contractRelationEpoch.set(id,(contractRelationEpoch.get(id)||0)+1);contractPending.delete(id);contractCacheRows.delete(id);contractLeases.delete(id);contractCacheSave()}
function contractInvalidatePath(path){
 if(!path||path.startsWith('/tools/contract/')||/^\/(relationships|logout|me)(?:[/?]|$)/.test(path)||/\/(block|friend)(?:\?|$)/.test(path))contractCacheClear();
}
function contractParties(r){return !!r&&Number(r.active)===1&&(Number(r.owner)===Number(me?.uid)||Number(r.dog)===Number(me?.uid))}
function contractSnapshot(data){
 const r=data?.relation,c=data?.current;if(!contractParties(r)||c?.state!=='signed'||!c.id)return null;
 const pick=(o,fields)=>Object.fromEntries(fields.map(k=>[k,o[k]??null]));
 return {
  relation:pick(r,['id','owner','dog','owner_name','dog_name','owner_avatar','dog_avatar','active','version']),
  current:{...pick(c,['id','relation_id','day','words','signature','ink','revision','state','signed_at','updated']),has_voice:!!(c.voice||c.has_voice)},
  history:(data.history||[]).map(h=>pick(h,['id','day','state','created','updated','signed_at']))
 };
}
function contractStore(data){
 contractCacheSelect();const snapshot=contractSnapshot(data),id=String(data?.relation?.id);
 if(!snapshot){contractForget(id);return null}
 contractCacheRows.delete(id);contractCacheRows.set(id,{at:Date.now(),data:snapshot});if(typeof document==='undefined'||!document.hidden)contractLeases.set(id,Date.now()+contractLeaseMs);contractCacheSave();
 void contractWarmAvatars(snapshot.relation);
 return snapshot;
}
function contractMetaMatches(data,item){const a=data?.relation,b=item?.relation,c=data?.current,d=item?.current;
 return contractParties(b)&&c?.state==='signed'&&d?.state==='signed'&&Number(a.id)===Number(b.id)&&Number(a.owner)===Number(b.owner)&&Number(a.dog)===Number(b.dog)&&Number(c.id)===Number(d.id)&&Number(c.revision)===Number(d.revision)&&(a.version==null||b.version==null||Number(a.version)===Number(b.version));
}
function contractObserveRelations(data){
 contractCacheSelect();if(!Array.isArray(data?.relations))return;
 for(const id of contractPending.keys()){const r=data.relations.find(x=>String(x.id)===id);if(!contractParties(r))contractForget(id)}
 for(const [id,row] of contractCacheRows){const r=data.relations.find(x=>String(x.id)===id);
 if(!contractParties(r)||Number(r.owner)!==Number(row.data.relation.owner)||Number(r.dog)!==Number(row.data.relation.dog)||(r.version!=null&&row.data.relation.version!=null&&Number(r.version)!==Number(row.data.relation.version)))contractForget(id)}
}
function contractReadLocal(ctx,id){
 contractCacheSelect();id=String(id);
 const row=contractCacheRows.get(id);
 if(!row||Date.now()>=(contractLeases.get(id)||0)||Date.now()-row.at>=contractCacheAge)return null;
 const r=row.data.relation;if(!contractParties(r)||String(r.id)!==id)return null;
 if(ctx.chat){if(Number(ctx.chat.split(':')[1])!==Number(row.data.current.id))return null}
 else if((ctx.owner?Number(r.owner):Number(r.dog))!==Number(me.uid)||!ctx.owner&&ctx.identity!=='dog:'+id||Array.isArray(ctx.members)&&!ctx.members.some(x=>String(x.id)===id&&x.active!==0))return null;
 return JSON.parse(JSON.stringify(row.data));
}
function contractFetchDetail(id){
 contractCacheSelect();id=String(id);const t=token,epoch=contractCacheEpoch,key=''+id,relationEpoch=contractRelationEpoch.get(id)||0;
 if(contractPending.has(key))return contractPending.get(key);
 let promise=api('/tools/contract/'+id).then(data=>{
  if(token!==t||contractCacheEpoch!==epoch||(contractRelationEpoch.get(id)||0)!==relationEpoch)throw Error('契约已更新，请重新查看');
  if(String(data?.relation?.id)!==id||!contractParties(data.relation)){contractForget(id);throw Object.assign(Error('关系已结束或暂不可见'),{status:404})}
  contractStore(data);return data
 },ex=>{if(token===t&&epoch===contractCacheEpoch&&(contractRelationEpoch.get(id)||0)===relationEpoch){contractLeases.delete(id);if([401,403,404,410].includes(ex.status))contractForget(id)}throw ex}).finally(()=>{if(contractPending.get(key)===promise)contractPending.delete(key)});
 contractPending.set(key,promise);return promise;
}
function contractObserveSummary(identity,data){
 contractCacheSelect();if(!Array.isArray(data?.items))return;
 const t=token,epoch=contractCacheEpoch;
 const items=data.items.filter(x=>contractParties(x.relation)&&(identity==='owner'?Number(x.relation.owner)===Number(me.uid):String(x.relation.id)===identity.slice(4)&&Number(x.relation.dog)===Number(me.uid)));
 for(const id of contractPending.keys()){
  const item=items.find(x=>String(x.relation.id)===id);
  if(item&&item.current?.state!=='signed'||identity==='dog:'+id&&!item)contractForget(id)
 }
 for(const [id,row] of contractCacheRows){
  const inScope=identity==='owner'?Number(row.data.relation.owner)===Number(me.uid):identity==='dog:'+id;
  if(!inScope)continue;const current=items.find(x=>String(x.relation.id)===id);
  if(!contractMetaMatches(row.data,current))contractForget(id);
 }
 // Prefer the selected dog's certificate; owner lists are bounded to avoid prefetching
 // unbounded documents. Revalidate cached versions against the fresh metadata.
 let queue=[];
 for(const item of items.filter(x=>x.current?.state==='signed')){
  const id=String(item.relation.id),row=contractCacheRows.get(id);
  if(row&&contractMetaMatches(row.data,item)&&Date.now()-row.at<contractCacheAge){
   // Profile names/avatars may change independently from the contract revision.
   for(const k of ['owner_name','dog_name','owner_avatar','dog_avatar'])row.data.relation[k]=item.relation[k]??null;
   contractLeases.set(id,Date.now()+contractLeaseMs);contractCacheSave();void contractWarmAvatars(row.data.relation);
  }else if(queue.length<4){queue.push(id)}
 }
 // One worker keeps home loading responsive; detail navigation can reuse in-flight requests.
 void (async()=>{for(const id of queue){if(token!==t||contractCacheEpoch!==epoch||typeof document!=='undefined'&&document.hidden)break;try{await contractFetchDetail(id)}catch{}}})();
}
function contractObserveSummaryError(identity,ex){
 if(![401,403,404,410].includes(ex.status))return;
 if(identity==='owner'){contractCacheClear();return}contractCacheSelect();if(identity.startsWith('dog:'))contractForget(identity.slice(4))
}
function contractCachedAvatar(id){return id?contractAvatarImages.get(id)||null:null}
async function contractLoadAvatar(id){
 if(!id)return null;
 const hit=contractCachedAvatar(id);if(hit)return hit;
 if(contractAvatarPending.has(id))return contractAvatarPending.get(id);
 const epoch=contractCacheEpoch,t=token;
 const pending=Promise.resolve().then(()=>contractCertificateAvatar(id)).then(img=>{
  if(epoch!==contractCacheEpoch||t!==token)return null;
  if(img){
   // Certificate avatars occupy a 218 px circle; bound decoded-memory use on mobile
   // while preserving the same centered crop and final certificate size.
   if(typeof document!=='undefined'&&typeof document.createElement==='function'&&Math.min(img.width,img.height)>320){
    try{const cv=document.createElement('canvas'),side=Math.min(img.width,img.height);cv.width=cv.height=320;cv.getContext('2d').drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,0,0,320,320);img=cv}catch{}
   }
   contractAvatarImages.set(id,img);while(contractAvatarImages.size>16)contractAvatarImages.delete(contractAvatarImages.keys().next().value)}return img
 }).catch(()=>null).finally(()=>{if(contractAvatarPending.get(id)===pending)contractAvatarPending.delete(id)});
 contractAvatarPending.set(id,pending);return pending
}
async function contractWarmAvatars(r){return Promise.all([r.owner_avatar,r.dog_avatar].map(contractLoadAvatar))}
function contractLocalItems(ctx){
 const cached=contractPeek(ctx.identity);
 // Use the current role's local relationship roster first; prior summaries never add ended peers.
 if(Array.isArray(ctx.members))return ctx.members.filter(r=>r.active!==0).map(r=>{
  const item=cached?.items?.find(x=>Number(x.relation.id)===Number(r.id));
  return {relation:r,current:item?.current||null,known:Boolean(item)};
 });
 return (cached?.items||[]).map(x=>({...x,known:true}));
}
function contractSummaryRow(item,ctx){
 const r=item.relation,c=item.current,p=contractPeer(r,ctx.owner),known=item.known!==false;
 const status=known?(c?contractLabels[c.state]:'尚未签署契约'):'查看契约';
 return '<button type="button" class="contract-person"'+act('contract-open',r.id)+'>'+av(p)+'<span class="summary"><strong>'+e(p.nickname)+'</strong><small>'+e(status)+(known&&c?.state==='signed'?' · 认主第 '+contractDays(c.day)+' 天':'')+'</small></span><span class="contract-chip '+(known&&c?.state==='signed'?'signed':'')+'">'+(known&&c?.state==='signed'?'已签署':'查看')+'</span>'+icon('chevron')+'</button>'
}
let contractViewEpoch=0;
function contractListMarkup(ctx,items,known=false){
 return '<h3>契约列表</h3>'+(items.length?items.map(x=>contractSummaryRow(x,ctx)).join(''):known?relationEmpty('暂无成员'):'<div class="contract-list-empty"><div class="contract-skeleton-line"></div><div class="contract-skeleton-line short"></div></div>');
}
roleModules.contract=async(ctx)=>{
 contractCtx=ctx;
 if(!ctx.owner){const id=ctx.identity.match(/^dog:(\d+)$/)?.[1];if(id)return contractOpen(ctx,id);return contractShell(ctx,relationEmpty('暂无认主契约'))}
 const epoch=++contractViewEpoch,local=contractLocalItems(ctx),cached=contractPeek(ctx.identity);
 contractShell(ctx,'<div class="contract-intro"><span class="contract-mark">'+toolIcon('contract')+'</span><h2>认主契约</h2></div><div id="contract-list">'+contractListMarkup(ctx,local,Boolean(cached||ctx.members))+'</div>');
 hydrate();
 try{const data=await api(contractSummaryPath(ctx.identity));if(!contractValid(ctx)||epoch!==contractViewEpoch)return;const el=$('#contract-list');if(!el)return;el.innerHTML=contractListMarkup(ctx,data.items,true);hydrate()}catch(ex){
  if(!contractValid(ctx)||epoch!==contractViewEpoch||!$('#contract-list'))return;
  // Discard stale rows on authorization errors. Local peers may be kept for a network retry.
  if([401,403,404,410].includes(ex.status))$('#contract-list').innerHTML='';
  $('#contract-list').insertAdjacentHTML('beforeend','<p class="muted">'+e(ex.message)+'</p>'+button('重试','contract-list','','secondary'))
 }
};
roleWidgets.contract=async(ctx,localOnly=false)=>{
 const data=localOnly?contractPeek(ctx.identity):await api(contractSummaryPath(ctx.identity));
 if(!data)return '<div class="contract-widget"><b>— 份已签署</b><small>待处理邀请 —</small></div>';
 const signed=data.items.filter(x=>x.current?.state==='signed'),pending=data.items.filter(x=>['invited','review','returned'].includes(x.current?.state));
 if(!ctx.owner&&signed.length)return '<div class="contract-widget"><b>第 '+contractDays(signed[0].current.day)+' 天</b><small>认主日期 '+e(signed[0].current.day)+'</small></div>';
 return '<div class="contract-widget"><b>'+signed.length+' 份已签署</b><small>'+(pending.length?pending.length+' 份待处理':'暂无待处理邀请')+'</small></div>'
};
roleModuleActions['contract-open']=async id=>contractOpen(contractCtx,id);
roleModuleActions['contract-list']=async()=>roleModules.contract(contractCtx);
roleModuleActions['contract-manage']=async id=>{
 const t=token,stamp=serial;
 try{const d=await api('/tools/contract/'+id);if(token!==t||serial!==stamp)return;const c=d.current;if(!c)return toast('暂无认主契约');
 const label=c.state==='draft'?'删除草稿':'解除契约';
 const choice=await chooseAction('认主契约管理',[{label,icon:'x',value:'revoke'}]);
 if(choice!=='revoke'||token!==t||serial!==stamp)return;
 if(!await askConfirm(label+'？',contractConfirmText(c.state),label,true)||token!==t||serial!==stamp)return;
 await api('/tools/contract/'+id,'POST',{action:'revoke',id:c.id,revision:c.revision});if(token===t&&serial===stamp){toast(c.state==='draft'?'草稿已删除':'契约已解除');render()}
 }catch(ex){if(token===t&&serial===stamp)toast(ex.message)}
};
function contractDetailPlaceholder(ctx,id){
 const item=contractLocalItems(ctx).find(x=>Number(x.relation.id)===Number(id));
 const c=item?.current,peer=item?contractPeer(item.relation,ctx.owner):null;
 // No recently authorized matching signed document exists. Only show summary/layout.
 return contractBackList(ctx)+(peer
  ?'<div class="contract-intro">'+av(peer,'lg')+'<h2>'+e(peer.nickname)+'</h2><p>'+e(c?contractLabels[c.state]:'认主契约')+'</p></div>'
  :'<div class="contract-intro"><span class="contract-mark">'+toolIcon('contract')+'</span><h2>认主契约</h2></div>')
  +'<div class="contract-box contract-loading-detail" aria-busy="true"><div class="contract-loading-head"><h3>'+(c?.state==='signed'?'契约证书':'契约详情')+'</h3><small class="muted">正在同步</small></div>'
  +(c?.state==='signed'?'<div class="contract-certificate-placeholder" aria-hidden="true"><div class="contract-skeleton-line short"></div><div class="contract-preview-avatars"><i></i><i></i></div><div class="contract-skeleton-line"></div><div class="contract-skeleton-line short"></div></div>'
  :'<div class="contract-skeleton-line short"></div><div class="contract-skeleton-line"></div><div class="contract-skeleton-line"></div>')+'</div>';
}
let contractWatch=null;
function contractStopWatch(){if(contractWatch){if(typeof clearTimeout==='function'){clearTimeout(contractWatch.timer);clearTimeout(contractWatch.expiry)}contractWatch=null}}
function contractSetChatContext(ctx,data){
 if(!ctx.chat)return true;
 if(Number(data.current?.id)!==Number(ctx.chat.split(':')[1]))return false;
 ctx.owner=Number(data.relation.owner)===Number(me.uid);ctx.identity=ctx.owner?'owner':'dog:'+data.relation.id;return true
}
function contractUnavailable(ctx,id,ex){
 contractShell(ctx,contractBackList(ctx)+'<p class="muted">'+e(ex.message)+'</p>'+button('重试','contract-open',id,'secondary'))
}
function contractApplyFresh(ctx,id,data,controller){
 if(!contractSetChatContext(ctx,data)||!ctx.chat&&((ctx.owner?Number(data.relation.owner):Number(data.relation.dog))!==Number(me.uid)||!ctx.owner&&ctx.identity!=='dog:'+String(id))){contractShell(ctx,relationEmpty('这份契约暂不可查看'));return}
 if(controller&&controller.authorize(data))return controller;
 return contractRender(ctx,data)
}
async function contractOpen(ctx,id){
 if(!contractValid(ctx))return;
 const epoch=++contractViewEpoch,local=contractReadLocal(ctx,id);
 let controller=null;
 if(local&&contractSetChatContext(ctx,local))controller=contractRender(ctx,local,false,true);
 else {contractShell(ctx,contractDetailPlaceholder(ctx,id));hydrate()}
 try{const data=await contractFetchDetail(id);if(!contractValid(ctx)||epoch!==contractViewEpoch)return;
  if(typeof document!=='undefined'&&document.hidden){contractShell(ctx,contractDetailPlaceholder(ctx,id));contractWatch={ctx,id,hidden:true};return}
  contractApplyFresh(ctx,id,data,controller)
 }catch(ex){if(contractValid(ctx)&&epoch===contractViewEpoch)contractUnavailable(ctx,id,ex)}
}
function contractScheduleWatch(ctx,id,controller){
 contractStopWatch();if(typeof setTimeout!=='function')return;
 const watcher={ctx,id,controller,timer:null,expiry:null,running:false};contractWatch=watcher;
 watcher.tick=async()=>{
  if(contractWatch!==watcher||watcher.running||!contractValid(ctx))return;
  if(typeof document!=='undefined'&&document.hidden)return;
  watcher.running=true;controller.checking();
  try{const data=await contractFetchDetail(id);if(contractWatch!==watcher||!contractValid(ctx))return;contractApplyFresh(ctx,id,data,controller)}
  catch(ex){if(contractWatch===watcher&&contractValid(ctx))contractUnavailable(ctx,id,ex)}
  finally{watcher.running=false}
 };
 const lease=contractLeases.get(String(id))||Date.now()+contractLeaseMs;
 watcher.timer=setTimeout(watcher.tick,Math.max(1000,lease-Date.now()-5000));
 watcher.expiry=setTimeout(()=>{if(contractWatch===watcher&&contractValid(ctx)){contractLeases.delete(String(id));void contractOpen(ctx,id)}},Math.max(100,lease-Date.now()));
}
function contractVisibilityChanged(){
 contractCacheSelect();
 if(typeof document==='undefined')return;
 if(document.hidden){contractLeases.clear();if(contractWatch){
  const watcher=contractWatch;if(contractValid(watcher.ctx)){contractShell(watcher.ctx,contractDetailPlaceholder(watcher.ctx,watcher.id));contractWatch={ctx:watcher.ctx,id:watcher.id,hidden:true}}
 }}else if(contractWatch?.hidden){
  const {ctx,id}=contractWatch;contractStopWatch();if(contractValid(ctx))void contractOpen(ctx,id)
 }
}
function contractBubble(m){
 const labels={invited:['认主契约邀请','查看誓词，签署契约'],amended:['认主契约已更新','查看修改后的誓词'],returned:['认主契约','等待修改'],review:['认主契约已签署','等待主人确认'],signed:['认主契约证书','认主纪念 · 查看证书'],recalled:['认主契约邀请','邀请已撤回'],withdrawn:['认主契约','重新签署'],retry:['认主契约邀请','请重新签署']};
 const label=labels[m.contract_event]||['认主契约','查看契约'];
 const visible=['invited','returned','review','signed'].includes(m.contract_status),pending=m.contract_status==='invited'||m.contract_status==='review';
 const status=!visible?'暂不可查看':m.contract_revision<m.contract_latest?'已更新':contractLabels[m.contract_status]||'查看';
 return '<button type="button" class="relation-message contract-message"'+(visible?act('contract-chat-open',m.contract_relation_id+':'+m.contract_id):' disabled')+'><span class="relation-message-icon">'+toolIcon('contract')+'</span><span class="relation-message-main"><strong>'+e(label[0])+'</strong><small>'+e(label[1])+'</small><span class="relationship-badge '+(pending?'accent':'')+'">'+e(status)+'</span></span>'+(visible?icon('chevron'):'')+'</button>'
}
roleModuleActions['contract-chat-open']=id=>go('contract-chat',id);
async function contractChatView(spec){
 const match=String(spec).match(/^(\d+):(\d+)$/);const ctx={chat:spec,identity:'',owner:false,stamp:serial,t:token};contractCtx=ctx;
 if(!match)return contractShell(ctx,relationEmpty('这份契约暂不可查看'));
 await contractOpen(ctx,match[1]);
}
function contractConfirmText(state){
 if(state==='signed')return '解除后，双方将无法查看契约、签名及录音。';
 return '契约结束，原有关系保留。'
}
function contractRender(ctx,data,amending=false,cached=false){
 if(!contractValid(ctx))return;
 const r=data.relation,c=data.current,state=c?.state||'empty',owner=ctx.owner,p=contractPeer(r,owner),edit=owner&&(['empty','draft','returned'].includes(state)||state==='signed'&&amending);
 const compose=edit?'<div class="contract-box"><h3>'+(state==='returned'||amending?'修改誓词':'起草认主契约')+'</h3><div class="contract-form"><label>认主日期<input type="date" id="contract-day" min="1900-01-01" max="'+contractDate()+'" value="'+e(c?.day||contractDate())+'"></label><div class="contract-field-head"><b>认主誓词</b><button type="button" class="dash-textlink" id="contract-template">使用模板</button></div><textarea id="contract-words" rows="7" maxlength="500" placeholder="写下希望小狗朗读的誓词…">'+e(c?.words||'')+'</textarea><small class="muted">最多 500 字</small><div class="contract-buttons">'+(amending?'<button class="secondary" type="button" id="contract-amend-cancel">取消修改</button>':'<button class="secondary" type="button" id="contract-draft">保存草稿</button>')+'<button class="primary" type="button" id="contract-invite">推送给小狗</button></div></div></div>':'';
 const terms=!edit&&c&&state!=='signed'?'<div class="contract-box contract-terms"><small>认主日期 · '+e(c.day)+'</small><h3>认主誓词</h3><p>'+e(c.words)+'</p></div>':'';
 const agreement=!owner&&state==='invited'?'<div class="contract-box"><h3>签署认主契约</h3><label class="contract-signlabel">签署名字<input type="text" id="contract-name" maxlength="50" placeholder="输入你的名字（也可手写）"></label><div class="contract-field-head"><b>手写签名</b><button class="dash-textlink" type="button" id="contract-clear">清除</button></div><canvas id="contract-pad" width="600" height="180" aria-label="手写签名区"></canvas><small class="muted">名字、手写签名任选其一</small><div class="contract-field-head"><b>宣誓录音（选填）</b></div><div class="contract-buttons"><button class="secondary" type="button" id="contract-record">开始录音</button><button class="secondary" type="button" id="contract-voice-clear" hidden>删除录音</button></div><audio id="contract-record-preview" controls hidden></audio><small id="contract-record-hint" class="muted">最长 20 秒 · 提交后对方可收听</small><label class="contract-check"><input type="checkbox" id="contract-consent">我已阅读认主誓词，自愿签署。</label><button class="primary contract-full" type="button" id="contract-submit">提交给主人</button><button class="secondary contract-full" type="button" id="contract-return">商量一下</button><button class="contract-later" type="button" id="contract-later">稍后考虑</button></div>':'';
 const proof=c&&['review','signed'].includes(state)&&!amending?((state==='review'&&(c.signature||c.ink)||c.voice||cached&&c.has_voice)?'<div class="contract-box">'+(state!=='signed'?'<h3>签署记录</h3>'+(c.signature?'<p class="contract-signature">'+e(c.signature)+'</p>':'')+(c.ink?'<canvas class="contract-proof" width="600" height="180" aria-label="手写签名"></canvas>':''):'')+(c.voice||cached&&c.has_voice?'<div class="contract-field-head"><b>宣誓录音</b></div><audio id="contract-proof-audio" controls></audio>':'')+'</div>':''):'';
 const signed=state==='signed'&&!amending?'<div class="contract-box contract-certificate"><div class="contract-theme"><button class="chosen" type="button" id="contract-theme-blue" aria-pressed="true"><i class="contract-swatch blue"></i>星夜蓝金</button><button type="button" id="contract-theme-rose" aria-pressed="false"><i class="contract-swatch rose"></i>玫瑰金</button></div><canvas id="contract-certificate" width="1440" height="1894" aria-label="认主契约证书"></canvas><button class="primary contract-full" type="button" id="contract-save">保存高清证书</button><small class="muted">图片包含双方资料和签名，请妥善保管。</small>'+(owner?'<button class="secondary contract-full" type="button" id="contract-amend">修改</button>':'')+'</div>':'';
 const otherActions='<div class="contract-buttons contract-end-actions">'+(owner&&state==='invited'?'<button type="button" class="secondary" id="contract-recall">撤回邀请</button>':'')+(!owner&&state==='review'?'<button type="button" class="secondary" id="contract-withdraw">撤回重签</button>':'')+(owner&&state==='review'?'<button class="primary" type="button" id="contract-approve">确认认主</button><button class="secondary" type="button" id="contract-retry">请重新签署</button>':'')+'</div>';
 const history=data.history?.length?'<div class="contract-box"><h3>历史契约</h3>'+data.history.map(x=>'<div class="contract-history"><span>认主日期 '+e(x.day)+'</span><small>已解除 · '+e(new Date(x.updated).toLocaleDateString('zh-CN'))+'</small></div>').join('')+'</div>':'';
 contractShell(ctx,contractBackList(ctx)+(state==='signed'&&!amending?'<div class="contract-heading"><p>'+e(r.owner_name)+' 和 '+e(r.dog_name)+' · 认主第 '+contractDays(c.day)+' 天</p></div>':'<div class="contract-intro">'+av(p,'lg')+'<h2>'+e(p.nickname)+'</h2><p>'+e(contractLabels[state]||'尚未签署')+'</p></div>')+compose+terms+agreement+signed+proof+otherActions+(!owner&&state==='empty'?'<div class="contract-box"><p class="muted">主人还没有发来契约。</p></div>':'')+history);
 hydrate();
 const details=$('.contract-page');let busy=false,ink=[],voice='',blue=true;
 async function submit(action,extra={},message='已保存'){
  if(busy||!contractValid(ctx))return;
  busy=true;details.querySelectorAll('button,input,textarea').forEach(el=>el.disabled=true);
  try{const data=await api('/tools/contract/'+r.id,'POST',{action,id:c?.id||null,revision:c?.revision||0,...extra});if(contractValid(ctx)){contractStore(data);toast(message);contractRender(ctx,data)}}catch(ex){if(contractValid(ctx)){toast(ex.message);details.querySelectorAll('button,input,textarea').forEach(el=>el.disabled=false)}}finally{busy=false}
 }
 const bind=(id,fn)=>{let el=$('#contract-'+id);if(el)el.onclick=fn};
 const words=()=>({day:$('#contract-day').value,words:$('#contract-words').value});
 bind('template',()=>{if(!$('#contract-words').value.trim())$('#contract-words').value=contractTemplate;else toast('当前誓词已填写')});
 bind('draft',()=>submit('draft',words(),'草稿已保存'));
 bind('invite',async()=>{if(await askConfirm(amending?'修改认主契约？':'缔结主仆契约？',amending?'将修改后的誓词推送给你的小狗，等候重新签署吧。':'是否要和你的小狗缔结主仆契约？','推送给小狗'))return submit(amending?'amend':'invite',{...words(),consent:true},'认主邀请已发送')});
 bind('amend',()=>contractRender(ctx,data,true));
 bind('amend-cancel',()=>contractRender(ctx,data));
 bind('return',()=>submit('return',{},'已发送修改请求'));
 bind('later',()=>back());
 bind('recall',()=>submit('recall',{},'已撤回邀请'));
 bind('withdraw',()=>submit('withdraw',{},'已撤回，可重新签署'));
 bind('retry',()=>submit('retry',{},'已发出重新签署邀请'));
 bind('approve',async()=>{if(await askConfirm('确认认主？','准备好与你的小狗一起珍藏这份认主契约了吗？','确认认主'))return submit('approve',{consent:true},'认主证书已生成')});
 if($('#contract-pad')){
  const pad=$('#contract-pad'),pctx=pad.getContext('2d');let point=null,last=null;
  const coords=ev=>{const rect=pad.getBoundingClientRect();return [Math.max(0,Math.min(1000,Math.round((ev.clientX-rect.left)/rect.width*1000))),Math.max(0,Math.min(1000,Math.round((ev.clientY-rect.top)/rect.height*1000)))]};
  const paint=()=>contractDrawInk(pctx,ink,0,0,pad.width,pad.height,'#915325');
  pad.addEventListener('pointerdown',ev=>{if(busy||ink.length>=80)return;ev.preventDefault();pad.setPointerCapture(ev.pointerId);point=ev.pointerId;last=coords(ev);ink.push([last]);paint()});
  pad.addEventListener('pointermove',ev=>{if(point!==ev.pointerId)return;const v=coords(ev);if(Math.abs(v[0]-last[0])+Math.abs(v[1]-last[1])<8||ink.flat().length>=3950||ink.at(-1).length>=990)return;ink.at(-1).push(v);last=v;paint()});
  const stop=ev=>{if(ev.pointerId===point)point=null};pad.addEventListener('pointerup',stop);pad.addEventListener('pointercancel',stop);
  bind('clear',()=>{ink=[];paint()});
  contractRecorder(ctx,(v)=>{voice=v});
  bind('submit',()=>{if($('#contract-record').textContent==='停止录音')return toast('请先停止录音');if(!$('#contract-consent').checked)return toast('请确认自愿签署');const signature=$('#contract-name').value.trim();if(!signature&&!ink.length)return toast('请输入名字或手写签名');submit('submit',{consent:true,signature,ink,voice},'已提交，等待主人确认')})
 }
 if(c?.ink&&$('.contract-proof')){try{const cv=$('.contract-proof');contractDrawInk(cv.getContext('2d'),JSON.parse(c.ink),0,0,cv.width,cv.height,'#915325')}catch{}}
 if(c?.voice&&$('#contract-proof-audio'))$('#contract-proof-audio').src=c.voice;
 if(state==='signed'&&!amending){
  const images=[r.owner_avatar,r.dog_avatar].map(contractCachedAvatar),cv=$('#contract-certificate'),save=$('#contract-save'),amend=$('#contract-amend');
  let verified=!cached,imagesReady=[r.owner_avatar,r.dog_avatar].every((id,i)=>!id||images[i]);
  const draw=()=>contractDrawCertificate(cv,r,c,blue,images);
  const updateButtons=()=>{save.disabled=!verified||!imagesReady;if(amend)amend.disabled=!verified};
  draw();updateButtons();
  if(!imagesReady)void contractWarmAvatars(r).then(loaded=>{if(contractValid(ctx)&&cv.isConnected){images.splice(0,2,...loaded);draw();imagesReady=true;updateButtons()}});
  bind('theme-blue',()=>{blue=true;$('#contract-theme-blue').classList.add('chosen');$('#contract-theme-rose').classList.remove('chosen');$('#contract-theme-blue').setAttribute('aria-pressed','true');$('#contract-theme-rose').setAttribute('aria-pressed','false');draw()});
  bind('theme-rose',()=>{blue=false;$('#contract-theme-rose').classList.add('chosen');$('#contract-theme-blue').classList.remove('chosen');$('#contract-theme-rose').setAttribute('aria-pressed','true');$('#contract-theme-blue').setAttribute('aria-pressed','false');draw()});
  bind('save',()=>{if(verified&&imagesReady&&contractValid(ctx)&&(contractLeases.get(String(r.id))||0)>Date.now())contractSaveCertificate(cv,r)});
  const fingerprint=JSON.stringify(contractSnapshot(data));
  const controller={
   checking(){verified=false;updateButtons()},
   authorize(fresh){
    if(!contractValid(ctx)||!cv.isConnected||fingerprint!==JSON.stringify(contractSnapshot(fresh)))return false;
    // Preserve selected theme, painted canvas and scroll position for unchanged records.
    verified=true;c.voice=fresh.current.voice||'';updateButtons();const audio=$('#contract-proof-audio');if(audio&&fresh.current.voice&&audio.src!==fresh.current.voice)audio.src=fresh.current.voice;
    contractScheduleWatch(ctx,r.id,controller);return true
   }
  };
  contractScheduleWatch(ctx,r.id,controller);
  return controller
 }
}
function contractDrawInk(ctx,ink,x,y,w,h,color,clear=true){
 if(clear)ctx.clearRect(x,y,w,h);ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=Math.max(2,w*.005);ctx.lineCap='round';ctx.lineJoin='round';
 for(const s of ink||[]){if(!s.length)continue;ctx.beginPath();ctx.moveTo(x+s[0][0]*w/1000,y+s[0][1]*h/1000);for(const p of s.slice(1))ctx.lineTo(x+p[0]*w/1000,y+p[1]*h/1000);if(s.length===1){ctx.arc(x+s[0][0]*w/1000,y+s[0][1]*h/1000,ctx.lineWidth/2,0,Math.PI*2);ctx.fill()}else ctx.stroke()}
}
function contractRecorder(ctx,change){
 const btn=$('#contract-record'),preview=$('#contract-record-preview'),clear=$('#contract-voice-clear'),hint=$('#contract-record-hint');let stream=null,rec=null,timer=null,watch=null,closed=false,data='';
 function finish(){if(rec?.state==='recording')rec.stop();if(stream)stream.getTracks().forEach(x=>x.stop());stream=null;clearTimeout(timer);clearInterval(watch)}
 contractRecordCleanup=()=>{closed=true;finish();if(preview)preview.src=''};
 if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){btn.disabled=true;hint.textContent='手机暂不支持录音，可直接签名。';return}
 btn.onclick=async()=>{
  if(rec?.state==='recording'){finish();return}
  try{
   btn.disabled=true;stream=await navigator.mediaDevices.getUserMedia({audio:true});
   if(closed||!contractValid(ctx)||!btn.isConnected||document.hidden){finish();if(btn.isConnected)btn.disabled=false;return}
   const kind=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t));if(!kind)throw Error('录音格式暂不支持');
   rec=new MediaRecorder(stream,{mimeType:kind,audioBitsPerSecond:32000});const chunks=[];
   rec.ondataavailable=ev=>{if(ev.data.size)chunks.push(ev.data)};
   rec.onstop=()=>{if(closed||!contractValid(ctx)||!btn.isConnected)return;btn.textContent='重新录音';btn.disabled=false;const base=kind.split(';')[0],blob=new Blob(chunks,{type:base});if(!blob.size||blob.size>300000){hint.textContent='录音过长，请重新录制';return}const reader=new FileReader;reader.onload=()=>{if(closed||!contractValid(ctx)||!btn.isConnected)return;data=String(reader.result);preview.src=data;preview.hidden=false;clear.hidden=false;hint.textContent='试听录音，满意后提交签署';change(data)};reader.readAsDataURL(blob)};
   rec.start();btn.textContent='停止录音';btn.disabled=false;hint.textContent='正在录音… 最长 20 秒';timer=setTimeout(finish,20000);watch=setInterval(()=>{if(!contractValid(ctx)||!btn.isConnected||document.hidden){closed=true;finish()}},200)
  }catch(ex){finish();if(!closed&&btn.isConnected){btn.disabled=false;hint.textContent='录音失败，可直接签名。'}}
 };
 clear.onclick=()=>{data='';preview.src='';preview.hidden=true;clear.hidden=true;change('');hint.textContent='最长 20 秒 · 提交后对方可收听'};
}
async function contractCertificateAvatar(id){
 if(!id)return null;try{const u=await mediaUrl(id);if(!u)return null;const img=new Image();img.src=u;await img.decode();return img}catch{return null}
}
// Wall47 artwork.ts: retained original design, adapted to Social 3.0 profiles and vector-signature storage.
function contractWrap(words,measure){
 const lines=[];
 for(const part of words.replace(/\r\n?/g,'\n').trim().replace(/\n{3,}/g,'\n\n').split('\n')){
  const chars=Array.from(part);
  if(!chars.length)lines.push('');
  while(chars.length){
   let n=1;
   while(n<chars.length&&measure(chars.slice(0,n+1).join(''))<=1090)n++;
   if(n<chars.length){
    let pause=-1;chars.slice(0,n).forEach((ch,i)=>{if(/[。？！；，、,;!? ]/.test(ch))pause=i});
    if(pause>=Math.floor(n*.52))n=pause+1;
    else if(chars.length-n<4)n=Math.ceil(chars.length/2);
    while(n>1&&(/[，。！、？：；”）》,.!?]/.test(chars[n])||/[“（《]/.test(chars[n-1])))n--;
   }
   lines.push(chars.splice(0,n).join('').trim());
  }
 }
 return lines;
}

function contractDrawCertificate(canvas,r,v,blue,images=[null,null]){
 const [owner,puppy]=images,rose=!blue;
 const c=canvas.getContext('2d');
 const serif='"Noto Serif CJK SC","Songti SC",serif';
 const navy=rose?'#6d283a':'#182e4d',gold='#b78948',light='#ffe4a7';
 const body='49px '+serif;
 c.font=body;
 const lines=contractWrap(v.words,s=>c.measureText(s).width);
 const base=1110+Math.max(lines.length,3)*83;
 const H=base+535;
 canvas.width=1440;canvas.height=H;
 function path(d,fill,width=0){
  const p=new Path2D(d);
  if(width){c.strokeStyle=fill;c.lineWidth=width;c.stroke(p)}
  else{c.fillStyle=fill;c.fill(p)}
 }
 function circle(x,y,r,fill,w=0){
  c.beginPath();c.arc(x,y,r,0,2*Math.PI);
  if(w){c.strokeStyle=fill;c.lineWidth=w;c.stroke()}else{c.fillStyle=fill;c.fill()}
 }
 function text(s,x,y,font,color,max=1100){
  c.textAlign='center';c.font=font;c.fillStyle=color;c.fillText(s,x,y,max)
 }
 function star(x,y,r,color){
  c.save();c.translate(x,y);c.scale(r,r);
  path('M0 -1 Q.06 -.08 .75 0 Q.06 .08 0 1 Q-.06 .08 -.75 0 Q-.06 -.08 0 -1',color);c.restore()
 }
 function gradient(y,end,...colors){
  const g=c.createLinearGradient(0,y,0,end);
  colors.forEach((col,i)=>g.addColorStop(i/(colors.length-1),col));return g
 }
 const paper=gradient(0,H,'#fff2db','#fffdf6',rose?'#fff3ed':'#faf3e4');
 c.fillStyle=paper;c.fillRect(0,0,1440,H);
 const sky=gradient(0,620,navy,rose?'#a24b59':'#304e78',rose?'#efaa8d':'#8b9fc4');
 path('M0 0H1440V425 Q720 760 0 425Z',sky);
 let seed=193;
 function rand(){seed=seed*16807%2147483647;return seed/2147483647}
 for(let i=0;i<235;i++){
  const x=rand()*1440,y=rand()*444;
  if(x>340&&x<1100&&y>180)continue;
  circle(x,y,rand()*2.7+.7,'#fff2c898');
 }
 for(const dir of [1,-1]){
  c.save();if(dir<0){c.translate(1440,0);c.scale(-1,1)}
  for(const [x,y,r] of [[122,274,27],[232,150,18],[308,358,24]]){
   path('M'+x+' 54V'+(y-r),light,1.5);star(x,y,r,light);circle(x,y-r-20,4,light)
  }
  path('M0 288 Q160 550 720 587 Q310 599 0 450Z','#fff0d636');
  path('M0 339 Q270 624 720 588 Q260 594 0 462Z','#f0cb8855');
  path('M0 360Q180 514 475 568',light,3);
  path('M0 404Q246 578 720 596',gold,3);c.restore()
 }
 // A cut-out crescent and its orbit.
 c.save();c.translate(720,146);c.rotate(-.35);
 path('M-2 -65 A65 65 0 1 0 65 6 A56 56 0 1 1 -2 -65',gradient(-65,65,'#fff7d1','#e6ae59'));
 star(30,-15,31,light);star(73,-52,12,light);c.restore();
 for(const x of [552,888])star(x,151,14,light);
 text('认 主 契 约',720,363,'bold 123px '+serif,gradient(246,376,'#fffef4','#ffe1a3'));
 text('Y O U R P U P P Y    ·    L I V E',720,441,'32px Georgia,serif',light);
 for(const [x,img,name,role] of [[411,owner,r.owner_name,'主人'],[1029,puppy,r.dog_name,'小狗']]){
  circle(x,610,128,'#fffbef');circle(x,610,120,gold,3);
  c.save();circle(x,610,109,rose?'#f6d4c7':'#d8e2ef');c.clip();
  if(img){
   const s=Math.min(img.width,img.height);
   c.drawImage(img,(img.width-s)/2,(img.height-s)/2,s,s,x-109,501,218,218)
  }else text(Array.from(name)[0]||'♡',x,642,'bold 88px '+serif,navy);
  c.restore();
  text(name,x,806,'bold 57px '+serif,navy,475);
  text(role,x,868,'36px '+serif,'#916633');
 }
 path('M557 673H647 M793 673H883',gold,2);
 path('M720 676C610 552 610 800 720 676C830 552 830 800 720 676',gold,7);
 star(720,610,14,gold);
 const [yr,mo,d]=v.day.split('-');
 text('认主日期   '+yr+' 年 '+mo+' 月 '+d+' 日',720,975,'42px '+serif,navy);
 path('M180 1036H663 M777 1036H1260','#ceb282',2);
 for(const x of [682,720,758])star(x,1036,x===720?24:10,gold);
 const short=lines.length<=6;
 lines.forEach((s,i)=>{
  const y=1146+i*83+Math.max(0,3-lines.length)*41;
  c.textAlign=short?'center':'left';c.font=body;c.fillStyle='#362c29';
  c.fillText(s,short?720:175,y,1090)
 });
 // Social 3.0 stores normalized ink strokes. Render them into the transparent canvas and preserve the Wall47 crop.
 if(v.ink){
  try{
   const ink=document.createElement('canvas');ink.width=600;ink.height=180;
   const brush=ink.getContext('2d');contractDrawInk(brush,JSON.parse(v.ink),0,0,ink.width,ink.height,'#362c29');
   const pixels=brush.getImageData(0,0,ink.width,ink.height).data;
   let l=ink.width,r=0,t=ink.height,b=0;
   for(let i=3;i<pixels.length;i+=4)if(pixels[i]){
    const x=(i>>2)%ink.width,y=Math.floor((i>>2)/ink.width);
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)
   }
   if(r>=l){
    const w=r-l+1,h=b-t+1,k=Math.min(520/w,166/h,2);
    c.drawImage(ink,l,t,w,h,460-w*k/2,base+161-h*k/2,w*k,h*k)
   }
  }catch{if(v.signature)text(v.signature,460,base+161,'italic 70px '+serif,'#362c29',520)}
 }else if(v.signature)text(v.signature,460,base+161,'italic 70px '+serif,'#362c29',520);
 path('M192 '+(base+269)+'h536',gold,2);
 text('小 狗 签 名',460,base+328,'34px '+serif,'#936b38');
 c.save();c.translate(1053,base+174);c.rotate(-.15);
 for(const side of [-1,1]){
  c.save();c.scale(side,1);
  path('M8 80L91 57L142 247L83 213L43 259Z',gradient(90,250,navy,rose?'#b65965':'#4a6685'));
  path('M18 104L48 236L85 199L128 225L89 87',gold,3);c.restore()
 }
 const metal=gradient(-145,145,'#986122','#f8d88a','#ba782d','#ffe6a8','#a96725');
 c.shadowColor='#502d1d55';c.shadowBlur=18;c.shadowOffsetY=11;
 c.beginPath();
 for(let i=0;i<480;i++){
  const a=i*Math.PI/240,r=145+4*Math.cos(24*a);
  c.lineTo(r*Math.cos(a),r*Math.sin(a))
 }
 c.closePath();c.fillStyle=metal;c.fill();c.shadowColor='transparent';
 circle(0,0,130,navy);circle(0,0,121,metal,4);circle(0,0,109,light,1.5);
 for(const side of [-1,1]){
  c.save();c.scale(side,1);c.rotate(.28);c.beginPath();c.ellipse(15,-62,13,19,0,0,Math.PI*2);c.fillStyle=light;c.fill();c.restore();
  circle(49*side,-35,13,light)
 }
 path('M-39 4 Q0 -71 39 4 Q50 35 12 25 Q0 20 -12 25 Q-50 35 -39 4',light);
 text('已认主',0,76,'bold 35px '+serif,light);c.restore();
 text('Nº   '+Number(v.id).toString(16).padStart(10,'0').slice(-10).toUpperCase()+Number(v.revision).toString(16).padStart(6,'0').slice(-6).toUpperCase(),720,H-100,'31px Georgia,serif','#8b683e');
 for(const inset of [33,51]){
  c.strokeStyle=gradient(0,H,light,'#ba8844','#dfbc80',gold);c.lineWidth=inset===33?4:2;
  c.strokeRect(inset,inset,1440-2*inset,H-2*inset)
 }
 for(const x of [51,1389])for(const y of [51,H-51]){
  c.save();c.translate(x,y);c.scale(x<720?1:-1,y<720?1:-1);
  const col=y<100?light:gold;
  path('M0 120 Q3 3 120 0 M0 82 Q61 69 82 0',col,3);
  star(19,19,17,col);star(76,76,21,col);c.restore()
 }
}
async function contractSaveCertificate(cv,r){
 if(!cv)return;
 try{
  if(window.PuppyNative&&typeof window.PuppyNative.saveCertificate==='function'){if(window.PuppyNative.saveCertificate(cv.toDataURL('image/png')))return;throw Error('暂时无法打开保存位置')}
  const blob=await new Promise(resolve=>cv.toBlob(resolve,'image/png'));if(!blob)throw Error('暂时无法生成证书');
  const file=new File([blob],'Puppy-契约-'+r.id+'.png',{type:'image/png'});
  if(navigator.canShare?.({files:[file]})&&navigator.share){await navigator.share({files:[file],title:'认主契约证书'});return}
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);toast('已发起保存')
 }catch(ex){if(ex.name!=='AbortError')toast('此手机暂时无法保存图片，可截图留存')}
}
