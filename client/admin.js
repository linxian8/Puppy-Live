'use strict';
(() => {
 const root=document.getElementById('adminRoot'),toastBox=document.getElementById('adminToast');
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const icons={
  paw:'<circle cx="5.5" cy="8" r="2"/><circle cx="10" cy="5" r="2"/><circle cx="15" cy="5" r="2"/><circle cx="19.5" cy="8" r="2"/><path d="M12.5 10c-3 0-4.5 3-7 5.5-3.5 3 0 6.5 3.7 4.5 2-1 4.6-1 6.6 0 3.7 2 7.2-1.5 3.7-4.5-2.5-2.5-4-5.5-7-5.5Z"/>',
  overview:'<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
  users:'<circle cx="9" cy="7" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 4a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2"/>',
  posts:'<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  reports:'<path d="M4 21V4m0 0c5-5 10 5 16 0v12c-6 5-11-5-16 0"/>',
  feedback:'<path d="M21 11a8.5 8.5 0 0 1-9 9 8 8 0 0 1-4-.9L3 21l1.9-5A9 9 0 1 1 21 11Z"/><path d="M8 10h8M8 14h5"/>',
  announcements:'<path d="m3 10 12-5v14L3 14zM15 9h3a3 3 0 0 1 0 6h-3M6 15l2 6h4l-2-5"/>',
  logout:'<path d="M10 4H4v16h6m5-12 4 4-4 4m4-4H9"/>',
  refresh:'<path d="M20 11a8 8 0 1 0-2.3 6M20 4v7h-7"/>',
  add:'<path d="M12 4v16M4 12h16"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',
  chevron:'<path d="m9 5 7 7-7 7"/>',check:'<path d="m5 12 4 4 10-10"/>'
 };
 const icon=name=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+(icons[name]||icons.overview)+'</svg>';
 const tabNames={overview:'运营概览',users:'账号管理',posts:'帖子管理',reports:'举报处理',announcements:'公告管理',feedback:'意见反馈'};
 const descriptions={overview:'查看站点运营概况与待处理事项。',users:'搜索注册账号、暂停或恢复访问。',posts:'管理帖子展示、置顶、精华与隐藏。',reports:'查看用户举报并保留处理记录。',announcements:'创建、编辑、发布应用内公告。',feedback:'查看用户发送给运营团队的意见。'};
 const statusOptions={users:[['','全部账号'],['active','正常'],['suspended','已暂停']],posts:[['','全部帖子'],['visible','已显示'],['hidden','已隐藏']],reports:[['','全部举报'],['pending','待处理'],['resolved','已处理'],['dismissed','已忽略']],feedback:[['','全部反馈'],['pending','待处理'],['resolved','已处理'],['dismissed','已忽略']],announcements:[['','全部公告'],['active','已发布'],['inactive','未发布']]};
 const pageSize=30;
 let auth='',current='overview',query='',status='',offset=0,epoch=0,items=[],total=0,modal=null,toastTimer=null;
 const brandGlyph=()=>'<svg viewBox="0 0 108 108" aria-hidden="true"><path fill="currentColor" stroke="none" fill-rule="evenodd" transform="translate(8.1 8.1) scale(.85)" d="M54 26C72 26 83 37 83 53C83 69 70 78 54 78H45L31 84Q27 86 28 81L31 70C25 64 24 59 24 53C24 37 36 26 54 26ZM45.928,41.251C47.119,43.925 46.325,46.876 44.156,47.842C41.986,48.808 39.262,47.423 38.072,44.749C36.881,42.075 37.675,39.124 39.844,38.158C42.014,37.192 44.738,38.577 45.928,41.251ZM58.300,39.000C58.300,42.258 56.375,44.900 54.000,44.900C51.625,44.900 49.700,42.258 49.700,39.000C49.700,35.742 51.625,33.100 54.000,33.100C56.375,33.100 58.300,35.742 58.300,39.000ZM69.928,44.749C68.738,47.423 66.014,48.808 63.844,47.842C61.675,46.876 60.881,43.925 62.072,41.251C63.262,38.577 65.986,37.192 68.156,38.158C70.325,39.124 71.119,42.075 69.928,44.749ZM54 47c-5 0-12 6.5-12 12 0 3.4 4 5.2 7.8 3.5 2.5-1.1 5.9-1.1 8.4 0 3.8 1.7 7.8-.1 7.8-3.5 0-5.5-7-12-12-12Z"/></svg>';
 const brand=()=>'<div class="brand"><span class="brand-logo">'+brandGlyph()+'</span><div><strong>Puppy Live</strong><small>运营管理后台</small></div></div>';
 const notify=s=>{toastBox.textContent=s;toastBox.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toastBox.classList.remove('show'),2800)};
 const date=value=>{if(!value)return '—';const d=new Date(Number(value));return isNaN(d.valueOf())?'—':d.toLocaleString('zh-CN',{hour12:false})};
 function label(s,t=''){return '<span class="pill '+t+'">'+esc(s)+'</span>'}
 function action(name,text,id,kind='secondary'){return '<button type="button" class="'+kind+'" data-action="'+name+'" data-id="'+esc(id)+'">'+esc(text)+'</button>'}
 function empty(text){return '<div class="empty-state">'+icon('overview')+'<div>'+esc(text)+'</div></div>'}
 async function adminApi(path,method='GET',body,override=''){
  const t=override||auth,headers={Accept:'application/json'};
  if(t)headers.Authorization='Bearer '+t;
  if(body!==undefined)headers['Content-Type']='application/json';
  const ctrl=new AbortController,timer=setTimeout(()=>ctrl.abort(),15000);
  try{
   const r=await fetch('/api/admin'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:ctrl.signal});
   const data=await r.json().catch(()=>({}));
   if(!r.ok){const ex=new Error(data.error||'请求失败，请重试');ex.status=r.status;if(path!=='/login'&&r.status===401&&auth===t){clearAuth();login('管理员会话已过期，请重新登录。')}throw ex}
   if(path!=='/login'&&auth!==t)throw new Error('会话已更新');
   return data
  }catch(ex){if(ex.name==='AbortError')throw new Error('网络连接超时，请重试。');throw ex}finally{clearTimeout(timer)}
 }
 function clearAuth(){auth='';epoch++;items=[];total=0;offset=0;query='';status='';current='overview';closeModal(true);root.replaceChildren()}
 function login(message=''){
  root.innerHTML='<main class="login-shell"><section class="login-box"><span class="brand-logo">'+brandGlyph()+'</span><h1>Puppy Live</h1><p>管理员身份验证</p><form id="adminLogin"><label>管理密钥<input name="key" type="password" required autocomplete="off" placeholder="输入管理密钥"></label><p class="login-error" role="alert">'+esc(message)+'</p><button class="primary" type="submit">进入后台</button></form><small>此密钥仅用于管理员后台，请妥善保管。退出页面后需重新验证。</small></section></main>';
  document.getElementById('adminLogin').onsubmit=async ev=>{
   ev.preventDefault();const f=ev.currentTarget,b=ev.submitter,key=String(f.elements.key.value);b.disabled=true;f.querySelector('.login-error').textContent='';
   try{const r=await adminApi('/login','POST',{key});if(typeof r.token!=='string'||!r.token)throw new Error('登录失败');f.elements.key.value='';auth=r.token;current='overview';drawShell();await load()}
   catch(ex){if(f.isConnected){f.querySelector('.login-error').textContent=ex.message;b.disabled=false}}
  }
 }
 function drawShell(){
  root.innerHTML='<div class="admin-shell"><aside class="side">'+brand()+'<nav class="navigation" aria-label="管理功能">'+Object.entries(tabNames).map(([k,n])=>'<button type="button" class="nav-item'+(current===k?' active':'')+'" data-tab="'+k+'"'+(current===k?' aria-current="page"':'')+'>'+icon(k)+esc(n)+'</button>').join('')+'</nav><div class="side-bottom"><a href="/">访问 Puppy Live</a><button type="button" class="secondary" data-action="logout">'+icon('logout')+' 退出后台</button></div></aside><main class="main"><div class="topbar"><div><h1>'+esc(tabNames[current])+'</h1><p>'+esc(descriptions[current])+'</p></div><div class="top-actions"><button type="button" class="icon-btn" data-action="refresh" aria-label="刷新">'+icon('refresh')+'</button></div></div><div id="adminContent"></div></main></div>';
  if(current==='overview')document.getElementById('adminContent').innerHTML=empty('正在更新概览…');
  else{
   const options=statusOptions[current];
   document.getElementById('adminContent').innerHTML='<form class="toolbar" id="adminFilters"><input name="q" aria-label="搜索" type="search" maxlength="100" value="'+esc(query)+'" placeholder="'+(current==='users'?'搜索 UID 或昵称':current==='posts'?'搜索帖子、标题或 UID':'搜索内容')+'"><select name="status" aria-label="状态">'+options.map(([v,t])=>'<option value="'+v+'"'+(status===v?' selected':'')+'>'+t+'</option>').join('')+'</select><button class="secondary" type="submit">搜索</button>'+(current==='announcements'?'<button type="button" class="primary" data-action="announce-new">'+icon('add')+' 创建公告</button>':'')+'</form><section class="panel"><header class="list-head"><strong>'+esc(tabNames[current])+'</strong><span id="rowCount" class="muted"></span></header><div id="adminRows" class="records">'+empty('正在更新…')+'</div><div id="adminPages" class="pagination"></div></section>';
   const form=document.getElementById('adminFilters');form.onsubmit=ev=>{ev.preventDefault();query=String(form.elements.q.value).trim();status=String(form.elements.status.value);offset=0;void load()};form.elements.status.onchange=()=>form.requestSubmit()
  }
 }
 function stats(data){
  const spec=[['users','注册账号','users',''],['suspended_users','已暂停账号','users','suspended'],['posts','社区帖子','posts',''],['hidden_posts','已隐藏帖子','posts','hidden'],['reports_pending','待处理举报','reports','pending'],['feedback_pending','待处理反馈','feedback','pending'],['announcements_active','已发布公告','announcements','active']];
  return '<div class="stats-grid">'+spec.map(([k,l,t,s])=>'<button type="button" class="stat" data-tab="'+t+'" data-status="'+s+'"><span class="stat-label">'+icon(t)+l+'</span><strong>'+esc(Number.isFinite(Number(data[k]))?Number(data[k]):'—')+'</strong></button>').join('')+'</div><section class="section"><h2>快捷操作</h2><div class="quick-grid"><button data-tab="reports" data-status="pending"><span>'+icon('reports')+' 处理举报</span>'+icon('chevron')+'</button><button data-tab="feedback" data-status="pending"><span>'+icon('feedback')+' 查看反馈</span>'+icon('chevron')+'</button><button data-action="overview-announce"><span>'+icon('announcements')+' 发布公告</span>'+icon('chevron')+'</button><button data-tab="users"><span>'+icon('users')+' 管理账号</span>'+icon('chevron')+'</button></div></section>'
 }
 function meta(parts){return '<div class="record-meta">'+parts.filter(x=>x!==null&&x!==undefined&&x!=='').map(x=>'<span>'+esc(x)+'</span>').join('')+'</div>'}
 function record(r){
  let title='',chips='',details='',body='',buttons='';
  if(current==='users'){
   title=r.nickname||'无昵称';chips=label(r.suspended?'已暂停':'正常',r.suspended?'red':'ok');details=meta(['UID '+r.uid,'注册 '+date(r.created)]);body=r.bio?'<p>'+esc(r.bio)+'</p>':'';if(r.suspension_reason)body+='<p class="muted">暂停原因：'+esc(r.suspension_reason)+'</p>';
   buttons=action(r.suspended?'resume-user':'suspend-user',r.suspended?'恢复访问':'暂停访问',r.uid,r.suspended?'secondary':'danger')
  }else if(current==='posts'){
   title=r.title;chips=label(r.hidden?'已隐藏':'已显示',r.hidden?'red':'ok')+(r.pinned?label('已置顶','warn'):'')+(r.featured?label('精华','blue'):'');details=meta(['帖子 #'+r.id,r.nickname?'作者 '+r.nickname:'','UID '+r.uid,r.category,date(r.updated||r.created)]);body='<p>'+esc(r.body)+'</p>';if(r.moderation_reason)body+='<p class="muted">隐藏原因：'+esc(r.moderation_reason)+'</p>';
   buttons=action(r.hidden?'show-post':'hide-post',r.hidden?'恢复展示':'隐藏',r.id,r.hidden?'secondary':'danger')+action('pin-post',r.pinned?'取消置顶':'置顶',r.id)+action('feature-post',r.featured?'取消精华':'设为精华',r.id)
  }else if(current==='reports'||current==='feedback'){
   title=current==='reports'?((r.target_type==='post'?'帖子举报':'用户举报')+' #'+r.id):('意见反馈 #'+r.id);chips=label({pending:'待处理',resolved:'已处理',dismissed:'已忽略'}[r.status]||r.status,r.status==='pending'?'warn':r.status==='resolved'?'ok':'');details=meta([r.nickname||'用户','UID '+r.uid,current==='reports'?'目标 '+(r.target_type==='post'?'帖子 #':'UID ')+r.target:'',date(r.created)]);body='<p>'+esc(current==='reports'?r.reason:r.body)+'</p>'+(r.note?'<p class="muted">处理记录：'+esc(r.note)+'</p>':'');buttons=(current==='reports'?action('target-report','查看目标',r.id):'')+action('process-record',r.status==='pending'?'处理':'修改记录',r.id)
  }else{
   title=r.title;chips=label(r.active?'已发布':'未发布',r.active?'ok':'')+label(r.type==='update'?'更新提示':'普通公告','blue')+label(r.popup?'弹窗':'列表展示');const range=r.min_version!==null&&r.min_version!==undefined||r.max_version!==null&&r.max_version!==undefined?'版本 '+(r.min_version??'不限')+' — '+(r.max_version??'不限'):'全部版本';details=meta(['公告 #'+r.id,range,'更新 '+date(r.updated||r.created)]);body='<p>'+esc(r.body)+'</p>';buttons=action('edit-announcement','编辑',r.id)+action(r.active?'deactivate-announcement':'publish-announcement',r.active?'停止展示':'发布',r.id,r.active?'danger':'primary')
  }
  return '<article class="record"><div><div class="record-title"><h3>'+esc(title)+'</h3>'+chips+'</div>'+details+body+'</div><div class="record-actions">'+buttons+'</div></article>'
 }
 async function load(){
  if(!auth)return;const at=++epoch,t=auth,tab=current;
  const dest=document.getElementById(tab==='overview'?'adminContent':'adminRows');
  if(!dest)return;dest.innerHTML=empty('正在更新…');
  try{
   let r;if(tab==='overview')r=await adminApi('/stats');else r=await adminApi('/'+tab+'?'+new URLSearchParams({q:query,status,limit:String(pageSize),offset:String(offset)}));
   if(at!==epoch||t!==auth||tab!==current)return;
   if(tab==='overview')dest.innerHTML=stats(r);
   else{
    items=Array.isArray(r.items)?r.items:[];total=Number(r.total)||0;
    if(offset>0&&offset>=total){offset=Math.max(0,Math.floor((Math.max(total,1)-1)/pageSize)*pageSize);return load()}
    document.getElementById('rowCount').textContent='共 '+total+' 条';
    dest.innerHTML=items.length?items.map(record).join(''):empty('没有匹配的记录');
    document.getElementById('adminPages').innerHTML='<button type="button" class="secondary" data-action="prev-page" '+(offset<=0?'disabled':'')+'>上一页</button><span>第 '+(Math.floor(offset/pageSize)+1)+' / '+Math.max(1,Math.ceil(total/pageSize))+' 页</span><button type="button" class="secondary" data-action="next-page" '+(offset+pageSize>=total?'disabled':'')+'>下一页</button>'
   }
  }catch(ex){if(at===epoch&&t===auth&&tab===current){dest.innerHTML='<div class="empty-state">'+esc(ex.message)+'<div>'+action('refresh','重试','','secondary')+'</div></div>'}}
 }
 function switchTab(tab,s='',q=''){if(!Object.hasOwn(tabNames,tab))return;epoch++;current=tab;status=s;query=q;offset=0;items=[];drawShell();void load()}
 function closeModal(force=false){if(modal&&(!modal.busy||force===true)){modal.layer.remove();if(modal.focus?.isConnected)modal.focus.focus();modal=null}}
 function showModal(title,fields,submit,saveLabel='确认',danger=false){
  if(!auth||modal?.busy)return;
  closeModal();const t=auth,focus=document.activeElement,layer=document.createElement('div');layer.className='modal-backdrop';
  layer.innerHTML='<section class="modal" role="dialog" aria-modal="true" aria-labelledby="adminModalTitle"><header><h2 id="adminModalTitle">'+esc(title)+'</h2><button class="icon-btn" type="button" data-dismiss aria-label="关闭">'+icon('close')+'</button></header><form>'+fields+'<p class="error" role="alert"></p><div class="form-actions"><button data-dismiss type="button" class="secondary">取消</button><button class="'+(danger?'danger':'primary')+'" type="submit">'+esc(saveLabel)+'</button></div></form></section>';
  document.body.append(layer);modal={layer,focus};
  layer.querySelectorAll('[data-dismiss]').forEach(b=>{b.onclick=()=>closeModal()});layer.onclick=ev=>{if(ev.target===layer)closeModal()};
  const form=layer.querySelector('form');form.onsubmit=async ev=>{
   ev.preventDefault();const b=ev.submitter;b.disabled=true;modal.busy=true;layer.querySelectorAll('[data-dismiss]').forEach(x=>x.disabled=true);form.querySelector('.error').textContent='';
   try{await submit(form);if(t!==auth||!layer.isConnected)return;modal.busy=false;closeModal();notify('操作成功');await load()}
   catch(ex){if(layer.isConnected){modal.busy=false;layer.querySelectorAll('[data-dismiss]').forEach(x=>x.disabled=false);form.querySelector('.error').textContent=ex.message;b.disabled=false}}
  };
  layer.querySelector('form input,form textarea,form select,form button').focus()
 }
 function textfield(name,labelText,value='',maxlength=500,required=false){return '<label>'+esc(labelText)+'<textarea name="'+name+'" maxlength="'+maxlength+'" rows="4" '+(required?'required':'')+'>'+esc(value)+'</textarea></label>'}
 function confirmation(title,msg,handler,btn='确认',danger=false){showModal(title,'<p class="form-hint">'+esc(msg)+'</p>',handler,btn,danger)}
 function reasonModal(title,msg,handler){showModal(title,'<p class="form-hint">'+esc(msg)+'</p>'+textfield('reason','处理原因','',500,true),async f=>{const reason=f.elements.reason.value.trim();if(!reason)throw new Error('请输入处理原因');await handler(reason)},'确认',true)}
 const patch=(tab,id,data)=>adminApi('/'+tab+'/'+encodeURIComponent(id),'PATCH',data);
 function process(r){const tab=current;showModal('记录处理结果','<p class="form-hint">'+esc(tab==='reports'?r.reason:r.body)+'</p><label>处理状态<select name="status"><option value="pending"'+(r.status==='pending'?' selected':'')+'>待处理</option><option value="resolved"'+(r.status==='resolved'?' selected':'')+'>已处理</option><option value="dismissed"'+(r.status==='dismissed'?' selected':'')+'>已忽略</option></select></label>'+textfield('note','备注（选填）',r.note||''),f=>patch(tab,r.id,{status:f.elements.status.value,note:f.elements.note.value.trim()}),'保存结果')}
 function announceForm(r=null){
  const a=r||{title:'',body:'',type:'general',popup:true,active:false,min_version:null,max_version:null};
  const fields='<label>公告标题<input name="title" required maxlength="100" value="'+esc(a.title)+'"></label><label>公告内容<textarea rows="6" name="body" maxlength="2000" required>'+esc(a.body)+'</textarea></label><label>公告类型<select name="type"><option value="general"'+(a.type!=='update'?' selected':'')+'>普通公告</option><option value="update"'+(a.type==='update'?' selected':'')+'>更新提示（使用应用内更新入口）</option></select></label><div class="cols"><label>最低版本（选填）<input name="min_version" type="number" min="1" step="1" placeholder="不限" value="'+esc(a.min_version??'')+'"></label><label>最高版本（选填）<input name="max_version" type="number" min="1" step="1" placeholder="不限" value="'+esc(a.max_version??'')+'"></label></div><p class="form-hint">使用版本号，例如 Social.17 对应版本 17。留空面向所有版本。</p><label class="checkbox"><input type="checkbox" name="popup" '+(a.popup?'checked':'')+'> 登录后弹窗提示</label><label class="checkbox"><input type="checkbox" name="active" '+(a.active?'checked':'')+'> 保存后发布</label>';
  showModal(r?'编辑公告':'创建公告',fields,async f=>{
   const val=k=>String(f.elements[k].value||'').trim(),num=k=>val(k)?Number(val(k)):null;
   const data={title:val('title'),body:val('body'),type:val('type'),popup:f.elements.popup.checked,active:f.elements.active.checked,min_version:num('min_version'),max_version:num('max_version')};
   if(!data.title||!data.body)throw new Error('请填写标题和内容');
   for(const k of ['min_version','max_version'])if(data[k]!==null&&(!Number.isInteger(data[k])||data[k]<1))throw new Error('请输入正整数版本号');
   if(data.min_version!==null&&data.max_version!==null&&data.min_version>data.max_version)throw new Error('最高版本须大于或等于最低版本');
   return r?patch('announcements',r.id,data):adminApi('/announcements','POST',data)
  },'保存公告');
 }
 root.addEventListener('click',async ev=>{
  const b=ev.target.closest('button[data-tab],button[data-action]');if(!b||b.disabled)return;ev.preventDefault();
  if(b.dataset.tab){switchTab(b.dataset.tab,b.dataset.status||'');return}
  const a=b.dataset.action,id=b.dataset.id;let r=items.find(x=>String(current==='users'?x.uid:x.id)===String(id));
  try{
   if(a==='logout'){const t=auth;clearAuth(); // Explicitly end the session at once; no persisted credential remains.
    // Do not use adminApi's auth-generation guard here because this session is already closed locally.
    void fetch('/api/admin/logout',{method:'POST',headers:{Authorization:'Bearer '+t},cache:'no-store'}).catch(()=>{});login();return}
   if(a==='refresh')return load();
   if(a==='prev-page'||a==='next-page'){offset=Math.max(0,offset+(a==='prev-page'?-pageSize:pageSize));return load()}
   if(a==='overview-announce'){switchTab('announcements');announceForm();return}
   if(a==='announce-new'){announceForm();return}
   if(!r)return;
   if(a==='suspend-user')return reasonModal('暂停 '+r.nickname+'？','该账号将无法继续使用应用。之后可以恢复访问。',reason=>patch('users',r.uid,{suspended:true,reason}));
   if(a==='resume-user')return confirmation('恢复访问？','恢复 '+r.nickname+' 的应用访问。',()=>patch('users',r.uid,{suspended:false}),'恢复访问');
   if(a==='hide-post')return reasonModal('隐藏帖子？','帖子将从用户可见的社区和个人主页隐藏，管理员可恢复。',reason=>patch('posts',r.id,{hidden:true,reason}));
   if(a==='show-post')return confirmation('恢复展示？','该帖子将回到社区。',()=>patch('posts',r.id,{hidden:false}),'恢复展示');
   if(a==='pin-post'||a==='feature-post'){b.disabled=true;await patch('posts',r.id,a==='pin-post'?{pinned:!r.pinned}:{featured:!r.featured});notify('已更新');await load();return}
   if(a==='process-record')return process(r);
   if(a==='target-report'){switchTab(r.target_type==='post'?'posts':'users','',String(r.target));return}
   if(a==='edit-announcement')return announceForm(r);
   if(a==='publish-announcement'||a==='deactivate-announcement')return confirmation(a==='publish-announcement'?'发布公告？':'停止展示？',(a==='publish-announcement'?'公告将向目标版本的用户展示':'公告将停止向用户展示')+'。',()=>patch('announcements',r.id,{active:a==='publish-announcement'}),a==='publish-announcement'?'发布':'停止展示',a!=='publish-announcement');
  }catch(ex){if(auth)notify(ex.message);if(b.isConnected)b.disabled=false}
 });
 window.addEventListener('keydown',ev=>{
  if(!modal)return;if(ev.key==='Escape'){ev.preventDefault();closeModal();return}
  if(ev.key==='Tab'){const nodes=[...modal.layer.querySelectorAll('button,input,textarea,select')].filter(x=>!x.disabled);const first=nodes[0],last=nodes.at(-1);if(ev.shiftKey&&document.activeElement===first){ev.preventDefault();last?.focus()}else if(!ev.shiftKey&&document.activeElement===last){ev.preventDefault();first?.focus()}}
 });
 login();
})();
