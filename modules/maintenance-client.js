// App maintenance dialogs, version check and private user feedback.
const maintenanceChecked=new Map(),maintenanceInFlight=new Set(),maintenancePending=new Map(),maintenanceRetryTimers=new Map(),maintenancePromptedVersion=new Map(),maintenanceAnnouncementRequests=new Map();
const maintenanceInterval=5*60*1000;
function maintenanceVersion(){
 const match=navigator.userAgent.match(/YourPuppySocial\/(\d+)/);
 return match?Number(match[1]):null
}
const maintenanceAnnouncementPath=()=>'/announcements'+(maintenanceVersion()!==null?'?version='+encodeURIComponent(maintenanceVersion()):'');
const maintenanceNoticeKey=(id)=>'puppy_maintenance_v1_'+id;
function maintenanceRead(id){
 try{const x=JSON.parse(localStorage.getItem(maintenanceNoticeKey(id))||'{}');return {seen:Array.isArray(x.seen)?x.seen.filter(v=>typeof v==='string').slice(0,100):[],skipVersion:Number.isInteger(x.skipVersion)?x.skipVersion:0}}catch{return {seen:[],skipVersion:0}}
}
function maintenanceWrite(id,x){try{localStorage.setItem(maintenanceNoticeKey(id),JSON.stringify({seen:[...new Set(x.seen)].slice(0,100),skipVersion:x.skipVersion||0}))}catch{}}
const maintenanceFingerprint=a=>String(a.id)+':'+String(a.updated||a.created||0);
function maintenanceRows(raw){return (Array.isArray(raw)?raw:[]).filter(a=>a&&a.id!==undefined&&typeof a.title==='string'&&typeof a.body==='string').sort((a,b)=>Number(b.updated||b.created||0)-Number(a.updated||a.created||0))}
const maintenanceMessage=rows=>rows.map(a=>a.title+'\n'+a.body).join('\n\n────────\n\n');
const maintenanceCacheKey=id=>'puppy_announcement_cache_v1_'+id+'_'+(maintenanceVersion()??'web');
function maintenanceCachedRows(id){
 try{const raw=JSON.parse(localStorage.getItem(maintenanceCacheKey(id))||'null');return raw&&Array.isArray(raw.rows)?maintenanceRows(raw.rows):null}catch{return null}
}
function maintenanceCacheRows(id,rows){try{localStorage.setItem(maintenanceCacheKey(id),JSON.stringify({updated:Date.now(),rows:rows.slice(0,30)}))}catch{}}
function maintenanceFetchAnnouncements(){
 const t=token,id=me?.uid,path=maintenanceAnnouncementPath(),key=t+'|'+path;
 if(maintenanceAnnouncementRequests.has(key))return maintenanceAnnouncementRequests.get(key);
 const promise=api(path).then(raw=>{const rows=maintenanceRows(raw);if(t===token&&id===me?.uid)maintenanceCacheRows(id,rows);return rows}).finally(()=>maintenanceAnnouncementRequests.delete(key));
 maintenanceAnnouncementRequests.set(key,promise);return promise
}

function maintenanceSafeDownload(version){return version?.available&&typeof version.url==='string'&&/^\/download(?:\?v=\d+)?$/.test(version.url)&&Number.isInteger(version.versionCode)}
function maintenanceDialog(opts){const promise=appDialog(opts);document.querySelector('.app-modal')?.classList.add('maintenance-dialog');return promise}
function maintenanceDownload(version){if(maintenanceSafeDownload(version))location.href=version.url;else toast('安装包暂不可用，请稍后重试')}
async function maintenanceManualUpdate(){
 const t=token;
 try{
  toast('正在检查更新…');
  const [version,raw]=await Promise.all([api('/version'),maintenanceFetchAnnouncements().catch(()=>[])]);
  if(t!==token)return;
  const current=maintenanceVersion(),newer=maintenanceSafeDownload(version)&&(current===null||version.versionCode>current);
  if(!newer){toast('当前版本已是最新');return}
  const messages=maintenanceRows(raw).filter(a=>a.type==='update');
  const copy=String(version.versionName||('Social.'+version.versionCode))+' 已上线，更新保留账号和数据。'+(messages.length?'\n\n'+maintenanceMessage(messages):'');
  const choice=await maintenanceDialog({title:current===null?'Android 最新版本':'发现新版本',message:copy,choices:[{label:'立即下载',value:'download',primary:true}],cancel:'稍后'});
  if(choice==='download'&&t===token)maintenanceDownload(version)
 }catch(ex){if(t===token)toast(ex.message||'检查更新失败')}
}
async function maintenanceViewAnnouncements(){
 const t=token,id=me.uid,cached=maintenanceCachedRows(id);
 let displayed=cached||[];
 const text=rows=>rows.length?maintenanceMessage(rows):'暂无公告。';
 const promise=maintenanceDialog({title:'应用公告',message:cached!==null?text(cached)+'\n\n正在更新…':'正在更新公告…',cancel:'关闭'});
 const layer=activeDialog?.layer;
 void maintenanceFetchAnnouncements().then(rows=>{
  if(t!==token||activeDialog?.layer!==layer)return;displayed=rows;const body=layer.querySelector('.modal-message');if(body)body.textContent=text(rows)
 }).catch(()=>{
  if(t!==token||activeDialog?.layer!==layer)return;const body=layer.querySelector('.modal-message');if(body)body.textContent=cached!==null?text(cached)+'\n\n暂未更新，显示上次公告。':'暂时无法查看公告，请稍后重试。'
 });
 await promise;
 if(t===token&&id===me?.uid&&displayed.length){const state=maintenanceRead(id);state.seen=[...displayed.filter(a=>a.popup).map(maintenanceFingerprint),...state.seen];maintenanceWrite(id,state)}
}
function maintenanceRetry(t){
 if(maintenanceRetryTimers.has(t))return;
 maintenanceRetryTimers.set(t,setTimeout(()=>{maintenanceRetryTimers.delete(t);if(t===token&&screen==='main'&&!document.hidden)maintenanceStartup()},1800))
}
// Called on initial login, foreground resume and main-screen entry. A recheck
// after five minutes finds newly published announcements while preserving user
// choices and avoiding repeated prompts for the same release this session.
function maintenanceStartup(){
 if(!token||!me||maintenanceInFlight.has(token)||document.hidden||screen!=='main')return;
 const t=token,id=me.uid,last=maintenanceChecked.get(t)||0,pending=maintenancePending.get(t);
 if(!pending&&Date.now()-last<maintenanceInterval)return;
 if(activeDialog){maintenanceRetry(t);return}
 maintenanceInFlight.add(t);
 const stillHere=()=>t===token&&me?.uid===id;
 const run=async()=>{
  try{
   if(!stillHere())return;
   if(activeDialog||document.hidden||screen!=='main'){if(screen==='main')maintenanceRetry(t);return}
   let data=maintenancePending.get(t);
   if(!data||Date.now()-data.at>=maintenanceInterval){
    const [raw,version]=await Promise.all([maintenanceFetchAnnouncements().catch(()=>null),maintenanceVersion()===null?Promise.resolve(null):api('/version').catch(()=>null)]);
    if(!stillHere())return;
    if(raw===null&&version===null){maintenanceChecked.set(t,Date.now()-4*60*1000);return}
    data={raw,version,at:Date.now()};maintenanceChecked.set(t,data.at)
   }
   const {raw,version}=data,state=maintenanceRead(id),current=maintenanceVersion();
   const rows=maintenanceRows(raw).filter(a=>a.popup&&!state.seen.includes(maintenanceFingerprint(a))).slice(0,5);
   const hasUpdate=current!==null&&maintenanceSafeDownload(version)&&version.versionCode>current&&state.skipVersion!==version.versionCode&&maintenancePromptedVersion.get(t)!==version.versionCode;
   if(!rows.length&&!hasUpdate){maintenancePending.delete(t);return}
   // Never replace a registration or another user-initiated dialog. Keep the
   // verified result temporarily, then reuse it when the main screen is idle.
   if(activeDialog||document.hidden||screen!=='main'){maintenancePending.set(t,data);if(screen==='main')maintenanceRetry(t);return}
   maintenancePending.delete(t);if(hasUpdate)maintenancePromptedVersion.set(t,version.versionCode);
   const copy=(hasUpdate?String(version.versionName||('Social.'+version.versionCode))+' 已上线，更新保留账号和数据。':'')+(rows.length?(hasUpdate?'\n\n':'')+maintenanceMessage(rows):'');
   const choices=hasUpdate?[{label:'立即更新',value:'download',primary:true},{label:'本次不再提醒',value:'skip'}]:[];
   const choice=await maintenanceDialog({title:hasUpdate?'发现新版本':'应用公告',message:copy,choices,cancel:hasUpdate?'稍后':'关闭'});
   if(!stillHere())return;
   state.seen=[...rows.map(maintenanceFingerprint),...state.seen];if(choice==='skip'&&hasUpdate)state.skipVersion=version.versionCode;
   maintenanceWrite(id,state);
   if(choice==='download'&&hasUpdate)maintenanceDownload(version)
  }finally{maintenanceInFlight.delete(t)}
 };
 setTimeout(()=>void run().catch(()=>{}),700)
}
function maintenanceFeedbackPage(){
 const t=token,stamp=serial;
 shell(sub('意见反馈')+'<div class="pagepad maintenance-feedback"><section class="card feedback-card"><h2>想对 Puppy Live 说些什么？</h2><p class="muted">可以告诉我们遇到的问题、体验建议或想要的新功能。反馈仅供运营团队查看。</p><form id="maintenanceFeedbackForm"><label for="maintenanceFeedbackBody">反馈内容</label><textarea id="maintenanceFeedbackBody" name="body" maxlength="2000" rows="7" placeholder="请描述你的问题或建议…" required></textarea><div class="feedback-count" id="maintenanceFeedbackCount">0 / 2000</div><button type="submit" class="primary fullbutton" disabled>提交反馈</button><div id="maintenanceFeedbackStatus" aria-live="polite" role="status"></div></form></section></div>');
 const form=$('#maintenanceFeedbackForm'),field=$('#maintenanceFeedbackBody'),counter=$('#maintenanceFeedbackCount'),button=form.querySelector('button'),status=$('#maintenanceFeedbackStatus');
 const sync=()=>{counter.textContent=field.value.length+' / 2000';button.disabled=!field.value.trim()};
 field.oninput=sync;
 form.onsubmit=async ev=>{
  ev.preventDefault();const value=field.value.trim();if(!value||button.disabled)return;
  button.disabled=true;button.textContent='正在提交…';status.textContent='';
  try{await api('/feedback','POST',{body:value});if(t!==token||stamp!==serial)return;field.value='';button.textContent='提交反馈';sync();status.textContent='反馈已提交，感谢你的建议！';toast('反馈已提交')}
  catch(ex){if(t===token&&stamp===serial){status.textContent=ex.message||'提交失败，请稍后重试';button.textContent='提交反馈';sync()}}
 }
}
roleModuleActions['feedback']=()=>go('feedback');
roleModuleActions['announcements']=maintenanceViewAnnouncements;
roleModuleActions['update']=maintenanceManualUpdate;
