// Account-scoped system inbox. Device push preferences remain separate.
const systemMessagePath=()=>'/system-messages'+(maintenanceVersion()!==null?'?version='+encodeURIComponent(maintenanceVersion()):'');
const systemBell=()=>'<svg class="ico" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 6-3 6-3 8h18c0-2-3-2-3-8Zm-8 11a2.1 2.1 0 0 0 4 0" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const systemKindIcon=k=>k==='friend'?icon('friends'):k==='relationship'?icon('heart'):k==='contract'?icon('social'):k==='task'?icon('check'):systemBell();
const systemMessageCached=()=>modulePeek(systemMessagePath());
const systemMessageUnread=()=>Number(systemMessageCached()?.unread||0);
function systemMessageBadge(n){return n?'<span class="unread">'+(n>99?'99+':n)+'</span>':''}
function systemMessageEntry(){return '<button type="button" class="listitem inbox-row inbox-shortcut system-inbox-entry"'+act('system-messages')+'><span class="inbox-icon">'+systemBell()+'</span><strong>系统消息</strong><span id="systemInboxBadge">'+systemMessageBadge(systemMessageUnread())+'</span></button>'}
async function systemMessageRefreshEntry(stamp=serial,t=token){
 try{
  const hit=moduleReads.get(systemMessagePath());const result=hit&&Date.now()-hit.at<30000?hit.data:await api(systemMessagePath());if(t!==token||stamp!==serial||screen!=='main'||tab!=='chat')return;
  const b=$('#systemInboxBadge');if(b)b.innerHTML=systemMessageBadge(result.unread);
  chatListNav([...(reads.get('/chats')?.data||[]),...(modulePeek('/groups')||[])]);
 }catch{}
}
let systemMessageChanging=false;
function systemMessageRows(data){
 if(!data?.rows?.length)return empty('暂无系统消息');
 return data.rows.map(x=>'<article class="card system-message-row'+(x.unread?' system-unread':'')+'"><button class="system-message-main"'+act('system-message-open',x.key)+'><span class="system-message-icon '+e(x.kind)+'">'+systemKindIcon(x.kind)+'</span><span class="system-message-content"><span class="system-message-title"><strong>'+e(x.title)+'</strong>'+(x.unread?'<i class="chat-list-unread-dot" aria-label="未读"></i>':'')+'</span><small class="system-message-body">'+e(x.body)+'</small><small class="system-message-date">'+e(when(x.created))+'</small></span>'+icon('chevron')+'</button><button class="system-message-toggle"'+act('system-message-toggle',x.key)+'>'+e(x.unread?'标为已读':'标为未读')+'</button></article>').join('');
}
function systemMessageDraw(data){
 const panel=$('#systemMessageRows');if(panel)panel.innerHTML=systemMessageRows(data);
 const summary=$('#systemMessageSummary');if(summary)summary.textContent=data.unread?data.unread+' 条未读':'全部已读';
 const all=$('#systemMessageAll');if(all)all.disabled=!data.unread;
}
async function systemMessagePage(){
 const stamp=serial,t=token,cached=systemMessageCached();
 shell(sub('系统消息')+'<div class="pagepad system-messages-page"><div class="system-inbox-toolbar"><span id="systemMessageSummary">'+(cached?(cached.unread?cached.unread+' 条未读':'全部已读'):'')+'</span><button type="button" id="systemMessageAll" class="system-inbox-all"'+act('system-messages-all-read')+(cached?.unread?'':' disabled')+'>'+icon('check')+'全部已读</button></div><div id="systemMessageRows">'+(cached?systemMessageRows(cached):'<div class="loading-skeleton" role="status" aria-label="正在加载系统消息"><div class="sk-card"><div class="sk-line sk-wide"></div><div class="sk-line sk-short"></div></div></div>')+'</div></div>');
 try{const data=await api(systemMessagePath());if(stamp===serial&&t===token)systemMessageDraw(data)}
 catch(ex){if(stamp===serial&&t===token){if(!cached||[401,403,404].includes(ex.status))$('#systemMessageRows').innerHTML=empty('暂时无法加载系统消息',ex.message);else toast('暂未更新系统消息')}}
}
async function systemMessageChange(action,key=''){
 if(systemMessageChanging||screen!=='system-messages')return;
 const t=token,stamp=serial,path=systemMessagePath(),cached=systemMessageCached();
 systemMessageChanging=true;
 try{
  // Invalidate at both sides of the write to prevent stale fetch batches from
  // undoing the read marker.
  moduleReads.invalidate(k=>k.startsWith('/system-messages'));
  await api(path,'POST',{action,key});
  if(t!==token)return;
  moduleReads.invalidate(k=>k.startsWith('/system-messages'));
  if(cached){
   const updated=cached.rows.map(row=>action==='all-read'||row.key===key?{...row,unread:action==='unread'?1:0}:row);
   const old=cached.rows.find(row=>row.key===key);
   const unread=action==='all-read'?0:Math.max(0,cached.unread+(action==='unread'?1-Number(old?.unread||0):-Number(old?.unread||0)));
   moduleReads.put(path,{rows:updated,unread});
   if(stamp===serial&&screen==='system-messages')systemMessageDraw({rows:updated,unread});
  }
  const data=await api(path);if(t!==token)return;
  if(stamp===serial&&screen==='system-messages')systemMessageDraw(data);
  chatListNav([...(reads.get('/chats')?.data||[]),...(modulePeek('/groups')||[])]);
  if(action==='all-read'&&stamp===serial)toast('系统消息已全部标为已读');
  return true;
 }catch(ex){
  if(t===token&&stamp===serial){toast(ex.message||'暂未完成，请重试');void api(path).then(data=>{if(stamp===serial&&t===token)systemMessageDraw(data)}).catch(()=>{})}
  return false;
 }finally{systemMessageChanging=false}
}
roleModuleActions['system-messages']=()=>go('system-messages');
roleModuleActions['system-messages-all-read']=()=>systemMessageChange('all-read');
roleModuleActions['system-message-toggle']=key=>{const item=systemMessageCached()?.rows.find(x=>x.key===key);if(item)return systemMessageChange(item.unread?'read':'unread',key)};
roleModuleActions['system-message-open']=async key=>{
 const stamp=serial,t=token,item=systemMessageCached()?.rows.find(x=>x.key===key);
 if(!item||systemMessageChanging)return;
 // Revalidate each open against server authorization, even if already read.
 if(!await systemMessageChange('read',key)||stamp!==serial||t!==token)return;
 if(!systemMessageCached()?.rows.some(x=>x.key===key)){toast('系统消息暂不可见');return}
 if(item.route==='friend-requests')return go('people',me.uid+':new');
 if(['profile','rel-proposal','rel-detail','contract-chat'].includes(item.route))return go(item.route,item.target);
 if(item.route==='task'){
  const data=await api('/relationships');if(stamp!==serial||t!==token)return;
  if(!identityOptions(data).some(x=>x.value===item.target)){toast('任务暂不可见');return}
  homeSnapshot=data;return go('role-tool','task|'+item.target);
 }
 if(item.route==='announcement'){
  const verified=systemMessageCached()?.rows.find(x=>x.key===key);if(!verified)return;
  await appDialog({title:verified.title,message:verified.body,cancel:'关闭'});
 }
};
