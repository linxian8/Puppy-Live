// Chat list controls use server-scoped preferences for both DMs and groups.
const chatListUnread=p=>Math.max(Number(p.unread)||0,Number(p.marked_unread)||0);
const chatListOrder=rows=>rows.slice().sort((a,b)=>(Number(b.pinned_at)||0)-(Number(a.pinned_at)||0)||Number(b.created)-Number(a.created)||Number(!!a.group)-Number(!!b.group)||Number(a.group?a.owner:a.uid)-Number(b.group?b.owner:b.uid));
const chatListTrashIcon=()=>'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const chatListPinIcon=(sizeClass="chat-list-pin")=>'<svg class="'+sizeClass+'" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m16 3 5 5-3 2-1 4-3 3-3-3-6 6m6-6-4-4 3-3 4-1z" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function chatListAttributes(kind,p){
 return ' data-chat-list-kind="'+kind+'" data-chat-list-id="'+e(kind==='dm'?p.uid:p.owner)+'" data-chat-list-title="'+e(p.nickname||'聊天')+'" data-chat-list-pinned="'+(p.pinned_at?1:0)+'" data-chat-list-unread="'+(chatListUnread(p)?1:0)+'" aria-haspopup="dialog" aria-description="长按可打开会话菜单"';
}
function chatListBadge(p){
 if(Number(p.unread)>0)return '<span class="unread">'+Number(p.unread)+'</span>';
 return p.marked_unread?'<span class="chat-list-unread-dot" aria-label="标为未读"></span>':'';
}
function chatListName(p){return e(p.nickname)+(p.muted?' · 免打扰':'')+(p.pinned_at?chatListPinIcon():'')}
function chatListDmRow(p){
 return '<button class="listitem chat-row'+(p.pinned_at?' chat-list-pinned':'')+'"'+act('chat-open',p.uid)+chatListAttributes('dm',p)+'>'+av(p)+'<span class="summary"><strong>'+chatListName(p)+'</strong><small>'+e(p.img?'[图片]':p.body||'暂无消息')+'</small></span><span class="chat-time"><small>'+when(p.created)+'</small>'+chatListBadge(p)+'</span></button>';
}
function chatListNav(rows){
 const n=rows.filter(p=>!p.muted).reduce((a,p)=>a+chatListUnread(p),0)+(typeof systemMessageUnread==='function'?systemMessageUnread():0),node=document.querySelector('[data-act="tab"][data-id="chat"] .navlabel');
 if(node)node.textContent=n?'聊天 · '+n:'聊天';
}
let chatListPress=null,chatListSuppressUntil=0,chatListSuppressedKey='',chatListSuppressedPointer=null,chatListChanging=false;
const chatListKey=node=>node?.dataset.chatListKind+':'+node?.dataset.chatListId;
function chatListHolding(){return !!chatListPress||chatListChanging}
function chatListCancelPress(){if(chatListPress)clearTimeout(chatListPress.timer);chatListPress=null}
function chatListSuppress(node,pointer=null){chatListSuppressedKey=chatListKey(node);chatListSuppressedPointer=pointer;chatListSuppressUntil=Date.now()+700}
function chatListActiveView(){return screen==='main'&&tab==='chat'||screen==='strangers'}
function chatListNoteOpened(kind,id){
 const cache=kind==='dm'?reads:moduleReads,path=kind==='dm'?'/chats':'/groups',old=cache.get(path)?.data;
 if(!old?.some(p=>String(kind==='dm'?p.uid:p.owner)===String(id)&&chatListUnread(p)))return;
 cache.invalidate(k=>k===path);cache.put(path,old.map(p=>String(kind==='dm'?p.uid:p.owner)===String(id)?{...p,unread:0,marked_unread:0}:p));
 if(kind==='dm')window.strangerList=chatListOrder((cache.get(path)?.data||[]).filter(p=>!p.friend));
}
async function chatListMenu(row){
 if(!chatListActiveView()||activeDialog||chatListChanging||!row.isConnected)return;
 const t=token,stamp=serial,kind=row.dataset.chatListKind,id=row.dataset.chatListId,pinned=row.dataset.chatListPinned==='1',unread=row.dataset.chatListUnread==='1';
 if(!['dm','group'].includes(kind)||!/^\d+$/.test(id))return;
 chatListChanging=true;
 try{
  const action=await chooseAction(row.dataset.chatListTitle||'聊天',[
   {label:pinned?'取消置顶':'置顶',value:pinned?'unpin':'pin',iconMarkup:chatListPinIcon('ico')},
   {label:unread?'标为已读':'标为未读',icon:unread?'check':'inbox',value:unread?'read':'unread'},
   {label:'清空聊天记录',iconMarkup:chatListTrashIcon(),value:'clear',danger:true}
  ]);
  if(!action||stamp!==serial||t!==token||!chatListActiveView())return;
  if(action==='clear'&&(!await askConfirm('清空聊天记录？','仅清空你账号中这个会话的历史记录，其他成员不受影响。之后的新消息正常接收。','清空',true)||t!==token||stamp!==serial))return;
  const v=await api('/chat-list/'+kind+'/'+id,'POST',{action});
  if(t!==token)return;
  // Reuse the current visible cache for the first paint; bump the cache epoch
  // so a stale in-flight fetch cannot undo the committed action.
  const cache=kind==='dm'?reads:moduleReads,path=kind==='dm'?'/chats':'/groups';
  const old=cache.get(path)?.data;
  cache.invalidate(k=>k===path||action==='clear'&&(k==='/chats/'+id||k.startsWith('/system-messages')));
  if(action==='clear'){
   // Drop cached images and history, and remove stale system copies of
   // cleared tagged messages. In-flight cache generations cannot repopulate.
   reads.invalidate(k=>k==='/chats/'+id);
   moduleReads.invalidate(k=>k.startsWith('/system-messages')||(kind==='group'&&k==='/groups?includeLeft=1'));
   clearMedia();
  }
  if(Array.isArray(old))cache.put(path,chatListOrder(old.map(x=>String(kind==='dm'?x.uid:x.owner)===id?{...x,pinned_at:v.pinned_at,marked_unread:v.marked_unread,...(action==='read'||action==='clear'?{unread:0}:{}),...(action==='clear'?{cleared_after:v.cleared_after,cleared_at:v.cleared_at,...((Number(x.last_id)||0)<=v.cleared_after?{body:'',img:null,last_id:0,created:v.cleared_at}:{})}:{})}:x)));
  if(kind==='dm')window.strangerList=chatListOrder((reads.get('/chats')?.data||[]).filter(p=>!p.friend));
  chatListNav([...(reads.get('/chats')?.data||[]),...(modulePeek('/groups')||[])]);
  if(stamp!==serial||!chatListActiveView())return;
  const y=scrollY;await render();scrollTo(0,y);
  toast({pin:'已置顶',unpin:'已取消置顶',read:'已标为已读',unread:'已标为未读',clear:'已清空聊天记录'}[action]);
 }catch(ex){if(t===token&&stamp===serial)toast(ex.status===404?'会话操作暂不可用，请更新后重试':(ex.message||'操作未完成，请重试'))}
 finally{chatListChanging=false}
}
function chatListInstall(){
 const find=ev=>ev.target?.closest?.('[data-chat-list-kind]');
 document.addEventListener('pointerdown',ev=>{
  if(ev.button!==0||ev.isPrimary===false||!chatListActiveView()||activeDialog)return;
  const row=find(ev);if(!row)return;
  chatListCancelPress();clearTimeout(refreshTimer);
  const press={row,id:ev.pointerId,x:ev.clientX,y:ev.clientY,t:token,stamp:serial,timer:null};
  chatListPress=press;
  press.timer=setTimeout(()=>{
   if(chatListPress!==press||token!==press.t||serial!==press.stamp||!row.isConnected)return;
   chatListSuppress(row,press.id);void chatListMenu(row);chatListPress=null;
  },520);
 },{passive:true});
 document.addEventListener('pointermove',ev=>{
  const p=chatListPress;if(p&&p.id===ev.pointerId&&Math.hypot(ev.clientX-p.x,ev.clientY-p.y)>10)chatListCancelPress();
 },{passive:true});
 for(const name of ['pointerup','pointercancel'])document.addEventListener(name,ev=>{
  if(chatListPress?.id===ev.pointerId)chatListCancelPress();
  // Some WebViews synthesize a click after release, even once the context
  // sheet appears. Keep suppression keyed to that row briefly.
  if(chatListSuppressedPointer===ev.pointerId){chatListSuppressUntil=Date.now()+700;chatListSuppressedPointer=null}
 },{passive:true});
 document.addEventListener('contextmenu',ev=>{
  const row=find(ev);if(!row||!chatListActiveView())return;ev.preventDefault();
  chatListCancelPress();chatListSuppress(row);void chatListMenu(row);
 });
 document.addEventListener('click',ev=>{
  const row=find(ev);if(!row)return;
  if(chatListKey(row)===chatListSuppressedKey&&(chatListSuppressedPointer!==null||Date.now()<chatListSuppressUntil)){ev.preventDefault();ev.stopImmediatePropagation();chatListSuppressUntil=0;chatListSuppressedPointer=null}
 },true);
 document.addEventListener('keydown',ev=>{
  const row=find(ev);if(row&&chatListActiveView()&&(ev.key==='ContextMenu'||ev.shiftKey&&ev.key==='F10')){ev.preventDefault();void chatListMenu(row)}
 });
 window.addEventListener('blur',chatListCancelPress);
}

function chatListHeading(){return '<div class="listlabel chat-list-heading"><span>消息</span>'+button(icon('check')+'<span>全部会话已读</span>','chat-list-read-all','','chat-list-read-all')+'</div>'}
async function chatListReadAll(){
 const stamp=serial,t=token;
 if(chatListChanging||screen!=='main'||tab!=='chat')return;
 chatListChanging=true;
 try {
  await api('/chat-list/read-all','POST');
  if(t!==token)return;
  for(const [cache,path] of [[reads,'/chats'],[moduleReads,'/groups']]){
   const old=cache.get(path)?.data;cache.invalidate(k=>k===path);
   if(Array.isArray(old))cache.put(path,old.map(x=>({...x,unread:0,marked_unread:0})));
  }
  window.strangerList=chatListOrder((reads.get('/chats')?.data||[]).filter(x=>!x.friend));
  chatListNav([...(reads.get('/chats')?.data||[]),...(modulePeek('/groups')||[])]);
  if(stamp===serial&&screen==='main'&&tab==='chat'){const y=scrollY;await render();scrollTo(0,y);toast('全部会话已读')}
 }catch(ex){if(t===token&&stamp===serial)toast(ex.message||'操作失败，请稍后重试')}finally{chatListChanging=false}
}
roleModuleActions['chat-list-read-all']=chatListReadAll;
