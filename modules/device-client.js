/* Device cards, only local foreground battery readings; sharing is a separate opt-in per relation. */
const deviceLocalKey=()=> 'social_devices_v1_'+me.uid;
function deviceLocal(){
  try{return JSON.parse(localStorage.getItem(deviceLocalKey())||'[]').filter(x=>x&&['trapped','dglab'].includes(x.kind)&&typeof x.id==='string'&&typeof x.nativeKey==='string').slice(0,20)}catch{return []}
}
function deviceSave(cards){localStorage.setItem(deviceLocalKey(),JSON.stringify(cards.slice(0,20)))}
const deviceKindName=k=>k==='trapped'?'困兽锁盒':'郊狼 3.0';
const deviceRoute=ctx=>'/tools/device/'+(ctx.owner?'owner':'dog/'+ctx.identity.split(':')[1]);
const deviceAlive=ctx=>!!ctx&&ctx.t===token&&ctx.stamp===serial&&screen==='role-tool'&&param==='device|'+ctx.identity;
let deviceCtx=null,deviceShares=[],deviceMembers=[],deviceScanResults=[],deviceBusy=false,deviceReady=false,deviceLoadError=false,devicePage='list',devicePageId='',deviceTimer=null,deviceOp='',deviceEpoch=0,deviceScroll=0;
function deviceNative(){return window.PuppyDevice||null}
function deviceConnection(card){
  if(!card?.nativeKey||!deviceNative()?.connectionStatus)return 'unknown';
  try{const status=deviceNative().connectionStatus(card.nativeKey);return ['connected','disconnected'].includes(status)?status:'unknown'}catch{return 'unknown'}
}
const deviceConnectionLabel=status=>status==='connected'?'蓝牙已连接':status==='disconnected'?'蓝牙未连接':'蓝牙状态未知';
function deviceBattery(card){
  if(card.battery===null||!Number.isInteger(card.battery))return '<span class="device-battery-empty muted">暂无电量</span>';
  return '<span class="device-cell-battery"><svg class="device-battery-icon" viewBox="0 0 26 13" aria-hidden="true"><rect x="1" y="1" width="21" height="11" rx="3" fill="none" stroke="currentColor"/><rect x="24" y="4" width="1.5" height="5" rx=".7" fill="currentColor"/><rect x="3" y="3" width="'+Math.max(1,17*card.battery/100)+'" height="7" rx="1.4" fill="currentColor"/></svg><b>'+e(card.battery)+'%</b><small class="muted">'+(card.measured_at?' · '+e(when(card.measured_at)):'')+'</small></span>';
}
function deviceBluetooth(card){
  const status=deviceConnection(card);
  return '<span class="device-bluetooth" data-device-key="'+e(card.nativeKey||'')+'" data-state="'+status+'"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18l6-6-12-8m6-4 6 6-12 8"/></svg><span>'+deviceConnectionLabel(status)+'</span></span>';
}
function deviceRef(card,ctx){return ctx.owner?String(card.relation_id)+'|'+card.device_id:card.id||card.device_id}
function deviceFind(ctx,id){
  if(ctx.owner)return deviceShares.find(x=>deviceRef(x,ctx)===id);
  return deviceLocal().find(x=>x.id===id)||deviceShares.find(x=>x.device_id===id)
}
function deviceShared(card,ctx){return ctx.owner||deviceShares.some(x=>x.device_id===(card.id||card.device_id))}
function deviceRefreshButton(card){
  return card.nativeKey?'<button type="button" class="device-inline-refresh"'+act('device-refresh',card.id)+' aria-label="读取 '+e(deviceKindName(card.kind))+' 电量"'+(deviceBusy?' disabled':'')+'>'+icon('refresh')+'</button>':''
}
function deviceCard(card,ctx,shared=false){
  const name=deviceKindName(card.kind),id=deviceRef(card,ctx),local=!!card.nativeKey&&!ctx.owner;
  return '<article class="device-card device-list-card"><button type="button" class="device-card-main"'+act('device-detail',id)+' aria-label="查看 '+e(name)+' 详情"><span class="dash-icon dash-device">'+toolIcon('device')+'</span><span class="device-card-text"><span class="device-card-title"><strong>'+e(name)+'</strong><span class="device-share-tag '+(shared?'is-shared':'')+'">'+(shared?'已共享':deviceReady?'仅自己可见':deviceLoadError?'共享状态未知':'共享状态更新中')+'</span></span>'+deviceBluetooth(card)+'<span class="device-battery-row">'+deviceBattery(card)+'</span></span>'+icon('chevron')+'</button>'+(local?deviceRefreshButton(card):'')+'</article>'
}
function deviceDetailHtml(ctx,card){
  const shared=deviceShared(card,ctx),local=!!card.nativeKey&&!ctx.owner,id=deviceRef(card,ctx),battery=card.battery;
  return '<section class="device-card device-detail-hero"><span class="dash-icon dash-device">'+toolIcon('device')+'</span><div><h2>'+e(deviceKindName(card.kind))+'</h2>'+deviceBluetooth(card)+'</div><span class="device-share-tag '+(shared?'is-shared':'')+'">'+(shared?'已共享':deviceReady?'仅自己可见':deviceLoadError?'共享状态未知':'共享状态更新中')+'</span><div class="device-detail-battery"><div><small>设备电量</small><strong>'+e(Number.isInteger(battery)?battery+'%':'—')+'</strong>'+(card.measured_at?'<small>最近读取 '+e(when(card.measured_at))+'</small>':'')+'</div>'+(local?button(icon('refresh')+' 读取电量','device-refresh',id,'secondary'):'')+'</div></section>'+
   (card.kind==='dglab'?'<section class="rel-section device-detail-actions"><div class="rel-section-head"><h2>设备</h2></div>'+
    (card.kind==='dglab'?button('设备面板','coyote-panel',id,'device-detail-row'):'')+
    (card.kind==='dglab'&&!ctx.owner?button('打开郊狼官方 App '+icon('chevron'),'device-official','dglab','device-detail-row'):'')+
    '</section>':'')+
   (!ctx.owner?'<section class="rel-section device-detail-actions"><div class="rel-section-head"><h2>共享与管理</h2></div>'+
     (shared?button('停止共享','device-revoke',card.id||card.device_id,'device-detail-row'):(local&&deviceReady?button('向主人共享','device-share',card.id,'device-detail-row'):''))+
     (local?button('解绑设备','device-remove',card.id,'device-detail-row device-remove-row'):'')+'</section>':'')+
    '<div id="deviceScan" role="status" aria-live="polite"></div>';
}
function devicePaint(ctx){
  if(!deviceAlive(ctx))return;
  const node=$('#deviceContent');if(!node)return;
  if(devicePage==='add'){
    node.innerHTML='<section class="rel-section device-add-section"><div class="rel-section-head"><h2>选择设备</h2></div><div class="device-kind-grid">'+
    ['trapped','dglab'].map(k=>'<button class="secondary device-kind-button"'+act('device-scan',k)+'><span class="dash-icon dash-device">'+toolIcon('device')+'</span><strong>'+deviceKindName(k)+'</strong>'+icon('chevron')+'</button>').join('')+
    '</div></section><div id="deviceScan" role="status" aria-live="polite"></div>';
    hydrate();return
  }
  if(devicePage==='detail'){
    const card=deviceFind(ctx,devicePageId);
    if(card){node.innerHTML=deviceDetailHtml(ctx,card);hydrate();return}
    // A remotely removed share can no longer be displayed.
    deviceOpenPage(ctx,'list');return
  }
  if(ctx.owner){
    node.innerHTML=deviceMembers.map(m=>'<section class="rel-section device-owner-group"><div class="device-owner-head">'+av(m)+'<strong>'+e(m.nickname)+'</strong></div>'+(deviceShares.filter(s=>s.relation_id===m.relation_id).map(c=>deviceCard(c,ctx,true)).join('')||(deviceReady?relationEmpty('暂无共享设备'):'<p class="muted">正在更新设备…</p>'))+'</section>').join('')||relationEmpty('暂无成员');
  }else{
    const local=deviceLocal(),remote=deviceShares.filter(x=>!local.some(y=>y.id===x.device_id));
    node.innerHTML=local.map(c=>deviceCard(c,ctx,deviceShared(c,ctx))).join('')+remote.map(c=>deviceCard(c,ctx,true)).join('')+
      ((!local.length&&!remote.length)?relationEmpty(deviceReady?'暂无设备':'正在更新设备…'):'')+
      '<div id="deviceScan" role="status" aria-live="polite"></div>';
  }
  hydrate();
}
function deviceStatusTick(ctx){
  if(!deviceAlive(ctx))return false;if(document.hidden)return true;
  for(const el of document.querySelectorAll('.device-bluetooth[data-device-key],.coyote-state[data-device-key]')){
    const key=el.dataset.deviceKey;if(!key)continue;
    const state=deviceConnection({nativeKey:key});if(state!==el.dataset.state){el.dataset.state=state;el.lastElementChild.textContent=deviceConnectionLabel(state)}
  }
  return true;
}
function deviceCancelOperation(){
  if(deviceOp)try{deviceNative()?.cancel(deviceOp)}catch{}
  deviceBusy=false;deviceOp='';deviceEpoch++;deviceScanResults=[];
}
function deviceOpenPage(ctx,page,id=''){
  if(!deviceAlive(ctx))return;if(page!=='list'&&devicePage==='list')deviceScroll=scrollY;
  devicePage=page;devicePageId=id;
  const title=page==='add'?'添加设备':page==='detail'?deviceKindName(deviceFind(ctx,id)?.kind):ctx.title;
  const add=page==='list'&&!ctx.owner?'<button type="button" class="iconbutton"'+act('device-add')+' aria-label="添加设备">'+icon('plus')+'</button>':'';
  shell(sub(title,add)+'<div class="pagepad role-tool-page device-page"><div id="deviceContent"></div></div>');
  devicePaint(ctx);if(page!=='list')scrollTo(0,0);else scrollTo(0,deviceScroll);
}
function deviceBack(){
  if(!deviceAlive(deviceCtx)||devicePage==='list')return false;
  deviceCancelOperation();deviceOpenPage(deviceCtx,'list');return true;
}
function deviceResult(ctx,text,items=[]){
  if(!deviceAlive(ctx))return;
  const node=$('#deviceScan');if(!node)return;
  node.innerHTML='<div class="device-scan-title">'+e(text)+'</div>'+items.map(x=>'<button class="listitem device-scan-row"'+act('device-pick',x.key)+'><span class="dash-icon dash-device">'+toolIcon('device')+'</span><span class="summary"><strong>'+e(deviceKindName(x.kind))+'</strong><small>'+e(x.name)+'</small></span>'+icon('chevron')+'</button>').join('');
}
const deviceTaskAlive=(ctx,epoch)=>deviceAlive(ctx)&&deviceEpoch===epoch;
async function devicePoll(ctx,op,epoch,limit=25000){
  const begin=Date.now();
  while(Date.now()-begin<limit){
    if(!deviceTaskAlive(ctx,epoch)||document.hidden){try{deviceNative()?.cancel(op)}catch{}throw Error('蓝牙操作已取消')}
    let snap;try{snap=JSON.parse(deviceNative().snapshot())}catch{throw Error('蓝牙暂不可用')}
    deviceStatusTick(ctx);
    if(snap.op===op&&['done','error'].includes(snap.state)){
      if(snap.state==='error')throw Error(snap.message||'蓝牙操作未完成');
      return snap;
    }
    await new Promise(r=>setTimeout(r,300));
  }
  try{deviceNative().cancel(op)}catch{}
  throw Error('蓝牙操作超时，请重试');
}
async function deviceShareRequest(ctx,card,action){
  const r=await api(deviceRoute(ctx),'POST',{action,device_id:card.id||card.device_id,kind:card.kind,battery:card.battery??null,measured_at:card.measured_at??null,consent:action==='share'});
  if(deviceAlive(ctx))deviceShares=r.shares;
}
async function deviceReadCard(ctx,row,epoch){
  if(!deviceNative())throw Error('请使用安卓 App');
  const op=deviceOp=crypto.randomUUID();deviceNative().readBattery(row.key,op);deviceResult(ctx,'正在读取电量…');
  const result=await devicePoll(ctx,op,epoch);
  if(!deviceTaskAlive(ctx,epoch))return;
  const local=deviceLocal(),existing=local.find(x=>x.nativeKey===row.key&&x.kind===row.kind),newReading=Number.isInteger(result.battery);
  const card={id:existing?.id||crypto.randomUUID(),nativeKey:row.key,kind:row.kind,battery:newReading?result.battery:existing?.battery??null,measured_at:newReading?Date.now():existing?.measured_at??null};
  deviceSave([card,...local.filter(x=>x.id!==card.id)]);
  // Only refresh a previously confirmed, still-active share in this selected relationship.
  if(newReading&&deviceShares.some(x=>x.device_id===card.id))try{await deviceShareRequest(ctx,card,'reading')}catch(ex){if(deviceTaskAlive(ctx,epoch))toast(ex.message)}
  if(!deviceTaskAlive(ctx,epoch))return;
  if(devicePage==='add')deviceOpenPage(ctx,'detail',card.id);else devicePaint(ctx);
  deviceResult(ctx,result.message||'已读取电量');
}
async function deviceScan(ctx,kind,refreshCard=null){
  if(deviceBusy||!deviceAlive(ctx))return;const native=deviceNative();if(!native){toast('请使用安卓 App 扫描附近设备');return}
  deviceBusy=true;deviceScanResults=[];const op=deviceOp=crypto.randomUUID(),epoch=++deviceEpoch;
  try{deviceResult(ctx,refreshCard?'正在查找设备…':'正在扫描附近设备…');native.scan(kind,op);
    const out=await devicePoll(ctx,op,epoch);
    if(!deviceTaskAlive(ctx,epoch))return;
    deviceScanResults=(out.items||[]).filter(x=>x.kind===kind);
    if(refreshCard){
      const hit=deviceScanResults.find(x=>x.key===refreshCard.nativeKey);
      if(hit){await deviceReadCard(ctx,hit,epoch);return}
      deviceResult(ctx,'未找到设备，请靠近设备后再试。');
    }else deviceResult(ctx,deviceScanResults.length?'选择附近设备':(out.message||'附近没有找到支持的设备'),deviceScanResults);
  }catch(ex){if(deviceTaskAlive(ctx,epoch)){deviceResult(ctx,ex.message);toast(ex.message)}}finally{if(deviceCtx===ctx&&epoch===deviceEpoch){deviceBusy=false;deviceOp='';for(const b of document.querySelectorAll('.device-inline-refresh'))b.disabled=false}}
}
roleModules.device=async ctx=>{
  clearInterval(deviceTimer);deviceCancelOperation();
  deviceCtx=ctx;deviceShares=[];deviceMembers=(ctx.members||[]).map(r=>({relation_id:r.id,uid:r.dog,nickname:r.dog_name,avatar:r.dog_avatar}));deviceReady=false;deviceLoadError=false;deviceScroll=0;
  deviceOpenPage(ctx,'list');
  deviceTimer=setInterval(()=>{if(!deviceStatusTick(ctx)){clearInterval(deviceTimer);deviceTimer=null}},2000);
  try{
    const r=await api(deviceRoute(ctx));if(!deviceAlive(ctx))return;deviceShares=r.shares||[];deviceReady=true;
    if(ctx.owner)deviceMembers=r.members||[];
    if(devicePage==='list'||devicePage==='detail')devicePaint(ctx);
  }catch(ex){if(deviceAlive(ctx)){deviceLoadError=true;if(ctx.owner)$('#deviceContent').innerHTML=relationEmpty('暂时无法刷新设备',ex.message);else {if(devicePage!=='add')devicePaint(ctx);toast(ex.message)}}}
};
roleWidgets.device=async ctx=>{const r=await api(deviceRoute(ctx));if(ctx.t!==token||ctx.stamp!==serial)return '';const list=r.shares||[];if(ctx.owner)return '<div class="device-widget-row"><strong>'+list.length+' 台共享设备</strong><span class="muted">'+e(list.filter(c=>c.battery!==null).length)+' 台已读取电量</span></div>';const local=deviceLocal();return '<div class="device-widget-row"><strong>'+local.length+' 台已绑定</strong><span class="muted">'+list.length+' 台共享中</span></div>'+(local.length?'<div class="device-widget-row">'+e(deviceKindName(local[0].kind))+deviceBattery(local[0])+'</div>':'')};
roleModuleActions['device-add']=()=>{if(deviceAlive(deviceCtx)&&!deviceCtx.owner){deviceCancelOperation();deviceOpenPage(deviceCtx,'add')}};
roleModuleActions['device-detail']=id=>{if(deviceAlive(deviceCtx)&&deviceFind(deviceCtx,id)){deviceCancelOperation();deviceOpenPage(deviceCtx,'detail',id)}};
roleModuleActions['device-scan']=kind=>{if(devicePage==='add'&&!deviceCtx.owner)return deviceScan(deviceCtx,kind)};
roleModuleActions['device-pick']=async key=>{const ctx=deviceCtx,item=deviceScanResults.find(x=>x.key===key);if(!item||!deviceAlive(ctx)||deviceBusy||devicePage!=='add')return;deviceBusy=true;const epoch=++deviceEpoch;try{if(!await askConfirm('添加此设备？','仅读取电量，设备仅自己可见。','添加'))return;if(!deviceTaskAlive(ctx,epoch))return;await deviceReadCard(ctx,item,epoch)}catch(ex){if(deviceTaskAlive(ctx,epoch)){deviceResult(ctx,ex.message,deviceScanResults);toast(ex.message)}}finally{if(deviceCtx===ctx&&epoch===deviceEpoch){deviceBusy=false;deviceOp=''}}};
roleModuleActions['device-refresh']=id=>{const ctx=deviceCtx,card=deviceLocal().find(x=>x.id===id);if(card&&deviceAlive(ctx)&&!ctx.owner)return deviceScan(ctx,card.kind,card)};
roleModuleActions['device-share']=async id=>{const ctx=deviceCtx,card=deviceLocal().find(x=>x.id===id);if(!card||!deviceAlive(ctx)||ctx.owner)return;if(!await askConfirm('向主人共享设备？','主人可查看设备类型和电量。','确认共享'))return;if(!deviceAlive(ctx))return;await deviceShareRequest(ctx,card,'share');if(deviceAlive(ctx)){devicePaint(ctx);toast('已共享')}};
roleModuleActions['device-revoke']=async id=>{const ctx=deviceCtx;if(!deviceAlive(ctx)||ctx.owner)return;await deviceShareRequest(ctx,{id},'revoke');if(deviceAlive(ctx)){devicePaint(ctx);toast('已停止共享')}};
roleModuleActions['device-remove']=async id=>{const ctx=deviceCtx,card=deviceLocal().find(x=>x.id===id);if(!card||!deviceAlive(ctx)||ctx.owner)return;if(!await askConfirm('解绑设备？','移除本机设备，并停止此设备的所有共享。','解绑',true))return;if(!deviceAlive(ctx))return;deviceCancelOperation();await api('/tools/device/all/'+id,'DELETE');if(!deviceAlive(ctx))return;deviceShares=deviceShares.filter(x=>x.device_id!==id);deviceSave(deviceLocal().filter(x=>x.id!==id));deviceOpenPage(ctx,'list');toast('已解绑')};

roleModuleActions['device-official']=()=>{if(!deviceAlive(deviceCtx))return;if(window.PuppyDevice?.openOfficial)window.PuppyDevice.openOfficial('dglab');else toast('请使用安卓 App')};
