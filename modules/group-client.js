// The default group is independent of role choice; group messages are refreshed from the server.
let groupListFingerprint='',groupListScope='';
const groupChatPath=id=>'/groups/'+encodeURIComponent(id);
const groupAvatar=()=>'<span class="avatar group-avatar">'+icon('group')+'</span>';
function groupRow(g){
 const summary=g.body||(g.member_count+' 位成员');
 return '<button class="listitem chat-row group-chat-row'+(g.pinned_at?' chat-list-pinned':'')+'"'+act('group-open',g.owner)+chatListAttributes('group',g)+'>'+groupAvatar()+'<span class="summary"><strong>'+chatListName(g)+'</strong><small>'+e(summary)+'</small></span><span class="chat-time"><small>'+when(g.created)+'</small>'+chatListBadge(g)+'</span></button>';
}
async function groupList(){try{return await api('/groups')}catch(ex){return [401,403,404,410].includes(ex.status)?[]:(modulePeek('/groups')||[])}}
function groupFingerprint(groups){return JSON.stringify(groups.map(g=>[g.owner,g.nickname,g.created,g.unread,g.muted,g.member_count,g.pinned_at||0,g.marked_unread||0,g.last_id||0,g.cleared_after||0]))}
function groupListMark(groups){groupListScope=cacheScope();groupListFingerprint=groupFingerprint(groups)}
function groupListChanged(groups){return groupListScope!==cacheScope()||groupListFingerprint!==groupFingerprint(groups)}
function groupBubbles(messages){
 return messages.map(m=>'<div data-chat-message-id="'+e(m.id)+'" class="bubbleline '+(m.src===me.uid?'mine':'')+'">'+(m.src!==me.uid?chatAvatar(m,m.src):'')+'<div class="group-bubble-content">'+(m.src!==me.uid?'<span class="group-sender">'+e(m.nickname)+'</span>':'')+'<div class="bubble">'+e(m.body)+(m.img?'<img class="postimg" data-group-media="'+e(m.img)+'" alt="群聊图片">':'')+'</div></div>'+(m.src===me.uid?chatAvatar(me,me.uid):'')+'</div>').join('');
}
async function groupHydrate(stamp){
 const session=token;
 for(const node of document.querySelectorAll('[data-group-media]:not([src]):not([data-loading])')){
  if(!/^[a-f0-9]{64}$/.test(node.dataset.groupMedia))continue;node.dataset.loading='1';
  void enqueue(async()=>{try{if(stamp!==serial||session!==token||!node.isConnected)return;const r=await fetch('/api/group-media/'+node.dataset.groupMedia,{headers:{Authorization:'Bearer '+session},cache:'no-store'});if(!r.ok)return;const blob=await r.blob();if(stamp!==serial||session!==token||!node.isConnected)return;const url=URL.createObjectURL(blob);draftUrls.add(url);node.src=url;}catch{}finally{delete node.dataset.loading}});
 }
}
function groupReleaseImages(){for(const n of document.querySelectorAll('[data-group-media][src]')){const url=n.src;if(draftUrls.has(url)){URL.revokeObjectURL(url);draftUrls.delete(url)}}}
async function groupChat(id){
 const stamp=serial,t=token,d=await api(groupChatPath(id));if(stamp!==serial||t!==token)return;chatListNoteOpened('group',id);
 const draftKey=me.uid+':group:'+id;
 shell('<div class="chatview group-chatview">'+sub(d.nickname+'（'+d.members.length+'）',button(icon('more'),'group-menu',id,'iconbutton'))+'<div class="chatlog" id="groupLog"><div class="chatintro">'+groupAvatar()+'<p>'+e(d.nickname)+'</p></div><div id="groupBubbles">'+groupBubbles(d.messages)+'</div></div><div class="dm-preview-wrap"><div id="groupPreview" class="dm-pick-preview" hidden></div><button type="button" id="groupReset" class="pick-reset" hidden>移除图片</button></div><form id="groupForm" class="chat-form"><div class="composer">'+filePicker('groupFile','image','图片','group-photo-pick')+'<textarea name="body" maxlength="3000" placeholder="发送消息…">'+e(chatDrafts.get(draftKey)||'')+'</textarea><button class="primary">发送</button></div></form></div>',true);
 bindImagePicker('groupFile','groupPreview','groupStatus','groupReset',{compact:true});
 void groupHydrate(stamp);
 const log=$('#groupLog'),form=$('#groupForm'),ta=form.querySelector('textarea');log.scrollTop=log.scrollHeight;focusMatchedChatMessage('group',id,log);
 ta.oninput=()=>{if(ta.value)chatDrafts.set(draftKey,ta.value);else chatDrafts.delete(draftKey)};
 let previous=JSON.stringify(d.messages),polling=false,sending=false;
 const poll=async()=>{
  if(polling||sending||document.hidden||stamp!==serial||token!==t)return;polling=true;
  try{
   const next=await api(groupChatPath(id));if(stamp!==serial||token!==t)return;chatListNoteOpened('group',id);
   const latest=JSON.stringify(next.messages);
   if(latest!==previous){const bottom=log.scrollHeight-log.scrollTop-log.clientHeight<120;previous=latest;groupReleaseImages();$('#groupBubbles').innerHTML=groupBubbles(next.messages);hydrate();void groupHydrate(stamp);if(bottom)log.scrollTop=log.scrollHeight}
   const head=document.querySelector('.group-chatview .subhead h2');if(head)head.textContent=next.nickname+'（'+next.members.length+'）';
  }catch(ex){if([403,404].includes(ex.status)&&stamp===serial){chatDrafts.delete(draftKey);back();toast('群聊暂不可用')}}finally{polling=false}
 };
 form.onsubmit=async ev=>{
  ev.preventDefault();if(sending)return;const f=new FormData(form),body=String(f.get('body')||''),file=f.get('image');
  if(!body.trim()&&!file?.size)return;sending=true;ev.submitter.disabled=true;
  try{
   const image=await upload(file,'group');if(stamp!==serial||token!==t)return;
   await api(groupChatPath(id),'POST',{body,img:image,nonce:crypto.randomUUID()});
   if(stamp!==serial||token!==t)return;
   chatDrafts.delete(draftKey);ta.value='';$('#groupReset')?.click();sending=false;
   // Pending poll may have returned just before the write; refresh explicitly.
   const next=await api(groupChatPath(id));if(stamp!==serial||token!==t)return;
   previous=JSON.stringify(next.messages);groupReleaseImages();$('#groupBubbles').innerHTML=groupBubbles(next.messages);hydrate();void groupHydrate(stamp);log.scrollTop=log.scrollHeight;
  }catch(ex){if(stamp===serial&&token===t)toast(ex.message)}finally{sending=false;if(stamp===serial&&token===t)ev.submitter.disabled=false}
 };
 chatTimer=setInterval(poll,5500);
}
async function groupMenu(id){
 const stamp=serial,t=token,d=await api(groupChatPath(id));if(stamp!==serial||t!==token)return;
 const options=[{label:'群成员（'+d.members.length+'）',icon:'friends',value:'members'},{label:d.muted?'取消免打扰':'消息免打扰',icon:'inbox',value:'mute'}];
 if(d.owner!==me.uid)options.push({label:'退出群聊',value:'leave',icon:'close',danger:true});
 const choice=await chooseAction('群聊设置',options);if(!choice||stamp!==serial||t!==token)return;
 if(choice==='members')return go('group-members',id);
 if(choice==='mute'){await api(groupChatPath(id)+'/settings','POST',{action:'mute',muted:!d.muted});if(stamp===serial&&t===token)toast(d.muted?'已关闭免打扰':'已开启免打扰');return}
 if(choice==='leave'&&await askConfirm('退出群聊？','你可以在聊天的添加菜单中重新加入。','退出群聊',true)&&stamp===serial&&t===token){await api(groupChatPath(id)+'/settings','POST',{action:'leave'});if(stamp===serial&&t===token){chatDrafts.delete(me.uid+':group:'+id);back();toast('已退出群聊')}}
}
async function groupMembers(id){
 const stamp=serial,t=token,data=await api(groupChatPath(id)+'/members');if(stamp!==serial||t!==token)return;
 shell(sub('群成员')+'<div class="pagepad group-members-page">'+data.members.map(p=>'<button class="listitem"'+act('profile',p.uid)+'>'+av(p)+'<span class="summary"><strong>'+e(p.nickname)+'</strong><small>'+(p.group_owner?'群主':'小狗')+'</small></span>'+icon('chevron')+'</button>').join('')+'</div>');
}
async function groupDiscover(){
 const stamp=serial,t=token,groups=await api('/groups?includeLeft=1');if(stamp!==serial||t!==token)return;
 shell(sub('我的群聊')+'<div class="pagepad">'+(groups.length?groups.map(g=>'<div class="listitem group-join-row">'+groupAvatar()+'<span class="summary"><strong>'+e(g.nickname)+'</strong><small>'+(g.active?g.member_count+' 位成员':'已退出群聊')+'</small></span>'+button(g.active?'查看':'加入',g.active?'group-open':'group-join',g.owner,g.active?'secondary compact':'primary compact')+'</div>').join(''):empty('暂无狗狗群'))+'</div>');
}
roleModuleActions['group-open']=id=>go('group-chat',id);
roleModuleActions['group-menu']=groupMenu;
roleModuleActions['group-discover']=()=>go('group-discover');
roleModuleActions['group-join']=async id=>{const stamp=serial,t=token;if(!await askConfirm('加入狗狗群？','群成员可以看到加入后的新消息。','加入')||stamp!==serial||t!==token)return;await api(groupChatPath(id)+'/settings','POST',{action:'join'});if(stamp===serial&&t===token){toast('已加入群聊');return go('group-chat',id)}};
