// Tapping a status directly updates only the current active relationship.
// Custom options live locally; selected status values never enter the read cache.
const puppyStatusChoices=[
 {label:'戴锁中',icon:'🔒'},{label:'戴肛塞中',icon:'🟣'},{label:'玩玩具中',icon:'🧸'}
];
const puppyStatusEmoji=['🔒','🟣','🧸','☀️','🌙','💼','📖','🎮','🍜','🍦','☕','🎵','🎨','🏃','😴','😊','✨','🌧️','🏠','🌿','❤️','🐾'];
let puppyStatusPage=null;
const puppyStatusPending=new Map();
const puppyStatusKey=p=>p.ctx.t+'|'+p.ctx.identity;
const puppyStatusScopeCurrent=p=>!!p&&p.ctx.stamp===serial&&p.ctx.t===token&&(p.widget?screen==='main'&&tab==='home'&&wantIdentity()===p.ctx.identity:screen==='role-tool'&&param==='status|'+p.ctx.identity);
const puppyStatusCurrent=p=>p===puppyStatusPage&&puppyStatusScopeCurrent(p);
const puppyStatusStorage=p=>'social_status_custom_v1_'+me.uid+'_'+p.ctx.identity;
const puppyStatusEqual=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function puppyStatusLoadCustom(p){try{
 const all=JSON.parse(localStorage.getItem(puppyStatusStorage(p))||'[]');
 return Array.isArray(all)?all.filter(x=>x&&typeof x.label==='string'&&puppyStatusEmoji.includes(x.icon)&&Array.from(x.label).length<=40&&!puppyStatusChoices.some(y=>y.label===x.label)).slice(0,24):[];
}catch{return[]}}
function puppyStatusSaveCustom(p){try{localStorage.setItem(puppyStatusStorage(p),JSON.stringify(p.custom.slice(0,24)))}catch{}}
function puppyStatusState(ctx,widget){const p={ctx,widget,rows:null,selected:[],custom:[],previous:[],add:false,queue:null,error:null};p.custom=ctx.owner?[]:puppyStatusLoadCustom(p);return p}
const puppyStatusRead=identity=>api('/tools/status?identity='+encodeURIComponent(identity));
const puppyStatusTime=t=>t?new Date(Number(t)).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'';
const puppyStatusChips=tags=>'<div class="puppy-status-chips">'+tags.map(x=>'<span><i aria-hidden="true">'+e(x.icon)+'</i>'+e(x.label)+'</span>').join('')+'</div>';
function puppyStatusPerson(row,owner){
 const prefix=owner?'dog':'owner';
 return {uid:row[prefix],nickname:row[prefix+'_name'],avatar:row[prefix+'_avatar']};
}
function puppyStatusOwnerRow(row){
 const user=puppyStatusPerson(row,true);
 return '<article class="puppy-status-person"><div class="puppy-status-person-head">'+av(user)+'<div><strong>'+e(user.nickname)+'</strong>'+(row.updated_at?'<small>更新于 '+e(puppyStatusTime(row.updated_at))+'</small>':'')+'</div></div>'+(row.tags.length?puppyStatusChips(row.tags):'<p class="puppy-status-empty muted">还未更新状态</p>')+'</article>';
}
function puppyStatusDraftChoices(p){
 const seen=new Set();
 return [...puppyStatusChoices,...p.custom,...p.selected,...p.previous].filter(x=>{if(seen.has(x.label))return false;seen.add(x.label);return true});
}
function puppyStatusCheck(tags){if(tags.length>8){toast('最多选择 8 个状态');return false}
 if(Array.from(tags.map(x=>x.label).join(' · ')).length>100){toast('最多共 100 字');return false}
 return true
}
function puppyStatusDogHtml(p){
 const row=p.rows?.[0];if(!row)return relationEmpty('暂无主人');
 const choices=puppyStatusDraftChoices(p),btn=(label,a,disabled,klass='')=>'<button type="button" class="'+klass+'"'+act(a)+' '+(disabled?'disabled':'')+'>'+e(label)+'</button>';
 const body='<div class="puppy-status-head"><h3>我的状态</h3>'+btn('清除状态','status-clear',!p.selected.length,'puppy-status-revoke')+'</div>'+
 '<div class="puppy-status-selection">'+(p.selected.length?puppyStatusChips(p.selected):'<p class="muted">还未更新状态</p>')+'</div>'+
 '<div class="puppy-status-grid" role="group" aria-label="选择状态">'+choices.map((x,i)=>{const active=p.selected.some(y=>y.label===x.label);return '<button type="button" class="puppy-status-choice '+(active?'selected':'')+'" aria-pressed="'+active+'" aria-label="'+e(x.label)+'"'+act('status-toggle',String(i))+'><span class="puppy-status-emoji" aria-hidden="true">'+e(x.icon)+'</span><span>'+e(x.label)+'</span>'+(active?'<span class="puppy-status-tick" aria-hidden="true">✓</span>':'')+'</button>'}).join('')+'<button type="button" class="puppy-status-choice puppy-status-add"'+act('status-add')+'><span class="puppy-status-emoji" aria-hidden="true">＋</span><span>自定义</span></button></div>'+
 (p.custom.length?button('管理自定义','status-manage','','puppy-status-revoke'):'')+
 (p.add?'<form id="puppy-status-custom" class="puppy-status-custom"><label for="puppy-status-label">状态文字</label><input id="puppy-status-label" maxlength="40" placeholder="写下你的状态" required><label for="puppy-status-icon">选一个图标</label><select id="puppy-status-icon">'+puppyStatusEmoji.map(v=>'<option value="'+e(v)+'"'+(v==='✨'?' selected':'')+'>'+e(v)+'</option>').join('')+'</select><div class="form-actions"><button type="button" class="secondary"'+act('status-cancel-custom')+'>取消</button><button class="primary" type="submit">保存</button></div></form>':'')+
 '';
 return p.widget?body:'<section class="puppy-status-card">'+body+'</section>';
}
function puppyStatusBind(p){
 if(!p.add)return;
 const box=$('#puppy-status-custom');if(!box)return;
 box.onsubmit=ev=>{ev.preventDefault();if(!puppyStatusCurrent(p))return;const label=$('#puppy-status-label').value.trim().replace(/\s+/gu,' '),icon=$('#puppy-status-icon').value;
  if(!label||label.includes(' · ')||Array.from(label).length>40||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(label)){toast('请填写状态名称');return}
  if(puppyStatusDraftChoices(p).some(x=>x.label===label)){toast('这个状态已存在');return}
  const item={label,icon},next=[...p.selected,item];if(!puppyStatusCheck(next))return;
  p.custom=[item,...p.custom].slice(0,24);puppyStatusSaveCustom(p);p.selected=next;p.add=false;puppyStatusRedraw(p);puppyStatusSync(p);
 };
}
function puppyStatusRedraw(p){
 if(!puppyStatusCurrent(p))return;
 const box=$(p.widget?'#widget-status':'#puppy-status-body');if(!box)return;
 if(p.error){box.innerHTML='<div class="card"><h3>暂时无法加载</h3><p class="muted">'+e(p.error)+'</p>'+button('重试','status-refresh','','secondary')+'</div>';return}
 if(p.rows===null){box.innerHTML='<div class="sk-card"><div class="sk-line sk-wide"></div><div class="sk-line sk-short"></div></div>';return}
 if(p.ctx.owner){box.innerHTML=p.rows.length?p.rows.map(puppyStatusOwnerRow).join(''):relationEmpty('还没有小狗');hydrate();return}
 box.innerHTML=puppyStatusDogHtml(p);puppyStatusBind(p);hydrate()
}
async function puppyStatusLoad(p){
 // A pending gesture in the previous view may still be writing. Reopening waits for it.
 const pending=puppyStatusPending.get(puppyStatusKey(p));if(pending)await pending;
 if(!puppyStatusScopeCurrent(p))return false;
 const result=await puppyStatusRead(p.ctx.identity);if(!puppyStatusScopeCurrent(p))return false;
 p.rows=result.rows||[];p.selected=[...(p.rows[0]?.tags||[])];p.previous=[...p.selected];p.error=null;return true;
}
async function puppyStatusFetch(p){if(!puppyStatusCurrent(p))return;
 try{if(await puppyStatusLoad(p))puppyStatusRedraw(p)}catch(ex){if(!puppyStatusCurrent(p))return;p.rows=[];p.error=ex.message;puppyStatusRedraw(p)}
}
roleModules.status=async(ctx)=>{
 const p=puppyStatusState(ctx,false);puppyStatusPage=p;
 const pending=ctx.owner?(ctx.members||[]).map(r=>'<article class="puppy-status-person"><div class="puppy-status-person-head">'+av({nickname:r.dog_name,avatar:r.dog_avatar})+'<div><strong>'+e(r.dog_name)+'</strong><small>正在更新…</small></div></div></article>').join(''):'<section class="puppy-status-card"><div class="puppy-status-head"><h3>我的状态</h3></div><p class="muted">正在更新…</p><div class="puppy-status-grid">'+[...puppyStatusChoices,...p.custom].map(x=>'<button class="puppy-status-choice" disabled><span class="puppy-status-emoji">'+e(x.icon)+'</span><span>'+e(x.label)+'</span></button>').join('')+'<button class="puppy-status-choice puppy-status-add" disabled><span class="puppy-status-emoji">＋</span><span>自定义</span></button></div></section>';
 shell(sub(ctx.title,button(icon('refresh'),'status-refresh','','iconbutton'))+'<div class="pagepad role-tool-page" id="puppy-status-body">'+pending+'</div>');hydrate();
 await puppyStatusFetch(p);
};
roleWidgets.status=async(ctx)=>{
 const p=puppyStatusState(ctx,true);if(!await puppyStatusLoad(p))return '';
 const rows=p.rows;
 if(!rows.length)return '<p class="muted">暂无状态</p>';
 if(!ctx.owner){const r=rows[0];return (r.tags.length?puppyStatusChips(r.tags):'<p class="muted">还未更新状态</p>')+(r.updated_at?'<small class="muted">更新于 '+e(puppyStatusTime(r.updated_at))+'</small>':'');}
 return rows.slice(0,3).map(r=>'<div class="puppy-status-widget-person">'+av(puppyStatusPerson(r,true),'sm')+'<div><strong>'+e(r.dog_name)+'</strong>'+(r.tags.length?puppyStatusChips(r.tags):'<small>还未更新状态</small>')+(r.updated_at?'<small>更新于 '+e(puppyStatusTime(r.updated_at))+'</small>':'')+'</div></div>').join('')+(rows.length>3?'<small>还有 '+(rows.length-3)+' 只小狗</small>':'');
};
// Serialize the latest explicit choice; rapid taps update the UI immediately and coalesce
// intermediate snapshots rather than allowing a slower old response to overwrite a new one.
function puppyStatusSync(p){
 if(p.queue)return p.queue;
 const row=p.rows?.[0];if(!row||p.ctx.owner)return Promise.resolve();
 const key=puppyStatusKey(p),route='/tools/status/'+row.relationship_id;
 const run=async()=>{
  try{
   while(p.ctx.t===token&&!puppyStatusEqual(p.selected,row.tags)){
    const tags=p.selected.map(x=>({...x}));
    const response=tags.length?await api(route,'PUT',{version:row.version,tags}):await api(route+'?version='+row.version,'DELETE');
    row.tags=tags.length?response.tags:[];row.updated_at=tags.length?response.updated_at:null;
   }
  }catch(ex){
   // Recover from stale relation versions or failures; never retry against a different account.
   p.selected=[...row.tags];
   if(puppyStatusCurrent(p)){toast(ex.message);try{const fresh=await puppyStatusRead(p.ctx.identity);if(puppyStatusCurrent(p)){p.rows=fresh.rows||[];p.selected=[...(p.rows[0]?.tags||[])];p.previous=[...p.selected]}}catch{}}
  }
 };
 const q=Promise.resolve().then(run).finally(()=>{
  p.queue=null;if(puppyStatusPending.get(key)===q)puppyStatusPending.delete(key);
  if(puppyStatusCurrent(p)&&!p.add)puppyStatusRedraw(p)
 });
 p.queue=q;puppyStatusPending.set(key,q);return q;
}
roleModuleActions['status-refresh']=async()=>{const p=puppyStatusPage;if(!puppyStatusCurrent(p))return;if(p.queue)await p.queue;if(!puppyStatusCurrent(p))return;p.rows=null;p.error=null;puppyStatusRedraw(p);await puppyStatusFetch(p)};
roleModuleActions['status-toggle']=id=>{const p=puppyStatusPage;if(!puppyStatusCurrent(p)||p.widget||p.ctx.owner||!p.rows?.[0])return;const x=puppyStatusDraftChoices(p)[Number(id)];if(!x)return;const next=p.selected.some(y=>y.label===x.label)?p.selected.filter(y=>y.label!==x.label):[...p.selected,x];if(!puppyStatusCheck(next))return;p.selected=next;p.add=false;puppyStatusRedraw(p);return puppyStatusSync(p)};
roleModuleActions['status-add']=()=>{const p=puppyStatusPage;if(!puppyStatusCurrent(p)||p.widget||p.ctx.owner||!p.rows?.[0])return;p.add=true;puppyStatusRedraw(p);puppyStatusBind(p);$('#puppy-status-label')?.focus()};
roleModuleActions['status-cancel-custom']=()=>{const p=puppyStatusPage;if(!puppyStatusCurrent(p))return;p.add=false;puppyStatusRedraw(p)};
roleModuleActions['status-clear']=()=>{const p=puppyStatusPage;if(!puppyStatusCurrent(p)||p.widget||p.ctx.owner||!p.rows?.[0])return;p.selected=[];p.add=false;puppyStatusRedraw(p);return puppyStatusSync(p)};
roleModuleActions['status-manage']=async()=>{const p=puppyStatusPage;if(!puppyStatusCurrent(p)||p.widget||p.ctx.owner||!p.custom.length)return;const label=await chooseAction('移除自定义选项',p.custom.map(x=>({label:x.icon+' '+x.label,value:x.label})));if(!label||!puppyStatusCurrent(p))return;p.custom=p.custom.filter(x=>x.label!==label);puppyStatusSaveCustom(p);p.selected=p.selected.filter(x=>x.label!==label);p.previous=p.previous.filter(x=>x.label!==label);puppyStatusRedraw(p);return puppyStatusSync(p)};
