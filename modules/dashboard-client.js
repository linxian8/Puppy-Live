// Dashboard layout stays on this device and is isolated by account and identity.
const dashboardItems=()=>roleTools.filter(x=>x.k!=='members');
const dashboardShortcutSelection=new Map();
const dashboardShortcutKey=identity=>String(me?.uid||'')+'|'+identity;
function dashboardShortcutIndex(identity,total){return Math.max(0,Math.min(total-1,dashboardShortcutSelection.get(dashboardShortcutKey(identity))||0))}
function dashboardRememberShortcut(identity,index){const k=dashboardShortcutKey(identity);dashboardShortcutSelection.delete(k);dashboardShortcutSelection.set(k,index);while(dashboardShortcutSelection.size>32)dashboardShortcutSelection.delete(dashboardShortcutSelection.keys().next().value)}
const dashboardLayoutKey=identity=>'puppy_dashboard_v1_'+me.uid+'_'+identity;
function dashboardLayout(identity){
 const available=dashboardItems().map(x=>x.k);
 try {const saved=JSON.parse(localStorage.getItem(dashboardLayoutKey(identity)));if(Array.isArray(saved))return [...new Set(saved.filter(x=>available.includes(x)))];}catch{}
 return ['task','status','store'].filter(x=>available.includes(x));
}
function dashboardContext(identity,key=''){
 const owner=identity==='owner', data=homeSnapshot;
 const selected=data&&identityOptions(data).find(x=>x.value===identity);
 if(!selected||identity==='personal')return null;
 const members=data.relations.filter(r=>r.active&&(owner?r.owner===me.uid:r.dog===me.uid&&'dog:'+r.id===identity));
 const tool=roleTools.find(x=>x.k===key);
 return {identity,owner,members,title:tool?(owner?tool.descOwner:tool.descDog):'',stamp:serial,t:token};
}
function dashboardShortcut(tool,identity){
 return '<button type="button" class="dash-shortcut"'+act('role-tool',tool.k+'|'+identity)+'><span class="dash-icon dash-'+tool.k+'">'+toolIcon(tool.k)+'</span><strong>'+e(tool.label)+'</strong></button>';
}
function dashboardFunctions(identity){
 const tools=dashboardItems(),pages=[];
 for(let i=0;i<tools.length;i+=6)pages.push(tools.slice(i,i+6));
 const selected=dashboardShortcutIndex(identity,pages.length);
 return '<div class="dashboard-label"><h2>常用功能</h2></div><div class="shortcut-carousel" id="shortcutCarousel" role="region" aria-label="常用功能" data-identity="'+e(identity)+'">'+pages.map((p,i)=>'<div class="shortcut-page" aria-label="第 '+(i+1)+' 页">'+p.map(x=>dashboardShortcut(x,identity)).join('')+'</div>').join('')+'</div>'+(pages.length>1?'<div class="shortcut-dots" aria-label="功能分页">'+pages.map((_,i)=>'<button type="button"'+act('shortcut-page',i)+' aria-label="第 '+(i+1)+' 页" aria-pressed="'+(i===selected?'true':'false')+'" class="'+(i===selected?'selected':'')+'"></button>').join('')+'</div>':'');
}
function widgetPlaceholder(k,identity){
 if(k==='task')return '<div class="task-widget-count"><strong>—</strong><span>待办任务</span><strong>—</strong><span>待确认</span></div>';
 if(k==='store')return identity==='owner'?'<div class="store-widget"><span>货架在售 <b>—</b> 件</span><span>待使用票券 <b>—</b> 张</span></div>':'<div class="store-widget"><span>我的 Puppy 币 <b>—</b></span><span>待使用票券 <b>—</b> 张</span></div>';
 return '<p class="muted widget-message">正在更新…</p>';
}
function dashboardWidgets(identity){
 const layout=dashboardLayout(identity);
 return '<div class="dashboard-label widget-label"><h2>首页展示</h2>'+button(icon('settings')+' 编辑','dashboard-edit',identity,'dash-textlink dashboard-edit')+'</div><div class="widget-list">'+(layout.length?layout.map(k=>{
 const tool=roleTools.find(t=>t.k===k);return '<section class="dash-widget" data-widget="'+e(k)+'"><div class="widget-heading"><span class="dash-icon dash-'+k+'">'+toolIcon(k)+'</span><strong>'+e(tool.label)+'</strong>'+button('查看 '+icon('chevron'),'role-tool',k+'|'+identity,'widget-open')+'</div><div class="widget-body" id="widget-'+k+'">'+widgetPlaceholder(k,identity)+'</div></section>';
 }).join(''):'<button type="button" class="widget-empty"'+act('dashboard-edit',identity)+'>'+icon('plus')+' 添加首页展示</button>')+'</div>';
}
// The glass home hero uses the same account-scoped summary cache as the widgets.
function dashboardHeroMetrics(identity){
 const enc=encodeURIComponent(identity),owner=identity==='owner',task=modulePeek('/tools/task/summary?scope='+enc),store=modulePeek('/tools/store/summary?identity='+enc);
 const metric=(k,n,label)=>'<button class="hero-metric"'+act('role-tool',k+'|'+identity)+'><span class="hero-metric-icon">'+toolIcon(k)+'</span><span class="hero-metric-copy"><b id="hero-'+k+'">'+e(n??'—')+'</b><small>'+label+'</small></span></button>';
 return '<div class="hero-metrics">'+metric('store',owner?store?.products:store?.balance,owner?'货架在售':'Puppy 币')+metric('task',owner?task?.review:task?.pending,owner?'待确认任务':'待办任务')+'</div>';
}
function loadDashboardHero(identity,ctx){
 const enc=encodeURIComponent(identity),owner=identity==='owner';
 for(const [k,path,field] of [['task','/tools/task/summary?scope='+enc,owner?'review':'pending'],['store','/tools/store/summary?identity='+enc,owner?'products':'balance']]){
  const target=$('#hero-'+k);if(!target)continue;
  const put=d=>{if(d&&target.isConnected&&ctx.stamp===serial&&ctx.t===token&&screen==='main'&&tab==='home'&&wantIdentity()===identity)target.textContent=d[field]??'—'};
  put(modulePeek(path));void moduleWarm(path).then(put).catch(()=>{});
 }
}
// Use real snap positions: the space between pages is part of the scroll distance.
function dashboardPageOffset(carousel,index){
 const first=carousel.children[0],page=carousel.children[index];
 return first&&page?page.getBoundingClientRect().left-first.getBoundingClientRect().left:0;
}
function dashboardNearestPage(carousel){
 const distance=carousel.scrollLeft;let nearest=0,error=Infinity;
 for(let i=0;i<carousel.children.length;i++){const delta=Math.abs(distance-dashboardPageOffset(carousel,i));if(delta<=error){nearest=i;error=delta}}
 return nearest;
}
function dashboardCarouselBind(identity,carousel){
 if(!carousel||carousel.dataset.bound)return;
 carousel.dataset.bound='1';
 const dots=[...document.querySelectorAll('.shortcut-dots button')],count=carousel.children.length;
 if(count<2)return;
 const initial=dashboardShortcutIndex(identity,count);
 // Restore the visible page after a background render or returning from a tool.
 carousel.scrollLeft=dashboardPageOffset(carousel,initial);
 const sync=()=>{if(!carousel.isConnected||!carousel.clientWidth)return;const index=dashboardNearestPage(carousel);dashboardRememberShortcut(identity,index);dots.forEach((b,i)=>{b.classList.toggle('selected',i===index);b.setAttribute('aria-pressed',String(i===index))})};
 carousel.addEventListener('scroll',sync,{passive:true});
 sync();
}
function loadDashboardWidgets(identity,quiet=false){
 const ctx=dashboardContext(identity);if(!ctx)return;
 loadDashboardHero(identity,ctx);
 const carousel=$('#shortcutCarousel');if(carousel&&!quiet)dashboardCarouselBind(identity,carousel);
 for(const k of dashboardLayout(identity)){
  const target=$('#widget-'+k),toolctx=dashboardContext(identity,k);if(!target||!toolctx)continue;
  const valid=()=>target.isConnected&&ctx.stamp===serial&&ctx.t===token&&screen==='main'&&tab==='home'&&wantIdentity()===identity;
  const put=html=>{if(valid()&&html){target.innerHTML=html;hydrate()}};
  if(!quiet&&['task','store','location','contract'].includes(k))void roleWidgets[k](toolctx,true).then(put).catch(()=>{});
  Promise.resolve().then(()=>roleWidgets[k]?roleWidgets[k](toolctx):'').then(html=>{
   if(valid()&&(!quiet||target.innerHTML!==html)){target.innerHTML=html||'<p class="muted widget-message">暂无内容</p>';hydrate()}
  }).catch(ex=>{if(valid()&&(!quiet||[401,403,404,410].includes(ex.status)))target.innerHTML='<p class="muted widget-message">暂时无法刷新</p>'});
 }
}
let dashboardDraft=null;
function dashboardEdit(identity,existing=null){
 const ctx=dashboardContext(identity);if(!ctx)return;
 dashboardDraft={identity,uid:me.uid,layout:existing||dashboardLayout(identity)};
 go('dashboard-edit',identity);
}
function dashboardEditView(identity){
 const ctx=dashboardContext(identity);
 if(!ctx){screen='main';tab='home';render();return}
 if(!dashboardDraft||dashboardDraft.identity!==identity||dashboardDraft.uid!==me.uid)dashboardDraft={identity,uid:me.uid,layout:dashboardLayout(identity)};
 const list=dashboardDraft.layout,tools=dashboardItems();
 const toolRow=(k,i)=>{const item=tools.find(x=>x.k===k);return '<div class="widget-edit-row"><span class="dash-icon dash-'+k+'">'+toolIcon(k)+'</span><strong>'+e(item.label)+'</strong><div class="widget-order">'+button('↑','dashboard-up',k,'widget-order-btn')+button('↓','dashboard-down',k,'widget-order-btn')+button('移除','dashboard-remove',k,'widget-remove')+'</div></div>'};
 shell(sub('编辑首页',button('保存','dashboard-save',identity,'dash-textlink'))+'<div class="pagepad dashboard-settings"><section class="rel-section"><div class="rel-section-head"><h2>已添加</h2><span class="muted">'+list.length+' 项</span></div>'+(list.length?list.map(toolRow).join(''):'<div class="widget-edit-empty">还没有展示卡片</div>')+'</section><section class="rel-section"><div class="rel-section-head"><h2>可添加</h2></div>'+(tools.filter(x=>!list.includes(x.k)).map(x=>'<div class="widget-edit-row"><span class="dash-icon dash-'+x.k+'">'+toolIcon(x.k)+'</span><strong>'+e(x.label)+'</strong>'+button(icon('plus')+' 添加','dashboard-add',x.k,'widget-add')+'</div>').join('')||'<div class="widget-edit-empty">已添加全部功能</div>')+'</section>'+button('恢复默认','dashboard-reset','','secondary fullbutton')+'</div>');
}
async function dashboardAction(a,id){
 if(a==='shortcut-page'){const carousel=$('#shortcutCarousel'),n=Number(id);if(carousel&&Number.isInteger(n)&&n>=0&&n<carousel.children.length){const reduce=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;carousel.scrollTo({left:dashboardPageOffset(carousel,n),behavior:reduce?'auto':'smooth'})}return}
 if(a==='dashboard-edit'){dashboardEdit(id);return}
 if(a==='dashboard-pin'){const [k,identity]=id.split('|');const ctx=dashboardContext(identity);if(!ctx)return;const layout=dashboardLayout(identity);if(layout.includes(k)){toast('已添加到首页');return}if(dashboardItems().some(x=>x.k===k)){localStorage.setItem(dashboardLayoutKey(identity),JSON.stringify([...layout,k]));toast('已添加到首页')}return}
 if(screen!=='dashboard-edit'||!dashboardDraft||dashboardDraft.uid!==me.uid||dashboardDraft.identity!==param)return;
 const l=dashboardDraft.layout,i=l.indexOf(id);
 if(a==='dashboard-add'&&i<0&&dashboardItems().some(x=>x.k===id))l.push(id);
 if(a==='dashboard-remove'&&i>=0)l.splice(i,1);
 if(a==='dashboard-up'&&i>0)[l[i-1],l[i]]=[l[i],l[i-1]];
 if(a==='dashboard-down'&&i>=0&&i<l.length-1)[l[i+1],l[i]]=[l[i],l[i+1]];
 if(a==='dashboard-reset')dashboardDraft.layout=['task','status','store'];
 if(a==='dashboard-save'){localStorage.setItem(dashboardLayoutKey(param),JSON.stringify(dashboardDraft.layout));dashboardDraft=null;toast('首页布局已保存');return back()}
 return dashboardEditView(param);
}
function dashboardMembersRows(list){
 return '<section class="rel-section"><div class="rel-section-head"><h2>其他狗狗</h2><span class="muted">'+list.length+'</span></div>'+(list.map(p=>'<button type="button" class="listitem relation-row"'+act('profile',p.uid)+'>'+av(p)+'<span class="summary"><strong>'+e(p.nickname)+'</strong><small>查看资料</small></span>'+icon('chevron')+'</button>').join('')||relationEmpty('暂无其他狗狗'))+'</section>';
}
async function showDashboardMembers(ctx){
 const content=rows=>'<section class="rel-section"><div class="rel-section-head"><h2>'+(ctx.owner?'我的小狗':'我的主人')+'</h2><span class="muted">'+rows.length+'</span></div>'+(rows.map(relationshipRow).join('')||relationEmpty('暂无成员'))+'</section>';
 shell(sub('成员')+'<div class="pagepad role-tool-page"><div id="memberContent">'+content(ctx.members)+'</div>'+(!ctx.owner?'<div id="memberPeers"><div class="sk-card"><div class="sk-line sk-wide"></div></div></div>':'')+'</div>');
 const snapshot=!ctx.owner&&modulePeek('/tools/members?identity='+encodeURIComponent(ctx.identity));if(snapshot&&$('#memberPeers')){$('#memberPeers').innerHTML=dashboardMembersRows(snapshot.people.filter(x=>x.uid!==me.uid));hydrate()}
 const valid=()=>ctx.stamp===serial&&ctx.t===token&&screen==='role-tool'&&param==='members|'+ctx.identity;
 try{
  const fresh=await api('/relationships');if(!valid())return;homeSnapshot=fresh;
  const next=dashboardContext(ctx.identity,'members');if(!next){screen='main';tab='home';sessionIdentity='personal';render();return}
  $('#memberContent').innerHTML=content(next.members);hydrate();
  if(!ctx.owner){const p=await api('/tools/members?identity='+encodeURIComponent(ctx.identity));if(valid()){$('#memberPeers').innerHTML=dashboardMembersRows(p.people.filter(x=>x.uid!==me.uid));hydrate()}}
 }catch(ex){if(valid()){$('#memberPeers')?.replaceChildren();toast(ex.message)}}
}
