// Optional local Android system reminders; the independent per-user job never needs GMS.
let notificationPending=null,notificationRouteBusy=false;
function notificationBridge(){return window.PuppyNotifications||null}
function notificationEnabled(){try{return !!(me&&notificationBridge()?.enabled(me.uid))}catch{return false}}
function notificationSettingsMarkup(){return !notificationBridge()?'': '<label class="settingsrow"><span>后台系统通知</span><input type="checkbox" class="switch" id="nativeAlerts" '+(notificationEnabled()?'checked':'')+'></label><p class="notification-settings-note">后台定期接收通知，省电设置可能影响到达时间。</p>'}
function notificationSyncSetting(){const field=$('#nativeAlerts');if(field)field.checked=notificationEnabled()}
function notificationSuspend(){notificationPending=null;try{notificationBridge()?.suspend()}catch{}}
function notificationActivate(){const n=notificationBridge();if(!me||!token||!n)return;try{if((typeof n.preferred==="function"?n.preferred(me.uid):notificationEnabled())&&n.systemAllowed()&&me.alerts!==0&&me.alerts!==false)n.configure(me.uid,token,true);else n.suspend();notificationSyncSetting()}catch{notificationSyncSetting()}}
function notificationSetEnabled(value){const n=notificationBridge();if(!me||!token||!n)return;const t=token,uid=me.uid;if(!value){notificationPending=null;try{n.configure(uid,t,false)}catch{}notificationSyncSetting();toast('已关闭后台系统通知');return}
 if(me.alerts===0||me.alerts===false){notificationSyncSetting();toast('请先开启消息提醒');return}
 try{if(!n.systemAllowed()){notificationPending={uid,t};n.requestPermission();notificationSyncSetting();toast('请在系统中允许通知');return}
 if(n.configure(uid,t,true)){toast('已开启后台系统通知')}else toast('后台通知暂不可用');notificationSyncSetting()}catch{notificationSyncSetting();toast('后台通知暂不可用')}
}
function notificationPermissionChanged(){const p=notificationPending;notificationPending=null;if(!p||!me||p.uid!==me.uid||p.t!==token)return;if(notificationBridge()?.systemAllowed())notificationSetEnabled(true);else{notificationSyncSetting();toast('可在系统设置中开启应用通知')}}
async function notificationResume(){
 if(typeof maintenanceStartup==='function')maintenanceStartup();
 const n=notificationBridge();if(!n||!me||!token||addingAccount||switching||notificationRouteBusy)return;
 if(notificationPending){const p=notificationPending;if(p.uid===me.uid&&p.t===token&&n.systemAllowed()){notificationPending=null;notificationSetEnabled(true)}}
 notificationActivate();
 let route='';try{route=n.consumeRoute(me.uid)}catch{}
 if(!route)return;
 notificationRouteBusy=true;const t=token,uid=me.uid;
 try{
  if(['chat','group','contract','relationship'].includes(route)){closeDialog();screen='main';tab='chat';stack=[];profileTab='posts';scrollTo(0,0);await render()}
  else if(route==='friend'){closeDialog();return go('people',uid+':new')}
  else if(route==='task'){const data=homeSnapshot||await api('/relationships');if(t!==token||uid!==me?.uid)return;const opts=identityOptions(data);let identity=opts.find(x=>x.value===wantIdentity()&&x.value!=='personal')?.value||opts.find(x=>x.value!=='personal')?.value;if(identity){closeDialog();return go('role-tool','task|'+identity)}closeDialog();screen='main';tab='home';stack=[];await render()}
 }catch{}finally{notificationRouteBusy=false}
}
