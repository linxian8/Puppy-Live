// Only explicitly granted location is shared. Android maintains a visible foreground service.
let locationView=null,locationShare=null;
const locScope=v=>!!v&&locationView===v&&v.ctx.stamp===serial&&v.ctx.t===token&&screen==='role-tool'&&String(param).startsWith('location|');
const locVisible=v=>locScope(v)&&!document.hidden&&!v.nativePaused;
const locUrl=ctx=>'/tools/location?'+(ctx.owner?'role=owner':'role=dog&relation='+encodeURIComponent(ctx.identity.slice(4)));
const locFresh=f=>!!f&&typeof f.lat==='number'&&typeof f.lon==='number'&&Math.abs(f.lat)<=90&&Math.abs(f.lon)<=180&&Number.isFinite(f.accuracy)&&Date.now()-f.updatedAt>=-15000;
const locRemoteStop=(share)=>fetch('/api/tools/location/stop',{method:'POST',headers:{Authorization:'Bearer '+share.t,'Content-Type':'application/json'},body:JSON.stringify({relation:share.relation,lease:share.lease}),keepalive:true,cache:'no-store'}).then(r=>r.ok).catch(()=>false);
const locNative=()=>window.PuppyLocation;
// Saved permissions belong to one signed-in account and relationship. Switching
// accounts pauses collection but keeps the permission and the server's last fix.
const locGrantKey=(uid=me?.uid)=>uid?'puppy_location_grants_v1_'+uid:'';
function locGrants(uid=me?.uid){try{return JSON.parse(localStorage.getItem(locGrantKey(uid))||'[]').filter(g=>Number.isInteger(g.relation)&&/^[a-f0-9]{64}$/.test(g.lease))}catch{return []}}
function locSaveGrants(list,uid=me?.uid){const k=locGrantKey(uid);if(k)localStorage.setItem(k,JSON.stringify(list))}
function locRemember(relation,lease,uid=me?.uid){locSaveGrants([...locGrants(uid).filter(g=>g.relation!==relation),{relation,lease}],uid)}
function locForget(relation,uid=me?.uid,lease=null){locSaveGrants(locGrants(uid).filter(g=>g.relation!==Number(relation)||(lease&&g.lease!==lease)),uid)}
function locMarkRevoked(g,uid){locSaveGrants(locGrants(uid).map(x=>x.relation===g.relation&&x.lease===g.lease?{...x,revoked:true}:x),uid)}
let locGeneration=0;
const locRestores=new Map(),locSuspensions=new Map();
async function locRestoreAccount(){
 const native=locNative(),auth=token,uid=me?.uid,epoch=locGeneration;
 const current=()=>!!auth&&token===auth&&me?.uid===uid&&locGeneration===epoch&&!document.hidden;
 if(!native||!uid||!current())return;
 const prev=locRestores.get(uid);if(prev){await prev.promise;if(current()&&prev.epoch!==epoch)return locRestoreAccount();return}
 const work=(async()=>{
  const suspended=locSuspensions.get(uid);if(suspended)await suspended;
  for(const g of locGrants(uid)){
   if(!current())break;let stopped=false;try{stopped=g.revoked===true||native.stopped(g.relation,g.lease)||!native.permitted()}catch{continue}
   if(stopped){locMarkRevoked(g,uid);native.stop(g.relation,g.lease);if(await locRemoteStop({...g,t:auth}))locForget(g.relation,uid,g.lease);continue}
   try{
    const d=await request('/tools/location?role=dog&relation='+g.relation,'GET',undefined,auth);if(!current())break;const x=d.sessions?.find(r=>r.id===g.relation);
    if(x?.persistent&&x.lease===g.lease&&x.sharing){
     if(x.suspended){await request('/tools/location/resume','POST',{relation:g.relation,lease:g.lease},auth);if(!current())break}
     const valid=locGrants(uid).some(z=>z.relation===g.relation&&z.lease===g.lease&&!z.revoked);
     if(valid&&!native.stopped(g.relation,g.lease)&&native.permitted())native.start(g.relation,g.lease,auth)
    }else{native.stop(g.relation,g.lease);locForget(g.relation,uid,g.lease)}
   }catch(ex){if(current()&&[401,403,404,410].includes(ex.status)){native.stop(g.relation,g.lease);locForget(g.relation,uid,g.lease)}}
  }
 })();
 const entry={epoch,promise:work};locRestores.set(uid,entry);
 try{await work}finally{if(locRestores.get(uid)===entry)locRestores.delete(uid)}
}
function locAccountSuspend(){
 const auth=token,uid=me?.uid,native=locNative(),grants=locGrants(uid),restore=locRestores.get(uid)?.promise,previous=locSuspensions.get(uid);
 locGeneration++;
 if(!uid||!auth)return locStopCollector(true);
 for(const g of grants){
  try{if(native?.suspend&&!g.revoked)native.suspend(g.relation,g.lease);else if(native){native.stop(g.relation,g.lease);locMarkRevoked(g,uid)}}catch{}
 }
 const work=(async()=>{
  await Promise.allSettled([restore,previous]);
  for(const before of grants){const g=locGrants(uid).find(x=>x.relation===before.relation&&x.lease===before.lease);if(!g)continue;if(g.revoked){if(await locRemoteStop({...g,t:auth}))locForget(g.relation,uid,g.lease);continue}
   try{await request('/tools/location/suspend','POST',{relation:g.relation,lease:g.lease},auth)}
   catch(ex){if([403,404,410].includes(ex.status))locForget(g.relation,uid,g.lease)}
  }
 })();
 locSuspensions.set(uid,work);void work.finally(()=>{if(locSuspensions.get(uid)===work)locSuspensions.delete(uid)});
 return Promise.all([work,locStopCollector(true)])
}
async function locAccountStop(){
 const auth=token,uid=me?.uid,native=locNative(),grants=locGrants(uid);
 locGeneration++;
 for(const g of grants){locMarkRevoked(g,uid);try{native?.stop(g.relation,g.lease)}catch{}}
 await Promise.all([...grants.map(async g=>{if(await locRemoteStop({...g,t:auth}))locForget(g.relation,uid,g.lease)}),locStopCollector(true)])
}
function locForgetAccount(uid){
 if(!uid)return;
 const native=locNative();for(const g of locGrants(uid)){locMarkRevoked(g,uid);try{native?.stop(g.relation,g.lease)}catch{}}
}
const locTime=t=>new Date(t+8*3600000).toISOString().slice(0,16).replace('T',' ');
function locStopCollector(remote=true){
 const s=locationShare;if(!s)return Promise.resolve(true);
 locationShare=null;s.cancelled=true;
 if(s.watch!=null)navigator.geolocation?.clearWatch(s.watch);
 clearInterval(s.timer);
 return remote&&s.lease?locRemoteStop(s):Promise.resolve(true);
}
function locationRouteGuard(force=false){
 if(locationView&&(!locScope(locationView)||force)){
  const v=locationView;locationView=null;clearInterval(v.poll);v.rows=[];v.map=null;v.mapAllowed=false;
  locStopCollector(true).catch(()=>{});
 }
}
function locOwnRow(v){return v.rows.find(r=>String(r.id)===v.ctx.identity.slice(4))}
function locSelected(v){return v.rows.find(r=>String(r.id)===String(v.selected))||v.rows.find(r=>locFresh(r.fix))||v.rows[0]}
function locStatus(r){return r.online?'共享中':r.sharing?(r.updatedAt?'暂未更新':'等待定位'):'未共享'}
function locPortrait(r,owner){return av({nickname:owner?r.dog_name:r.owner_name,avatar:owner?r.dog_avatar:r.owner_avatar})}
function locGetPosition(){return new Promise((resolve,reject)=>{
 if(!navigator.geolocation)return reject(new Error('此设备暂时无法定位'));
 navigator.geolocation.getCurrentPosition(resolve,x=>reject(new Error(x.code===1?'请允许定位':x.code===3?'无法获取位置，请检查定位设置':'定位服务暂时不可用')),{enableHighAccuracy:true,timeout:15000,maximumAge:0})
})}
function locNormalize(p){const c=p?.coords;if(!c||Date.now()-p.timestamp>30000||!Number.isFinite(c.latitude)||!Number.isFinite(c.longitude)||!Number.isFinite(c.accuracy))return null;return {lat:c.latitude,lon:c.longitude,accuracy:c.accuracy}}
async function locPublish(s,p){
 if(locationShare!==s||s.cancelled)return;if(!locVisible(s.view)){await locStopCollector(true);return}
 const f=locNormalize(p);if(!f||s.inflight||Date.now()-s.lastSent<8000)return;
 s.inflight=true;s.lastSent=Date.now();
 try{
  const res=await api('/tools/location/fix','POST',{relation:s.relation,lease:s.lease,...f});
  if(locationShare!==s||!locVisible(s.view))return;
  const v=s.view,r=locOwnRow(v);if(r){r.sharing=true;r.lease=s.lease;r.fix={...f,updatedAt:res.updatedAt};r.updatedAt=res.updatedAt}
  v.error='';locDraw(v);
 }catch(ex){
  if(locationShare===s){await locStopCollector(true);if(locVisible(s.view)){s.view.error=ex.status===410?'共享已停止':'连接中断，共享已停止';s.view.rows=[];locDraw(s.view);}}
 }finally{s.inflight=false}
}
async function locStart(v){
 if(!locVisible(v)||v.ctx.owner||v.pending)return;
 const r=locOwnRow(v);if(!r)return;
 const native=locNative();const allowed=await askConfirm('开启定位权限？',native?'「'+r.owner_name+'」可以查看你的最新位置。开启后，锁屏和后台也会更新，通知栏会显示共享状态。':'「'+r.owner_name+'」可以查看你在当前页面的最新位置。','开启');
 if(!allowed||!locVisible(v))return;
 const epoch=++v.epoch,still=()=>locVisible(v)&&v.epoch===epoch;
 v.pending=true;v.error='';locDraw(v);
 if(native){try{if(!native.permitted()){native.prepare();v.error='请允许定位和通知，再开启权限。';return}const relation=Number(r.id),grant=await request('/tools/location/start','POST',{relation,consent:true,persistent:true},v.ctx.t);
 if(!still()){await locRemoteStop({relation,lease:grant.lease,t:v.ctx.t});return}locRemember(relation,grant.lease);native.start(relation,grant.lease,v.ctx.t);r.lease=grant.lease;r.sharing=true;r.persistent=true;r.online=false;toast('定位权限已开启');}
 catch(ex){if(still())v.error=ex.message||'暂时无法开启'}finally{if(still()){v.pending=false;locDraw(v);void locRefresh(v)}}return}
 let lease=null;
 const relation=Number(r.id),auth=v.ctx.t;
 try{
  const p=await locGetPosition();
  if(!still())return;
  if(!locNormalize(p))throw new Error('暂时无法定位');
  const grant=await request('/tools/location/start','POST',{relation,consent:true},auth);lease=grant.lease;
  if(!still()){await locRemoteStop({relation,lease,t:auth});return}
  const s={view:v,relation,lease,t:auth,cancelled:false,watch:null,timer:null,lastSent:0,inflight:false};locationShare=s;
  r.lease=s.lease;r.sharing=true;r.fix=null;
  await locPublish(s,p);
  if(locationShare!==s||!still())return;
  const fail=async()=>{if(locationShare!==s)return;await locStopCollector(true);if(locVisible(v)){v.rows=[];v.error='定位失败，共享已停止';locDraw(v)}};
  s.watch=navigator.geolocation.watchPosition(p=>void locPublish(s,p),()=>void fail(),{enableHighAccuracy:true,timeout:25000,maximumAge:0});
  s.timer=setInterval(()=>{if(locationShare!==s)return;if(!locVisible(v)){void locStopCollector(true);return}locGetPosition().then(p=>locPublish(s,p)).catch(fail)},25000);
  toast('已开始共享');
 }catch(ex){if(lease&&(!locationShare||locationShare.lease!==lease))await locRemoteStop({relation,lease,t:auth});if(still())v.error=ex.message||'暂时无法开始共享'}
 finally{if(still()){v.pending=false;locDraw(v);void locRefresh(v)}}
}
async function locStop(v){
 if(!locVisible(v))return;
 const r=locSelected(v);if(!r?.lease)return;
 const epoch=++v.epoch;v.pending=true;v.error='';
 const lease=r.lease,relation=r.id,t=v.ctx.t,uid=me?.uid;
 // Clear local immediately, before the server round trip.
 if(locationShare&&locationShare.relation===relation)await locStopCollector(false);if(!v.ctx.owner){locMarkRevoked({relation,lease},uid);try{locNative()?.stop(relation,lease)}catch{} }
 r.fix=null;r.sharing=false;r.lease=null;v.map=null;locDraw(v);
 const ok=await locRemoteStop({relation,lease,t});
 if(ok&&!v.ctx.owner)locForget(relation,uid,lease);
 if(!locVisible(v)||v.epoch!==epoch)return;
 v.pending=false;v.error=ok?'':(v.ctx.owner?'停止失败，请联网重试。':'本机已停止定位，联网后将关闭共享。');
 if(ok)toast('定位权限已关闭')
 locDraw(v);if(ok)void locRefresh(v);
}
async function locRefresh(v){
 if(!locVisible(v)||v.fetching||v.pending)return;
 const fetchId={};v.fetching=fetchId;const epoch=v.epoch;
 try{
  const data=await api(locUrl(v.ctx));if(!locVisible(v)||v.epoch!==epoch||v.pending)return;
  const old=JSON.stringify(v.rows),wasReady=v.ready,oldError=v.error,r=data.sessions||[];
  v.error='';
  if(locationShare?.view===v&&!r.some(x=>x.id===locationShare.relation&&x.lease===locationShare.lease&&x.sharing)){
   await locStopCollector(false);v.error='位置共享已停止';
  }
  v.rows=r;v.ready=true;
  if(old!==JSON.stringify(r)||v.first||!wasReady||oldError!==v.error){v.first=false;locDraw(v)}
 }catch(ex){
  if(!locVisible(v)||v.epoch!==epoch||v.pending)return;
  if(locationShare?.view===v)void locStopCollector(true);
  v.rows=[];v.ready=false;v.error='连接失败，请重试。';locDraw(v)
 }finally{if(v.fetching===fetchId)v.fetching=false}
}
function locMapProjection(f){const sin=Math.sin(Math.max(-85.05112878,Math.min(85.05112878,f.lat))*Math.PI/180);return {x:(f.lon+180)/360,y:.5-Math.log((1+sin)/(1-sin))/(4*Math.PI)}}
const locMapZoom=z=>Math.max(4,Math.min(14,Math.round(z)));
const locMod=(n,m)=>((n%m)+m)%m;
function locMapInit(v,r){if(!v.map||v.map.id!==r.id)v.map={...locMapProjection(r.fix),z:13,id:r.id};return v.map}
function locDrawMap(v,r){
 const box=$('#locationMap');if(!box||!locFresh(r?.fix)||!locVisible(v)||!v.mapAllowed)return;
 const m=locMapInit(v,r),w=box.clientWidth,h=box.clientHeight;if(w<30||h<30)return;
 const count=2**m.z,W=count*256,left=m.x*W-w/2,top=m.y*W-h/2,p=locMapProjection(r.fix);
 const dx=p.x-m.x,pinX=(dx-Math.round(dx))*W+w/2,pinY=(p.y-m.y)*W+h/2;
 const markerVisible=pinX>=0&&pinX<=w&&pinY>=0&&pinY<=h;
 const marker=markerVisible?'<span class="loc-marker" style="left:'+pinX+'px;top:'+pinY+'px" aria-label="最新位置"></span>':'';
 const geometry=[m.id,m.z,m.x,m.y,w,h].join('|'),oldLayer=box.querySelector('.loc-map-layer');
 // Position-only changes move the precise local marker while retaining the viewed tiles.
 if(box.dataset.mapGeometry===geometry&&oldLayer){
   const pin=oldLayer.querySelector('.loc-marker');
   if(markerVisible){if(pin){pin.style.left=pinX+'px';pin.style.top=pinY+'px'}else oldLayer.insertAdjacentHTML('beforeend',marker)}
   else if(pin)pin.remove();
   return;
 }
 box.dataset.mapGeometry=geometry;
 const tiles=[];
 for(let y=Math.max(0,Math.floor(top/256));y<count&&y*256<top+h;y++)
 for(let x=Math.floor(left/256);x*256<left+w;x++){
  tiles.push('<img class="loc-map-tile" alt="" draggable="false" referrerpolicy="origin" src="https://tile.openstreetmap.org/'+m.z+'/'+locMod(x,count)+'/'+y+'.png" style="left:'+(x*256-left)+'px;top:'+(y*256-top)+'px">')
 }
 box.innerHTML='<div class="loc-map-layer">'+tiles.join('')+marker+'</div><div class="loc-map-controls">'+button('＋','location-zoom','1')+button('－','location-zoom','-1')+button('◎','location-center')+'</div><a class="loc-map-credit" href="https://www.openstreetmap.org/copyright" referrerpolicy="origin" target="_blank" rel="noopener">© OpenStreetMap</a>';
 const layer=box.querySelector('.loc-map-layer'),images=[...box.querySelectorAll('.loc-map-tile')];let failed=0,loaded=0;
 images.forEach(im=>{const error=()=>{if(++failed===images.length&&!loaded&&layer?.isConnected){const hint=document.createElement('span');hint.className='loc-map-unavailable';hint.textContent='地图暂时无法加载';layer.append(hint)}};im.addEventListener('error',error,{once:true});im.addEventListener('load',()=>loaded++,{once:true});if(im.complete){if(im.naturalWidth)loaded++;else error()}});
 const pointers=new Map();let origin=null,last=null;
 const gesture=()=>{let a=[...pointers.values()];return a.length===1?{x:a[0].x,y:a[0].y,d:0}:a.length===2?{x:(a[0].x+a[1].x)/2,y:(a[0].y+a[1].y)/2,d:Math.max(8,Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y))}:null};
 box.onpointerdown=ev=>{if(ev.target.closest('button,a')||pointers.size>=2||ev.pointerType==='mouse'&&ev.button!==0)return;pointers.set(ev.pointerId,{x:ev.clientX,y:ev.clientY});box.setPointerCapture?.(ev.pointerId);origin=gesture();last=origin;};
 box.onpointermove=ev=>{if(!pointers.has(ev.pointerId))return;pointers.set(ev.pointerId,{x:ev.clientX,y:ev.clientY});last=gesture();const layer=box.querySelector('.loc-map-layer');if(layer&&origin&&last)layer.style.transform='translate('+(last.x-origin.x)+'px,'+(last.y-origin.y)+'px) scale('+(origin.d&&last.d?Math.max(.5,Math.min(2,last.d/origin.d)):1)+')'};
 const release=ev=>{if(!pointers.has(ev.pointerId))return;if(origin&&last){m.x=locMod(m.x-(last.x-origin.x)/W,1);m.y=Math.max(0,Math.min(1,m.y-(last.y-origin.y)/W));if(origin.d&&last.d)m.z=locMapZoom(m.z+Math.log2(last.d/origin.d))}pointers.clear();origin=null;last=null;box.dataset.mapGeometry='';locDrawMap(v,locSelected(v))};
 box.onpointerup=release;box.onpointercancel=release;
}
function locDraw(v){
 if(!locVisible(v))return;
 const host=$('#locationBody');if(!host)return;
 const owner=v.ctx.owner,rows=v.rows,r=locSelected(v),actual=locFresh(r?.fix),local=locationShare?.view===v;
 if(!v.ready&&!v.error){const r=v.rows[0]||v.ctx.members[0];host.innerHTML=r?'<section class="card loc-card"><div class="loc-head">'+locPortrait(r,owner)+'<div><strong>'+e(owner?r.dog_name:r.owner_name)+'</strong><small>正在更新…</small></div>'+(!owner?'<button type="button" role="switch" aria-label="定位权限" aria-checked="'+String(!!r.sharing)+'" class="task-rest-switch '+(r.sharing?'on':'')+'" disabled><span></span></button>':'')+'</div><div class="loc-map loc-map-empty"><div>'+toolIcon('location')+'<strong>正在更新位置…</strong></div></div>'+(r.updatedAt?'<p class="loc-meta">最近位置更新时间：'+e(locTime(r.updatedAt))+'</p>':'')+'</section>':'<div class="card loc-empty">正在更新…</div>';hydrate();return}
 const info=v.error?'<p class="loc-notice">'+e(v.error)+'</p>':'';
 if(!r){host.innerHTML=info+'<div class="card loc-empty"><strong>'+e(v.error?'连接失败':'暂无成员')+'</strong>'+button('刷新','location-refresh','','secondary')+'</div>';return}
 v.selected=r.id;
 const peers=owner?'<div class="loc-peers">'+rows.map(x=>'<button type="button" class="loc-person '+(x.id===r.id?'is-active':'')+'"'+act('location-peer',x.id)+'>'+locPortrait(x,true)+'<span><b>'+e(x.dog_name)+'</b><small>'+e(locStatus(x))+'</small></span><span class="loc-dot '+(x.online?'online':'')+'"></span></button>').join('')+'</div>':'';
 const selected='<div class="loc-head">'+locPortrait(r,owner)+'<div><strong>'+e(owner?r.dog_name:r.owner_name)+'</strong><small>'+e(owner?locStatus(r):r.sharing?(r.persistent?'定位权限已开启':local?'共享中':'等待定位'):'定位权限已关闭')+'</small></div>'+(!owner?'<button type="button" role="switch" aria-label="定位权限" aria-checked="'+String(!!r.sharing)+'" class="task-rest-switch '+(r.sharing?'on':'')+'"'+act(r.sharing?'location-stop':'location-start')+(v.pending?' disabled':'')+'><span></span></button>':'')+'</div>';
 const map=actual?(v.mapAllowed?'<div id="locationMap" class="loc-map" role="region" aria-label="最新位置地图"></div>':'<div class="loc-map loc-map-empty"><div><strong>最近位置</strong>'+button('加载地图','location-load-map','','secondary')+'</div></div>'):'<div class="loc-map loc-map-empty"><div>'+toolIcon('location')+'<strong>无位置信息</strong></div></div>';
 const meta=r.updatedAt?'<p class="loc-meta">最近位置更新时间：'+e(locTime(r.updatedAt))+(actual?'<br>精度约 '+Math.round(r.fix.accuracy)+' 米':'')+'</p>':'';
 const action='';
 const structure=info+peers+selected+map+action,existingMap=$('#locationMap');
 if(actual&&v.mapAllowed&&existingMap&&v.nonMapMarkup===structure&&v.map?.id===r.id){
   const oldMeta=host.querySelector('.loc-meta');
   if(oldMeta){if(meta)oldMeta.outerHTML=meta;else oldMeta.remove()}else if(meta)existingMap.insertAdjacentHTML('afterend',meta);
   locDrawMap(v,r);return;
 }
 v.nonMapMarkup=structure;
 host.innerHTML=info+peers+'<section class="card loc-card">'+selected+map+meta+action+'</section>';
 hydrate();if(actual&&v.mapAllowed)locDrawMap(v,r);
}
roleModules.location=async(ctx)=>{
 locationRouteGuard(true);
 const summary=modulePeek(locUrl(ctx).replace('/location?','/location/summary?'));const v={ctx,rows:summary?.sessions||[],selected:null,map:null,mapAllowed:localStorage.getItem('puppy_map_allowed_'+me.uid)==='yes',ready:false,error:'',pending:false,fetching:false,epoch:0,nativePaused:false,first:true,poll:null};
 locationView=v;
 shell(sub(ctx.title,button(icon('refresh'),'location-refresh','','iconbutton'))+'<div class="pagepad location-page" id="locationBody"><div class="card"><div class="sk-line sk-wide"></div><div class="sk-line sk-short"></div></div></div>');
 locDraw(v);v.poll=setInterval(()=>{if(!locScope(v)){locationRouteGuard();return}if(locVisible(v)){if(v.rows.some(r=>r.fix&&!locFresh(r.fix))){v.rows.forEach(r=>{if(r.fix&&!locFresh(r.fix))r.fix=null});locDraw(v)}void locRefresh(v)}},10000);
 await locRefresh(v)
};
roleWidgets.location=async(ctx,cached=false)=>{
 const path=locUrl(ctx).replace('/location?','/location/summary?'),data=cached?modulePeek(path):await api(path);if(!data)return '';
 if(ctx.t!==token||ctx.stamp!==serial)return '';
 const list=data.sessions||[],n=list.filter(r=>r.online).length;
 return '<p class="loc-widget">'+e(ctx.owner?(list.length?n+' / '+list.length+' 只小狗位置已更新':'暂无成员'):(list.some(r=>r.sharing)?(n?'共享中':'等待更新'):'未共享'))+'</p>';
};
roleModuleActions['location-refresh']=async()=>{if(locNative())await locRestoreAccount();if(locationView){const v=locationView;await locRefresh(v);const box=$('#locationMap');if(box&&locVisible(v)){box.dataset.mapGeometry='';locDrawMap(v,locSelected(v))}}};
roleModuleActions['location-peer']=async id=>{const v=locationView;if(locVisible(v)){v.selected=Number(id);v.map=null;locDraw(v)}};
roleModuleActions['location-start']=async()=>{if(locationView)await locStart(locationView)};
roleModuleActions['location-stop']=async()=>{if(locationView)await locStop(locationView)};
roleModuleActions['location-load-map']=async()=>{const v=locationView;if(!locVisible(v))return;const yes=await askConfirm('加载地图','加载时 OpenStreetMap 会收到地图的大致区域；精确位置标记留在本机。','加载地图');if(yes&&locVisible(v)){v.mapAllowed=true;localStorage.setItem('puppy_map_allowed_'+me.uid,'yes');locDraw(v)}};
roleModuleActions['location-zoom']=async id=>{const v=locationView,r=locVisible(v)&&locSelected(v);if(r&&v.map){v.map.z=locMapZoom(v.map.z+Number(id));locDrawMap(v,r)}};
roleModuleActions['location-center']=async()=>{const v=locationView,r=locVisible(v)&&locSelected(v);if(r&&locFresh(r.fix)){v.map={...locMapProjection(r.fix),z:13,id:r.id};locDrawMap(v,r)}};
// Android permission dialogs may pause the Activity. Keep the view alive but
// cancel the in-flight start and all active uploads; users can tap again after returning.
function locPauseView(v){
 if(!v)return;
 v.epoch++;v.rows=[];v.map=null;v.mapAllowed=false;v.ready=false;v.pending=false;v.fetching=false;v.error='';
 void locStopCollector(true);const h=$('#locationBody');if(h)h.innerHTML='<div class="card loc-empty">位置共享已暂停</div>';
}
function locationNativePause(){const v=locationView;if(locScope(v)){v.nativePaused=true;locPauseView(v)}else void locStopCollector(true)}
function locationNativeResume(){setTimeout(()=>void locRestoreAccount(),400);const v=locationView;if(locScope(v)){v.nativePaused=false;v.mapAllowed=localStorage.getItem('puppy_map_allowed_'+me.uid)==='yes';if(locVisible(v)){locDraw(v);void locRefresh(v)}}}
window.addEventListener('online',()=>void locRestoreAccount());
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden&&locNative())setTimeout(()=>void locRestoreAccount(),400);
 const v=locationView;if(!v)return;
 if(document.hidden)locPauseView(v);
 else if(locVisible(v)){v.mapAllowed=localStorage.getItem('puppy_map_allowed_'+me.uid)==='yes';locDraw(v);void locRefresh(v)}
});
window.addEventListener('pagehide',()=>{void locStopCollector(true)});
