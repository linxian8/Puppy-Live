/* Coyote panel: local appearance and existing read-only device data. No device output adapter. */
const coyoteDisplayPatterns=[
 {id:'smooth',name:'舒缓',path:'M0 34 Q20 6 40 34T80 34T120 34T160 34T200 34'},
 {id:'ripple',name:'涟漪',path:'M0 34 Q12 14 24 34T48 34T72 34T96 34T120 34T144 34T168 34T192 34L200 34'},
 {id:'rise',name:'渐进',path:'M0 45 Q30 44 50 34T90 23T125 9 Q147 48 170 31 T200 34'},
 {id:'rhythm',name:'节奏',path:'M0 38H14L24 12 35 48 45 34H62L72 12 83 48 93 34H110L120 12 131 48 141 34H158L168 12 179 48 189 34H200'}
];
const coyotePanelKey=(ctx,id)=>'social_coyote_panel_v1_'+me.uid+'_'+ctx.identity+'_'+(id||'local');
function coyotePreferences(ctx,id){
 try{const raw=JSON.parse(localStorage.getItem(coyotePanelKey(ctx,id))||'{}');
   const check=x=>coyoteDisplayPatterns.some(p=>p.id===x)?x:'smooth';
   return {A:check(raw.A),B:check(raw.B)};
 }catch{return {A:'smooth',B:'smooth'}}
}
function coyoteSavePreferences(ctx,id,prefs){
 if(deviceAlive(ctx))localStorage.setItem(coyotePanelKey(ctx,id),JSON.stringify(prefs));
}
function coyotePanelModel(card,ctx){
 return {label:'郊狼 3.0', deviceId:card?.id||card?.device_id||null,
  battery:Number.isInteger(card?.battery)?card.battery:null,measuredAt:Number.isSafeInteger(card?.measured_at)?card.measured_at:null,
  connected:typeof deviceConnection==='function'&&deviceConnection(card)==='connected', connectionState:typeof deviceConnection==='function'?deviceConnection(card):'unknown',nativeKey:card?.nativeKey||'',liveOutputAvailable:false, shared:!!card&&(ctx.owner||deviceShares.some(x=>x.device_id===(card.id||card.device_id))),
  channels:{A:{current:null,limit:null},B:{current:null,limit:null}}};
}
function coyoteWaveSvg(p){return '<svg viewBox="0 0 200 62" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="coyoteColor" x1="0" x2="1"><stop stop-color="#ce7953"/><stop offset="1" stop-color="#8579c7"/></linearGradient></defs><path class="wave-grid" d="M0 12H200M0 34H200M0 56H200M0 0V62M50 0V62M100 0V62M150 0V62M200 0V62"/><path class="wave-curve" d="'+p.path+'"/></svg>'}
function coyotePanelMarkup(m,prefs){
 const readBattery=m.battery===null?'—':m.battery+'%';
 return '<header class="coyote-head"><div><h2 id="modal-title">郊狼 3.0</h2><span class="coyote-sub">设备面板</span></div><button class="modal-close" type="button" aria-label="关闭">'+icon('close')+'</button></header>'+
 '<section class="coyote-hero"><span class="coyote-hardware" aria-hidden="true"><svg viewBox="0 0 76 105"><rect x="17" y="6" width="42" height="93" rx="12" fill="#34333a" stroke="#797783" stroke-width="2"/><rect x="24" y="14" width="28" height="10" rx="4" fill="#5b5964"/><circle cx="38" cy="47" r="16" fill="#25242b" stroke="#aa9bb0"/><circle cx="38" cy="47" r="8" fill="#4d485b"/><rect x="27" y="72" width="8" height="11" rx="3" fill="#b4a6bc"/><rect x="41" y="72" width="8" height="11" rx="3" fill="#b4a6bc"/></svg></span>'+
 '<div class="coyote-hero-info"><div class="coyote-state" data-device-key="'+e(m.nativeKey)+'" data-state="'+e(m.connectionState)+'"><i></i><span>'+(m.connected?'蓝牙已连接':m.connectionState==='disconnected'?'蓝牙未连接':'蓝牙状态未知')+'</span></div><div class="coyote-metrics"><div><small>电量</small><strong>'+e(readBattery)+'</strong></div><div><small>共享</small><strong>'+ (m.shared?'已共享':'未共享')+'</strong></div></div><small class="coyote-last">'+(m.measuredAt?'电量 · '+e(when(m.measuredAt)):'尚无电量记录')+'</small></div></section>'+
 '<div class="coyote-section-title"><h3>双通道</h3><span>独立设置</span></div><div class="coyote-channels">'+['A','B'].map(k=>{
 const p=coyoteDisplayPatterns.find(x=>x.id===prefs[k]);
 return '<section class="coyote-channel coyote-channel-'+k.toLowerCase()+'"><div class="coyote-channel-title"><b>'+k+'</b><span>通道 '+k+'</span></div><div class="coyote-ring"><div><small>当前强度</small><strong>—</strong></div></div><div class="coyote-step"><button disabled aria-label="'+k+' 通道降低强度">−</button><button disabled aria-label="'+k+' 通道增加强度">+</button></div><div class="coyote-limit"><span>强度上限</span><b>—</b></div><button class="coyote-wave-select" data-coyote-wave="'+k+'"><span>波形</span><strong>'+e(p.name)+'</strong>'+icon('chevron')+'</button></section>'}).join('')+'</div>'+
 '<div class="coyote-section-title"><h3>波形库</h3><button class="coyote-text" data-coyote-edit="A">编辑波形</button></div><section class="coyote-wave-card"><div class="coyote-wave-tabs" role="group" aria-label="波形通道"><button data-coyote-tab="A" aria-pressed="true">A 通道</button><button data-coyote-tab="B" aria-pressed="false">B 通道</button></div><div id="coyoteWaveDrawing">'+coyoteWaveSvg(coyoteDisplayPatterns.find(x=>x.id===prefs.A))+'</div><div class="coyote-patterns">'+coyoteDisplayPatterns.map(p=>'<button data-coyote-pattern="'+p.id+'" aria-pressed="'+(p.id===prefs.A)+'">'+e(p.name)+'</button>').join('')+'</div></section>'+
 '<div class="coyote-section-title"><h3>播放控制</h3></div><section class="coyote-play"><button disabled class="primary"><span aria-hidden="true">▶</span> 开始</button><button disabled class="secondary"><span aria-hidden="true">■</span> 停止</button><button disabled class="secondary">清除</button></section>'+
 '<div class="coyote-section-title"><h3>设备管理</h3></div><section class="coyote-tools"><button class="secondary" data-coyote-close>返回设备管理 '+icon('chevron')+'</button></section>';
}
function coyoteOpenPanel(ctx,id){
 if(!ctx||!deviceAlive(ctx))return;
 const card=typeof deviceFind==='function'?deviceFind(ctx,id):null;
 if(!card||card.kind!=='dglab')return;
 const m=coyotePanelModel(card,ctx),prefs=coyotePreferences(ctx,id);
 closeDialog();
 const layer=document.createElement('div');layer.className='app-modal coyote-modal is-dialog';
 layer.innerHTML='<button type="button" class="modal-shade" aria-label="关闭"></button><section class="modal-panel coyote-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title">'+coyotePanelMarkup(m,prefs)+'</section>';
 const focus=document.activeElement;activeDialog={layer,resolve:()=>{},focus};root.inert=true;root.setAttribute('aria-hidden','true');document.body.append(layer);
 let selected='A';const find=p=>coyoteDisplayPatterns.find(x=>x.id===p);
 const refresh=()=>{
  if(!deviceAlive(ctx)){closeDialog();return}
  layer.querySelector('#coyoteWaveDrawing').innerHTML=coyoteWaveSvg(find(prefs[selected]));
  for(const b of layer.querySelectorAll('[data-coyote-tab]'))b.setAttribute('aria-pressed',String(b.dataset.coyoteTab===selected));
  for(const b of layer.querySelectorAll('[data-coyote-pattern]'))b.setAttribute('aria-pressed',String(b.dataset.coyotePattern===prefs[selected]));
  for(const b of layer.querySelectorAll('[data-coyote-wave]'))b.querySelector('strong').textContent=find(prefs[b.dataset.coyoteWave]).name;
 };
 const showWaves=k=>{selected=k;refresh();layer.querySelector('.coyote-wave-card').scrollIntoView({block:'nearest',behavior:'smooth'})};
 layer.querySelector('.modal-shade').onclick=()=>closeDialog();
 layer.querySelector('.modal-close').onclick=()=>closeDialog();
 layer.querySelector('[data-coyote-close]').onclick=()=>closeDialog();
 for(const b of layer.querySelectorAll('[data-coyote-tab]'))b.onclick=()=>{selected=b.dataset.coyoteTab;refresh()};
 for(const b of layer.querySelectorAll('[data-coyote-wave]'))b.onclick=()=>showWaves(b.dataset.coyoteWave);
 layer.querySelector('[data-coyote-edit]').onclick=()=>showWaves(selected);
 for(const b of layer.querySelectorAll('[data-coyote-pattern]'))b.onclick=()=>{if(!deviceAlive(ctx))return closeDialog();prefs[selected]=b.dataset.coyotePattern;coyoteSavePreferences(ctx,id,prefs);refresh()};
 layer.querySelector('.modal-close').focus({preventScroll:true});
}
roleModuleActions['coyote-panel']=id=>coyoteOpenPanel(deviceCtx,id||null);
