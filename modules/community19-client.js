// Social.19 forum extras. No other user's private labels persisted in local cache.
const communityKindNames={discussion:'普通讨论',question:'问答',poll:'投票',checkin:'日常打卡'};
const communityHistoryPath='/posts?scope=history';
const communityHistoryIcon=()=>'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11a9 9 0 1 1 2.5 6M3 4v7h7M12 7v5l3 2"/></svg>';
function communityHistoryButton(){return '<button type="button" class="iconbutton" aria-label="浏览历史"'+act('community-history')+'>'+communityHistoryIcon()+'</button>'}
function communityKindBadge(p){return p?.kind&&p.kind!=='discussion'&&communityKindNames[p.kind]?'<span class="tag community-type">'+e(communityKindNames[p.kind])+'</span>':''}
function communityListActions(p){
 return '<div class="community-row-actions" aria-label="帖子互动"><button type="button" class="community-action '+(p.liked?'active':'')+'"'+act('like',p.id)+' aria-label="'+(p.liked?'取消点赞':'点赞')+'" aria-pressed="'+Boolean(p.liked)+'"'+(p.fixture?' disabled':'')+'>'+icon('heart')+' <span>'+Number(p.likes||0)+'</span></button><button type="button" class="community-action"'+act('community-comment',p.id)+' aria-label="'+(p.kind==='question'?'回答':'评论')+'"'+(p.fixture?' disabled':'')+'>'+icon('chat')+' <span>'+Number(p.replies||0)+'</span></button>'+(p.poll?'<small>'+Number(p.poll.total||0)+' 人投票</small>':'')+'</div>'
}
let communityThumbQueued=false,communityThumbObserver=null;
function communityQueueThumbs(){
 // Only decode/fetch images near the visible list. Existing authenticated image cache handles repeats.
 if(communityThumbQueued||typeof document==='undefined'||typeof requestAnimationFrame!=='function')return;
 communityThumbQueued=true;requestAnimationFrame(()=>{
  communityThumbQueued=false;communityThumbObserver?.disconnect();
  const nodes=[...document.querySelectorAll('[data-community-media]:not([data-media])')];
  const load=n=>{if(!n.isConnected)return;n.dataset.media=n.dataset.communityMedia;hydrate()};
  if(typeof IntersectionObserver!=='function'){nodes.forEach(load);return}
  communityThumbObserver=new IntersectionObserver(entries=>{for(const x of entries){if(!x.isIntersecting)continue;communityThumbObserver?.unobserve(x.target);load(x.target)}},{rootMargin:'240px 0px'});
  nodes.forEach(n=>communityThumbObserver.observe(n))
 })
}
function communityRowMarkup(p){
 const prior=postSnapshots.get(String(p.id));if(prior&&(postPending.has(token+':'+p.id+':like')||postPending.has(token+':'+p.id+':vote')))p={...p,liked:prior.liked,likes:prior.likes,poll:prior.poll};rememberPost(p);
 const body=String(p.body||'').trim().replace(/\s+/g,' ').slice(0,170);if(p.img)communityQueueThumbs();
 return '<article class="row community-row '+(p.pinned?'pinned':'')+'" data-community-post="'+e(p.id)+'">'+profileBtn(p)+'<div class="community-row-content"><button type="button" class="rowbody community-open"'+act('post',p.id)+'><div class="community-copy"><h3>'+(p.pinned?'★ ':'')+e(p.title)+'</h3><div class="rowmeta"><span class="tag">'+e(p.category)+'</span>'+communityKindBadge(p)+(p.featured?'<span class="tag">精华</span>':'')+'<span>'+e(p.nickname)+' · '+when(p.updated)+'</span></div>'+(body?'<p class="community-excerpt">'+e(body)+'</p>':'')+'</div>'+(p.img?'<img class="community-thumb" data-community-media="'+e(p.img)+'" alt="帖子图片">':'')+'</button>'+communityListActions(p)+'</div></article>'
}
function communityUpdateListActions(p){
 for(const row of document.querySelectorAll('[data-community-post]')){
  if(row.dataset.communityPost!==String(p.id))continue;
  const el=row.querySelector('.community-row-actions');if(!el)continue;
  const tmp=document.createElement('div');tmp.innerHTML=communityListActions(p);el.replaceWith(tmp.firstElementChild);
 }
}
let communityCommentFocus=null,communityDraftToken='',communityDrafts=new Map();
function communityDraftMap(){if(communityDraftToken!==token){communityDraftToken=token;communityDrafts.clear()}return communityDrafts}
function communityDraft(id){return communityDraftMap().get(String(id))||''}
function communityDraftBind(id,form){
 const field=form?.elements?.body;if(!field)return;
 field.value=communityDraft(id);field.oninput=()=>{const map=communityDraftMap();if(field.value)map.set(String(id),field.value);else map.delete(String(id));while(map.size>15)map.delete(map.keys().next().value)};
 if(communityCommentFocus?.token===token&&communityCommentFocus.id===String(id)){
  communityCommentFocus=null;if(!field.disabled)field.focus({preventScroll:false})
 }
}
async function communityOpenPost(id,comment=false){
 const p=postSnapshots.get(String(id)),t=token;
 communityCommentFocus=comment?{token:t,id:String(id)}:null;
 go('post',id);
 // Explicit navigation, not every detail GET. Existing restricted sample content is read-only.
 if(!p?.fixture)void request('/posts/'+id+'/view','POST',{}).then(()=>{
  if(t!==token)return;reads.remove(communityHistoryPath);if(screen==='community-history')void render();
 }).catch(()=>{});
}
async function communityHistory(){
 const t=token,stamp=serial,cached=reads.get(communityHistoryPath)?.data;
 const paint=rows=>{if(stamp!==serial||t!==token)return;const box=$('#communityHistoryRows');if(!box)return;box.innerHTML=rows.length?rows.map(row).join(''):empty('暂无浏览记录');hydrate()};
 shell(sub('浏览历史',button('清空','community-history-clear','','compact'))+'<div id="communityHistoryRows">'+(cached?cached.map(row).join('')||empty('暂无浏览记录'):'<div class="loading">正在加载…</div>')+'</div>');
 try{const rows=await request(communityHistoryPath);if(t===token&&stamp===serial){reads.put(communityHistoryPath,rows);paint(rows)}}catch(ex){if(!cached&&stamp===serial)throw ex}
}
async function communityHistoryClear(){
 const t=token,stamp=serial;
 if(!await askConfirm('清空浏览历史？','仅清除你自己的浏览记录。','清空')||t!==token||stamp!==serial)return;
 await request('/posts/history','DELETE');if(t!==token)return;
 reads.invalidate(k=>k===communityHistoryPath);reads.put(communityHistoryPath,[]);if(stamp===serial)await render()
}
function communityComposeFields(){
 return '<label for="postKind">发帖类型</label><select name="kind" id="postKind">'+Object.entries(communityKindNames).map(([k,label])=>'<option value="'+k+'">'+label+'</option>').join('')+'</select><section id="pollFields" class="community-poll-fields" hidden><label>投票选项（2–6 项）</label><div id="pollOptions"><input name="pollOption" maxlength="60" placeholder="选项 1" aria-label="选项 1"><input name="pollOption" maxlength="60" placeholder="选项 2" aria-label="选项 2"></div><button class="secondary community-add-option" type="button" id="addPollOption">'+icon('plus')+' 添加选项</button></section>'
}
function communityComposeBind(form){
 const kind=form.elements.kind,panel=$('#pollFields'),box=$('#pollOptions'),add=$('#addPollOption');
 if(!kind||!panel||!box||!add)return;
 const update=()=>{panel.hidden=kind.value!=='poll';for(const [i,input] of [...box.querySelectorAll('input')].entries()){input.disabled=panel.hidden;input.required=!panel.hidden&&i<2}};
 kind.onchange=update;add.onclick=()=>{const n=box.querySelectorAll('input').length;if(n>=6)return;const input=document.createElement('input');input.name='pollOption';input.maxLength=60;input.placeholder='选项 '+(n+1);input.setAttribute('aria-label',input.placeholder);box.append(input);add.hidden=n+1>=6;input.focus()};update()
}
function communityComposeData(f){const kind=f.get('kind')||'discussion';return {kind,...(kind==='poll'?{options:f.getAll('pollOption').map(v=>String(v).trim()).filter(Boolean)}:{})}}
function communityPollMarkup(p){
 if(!p?.poll)return '';
 const poll=p.poll,total=Number(poll.total)||0;
 return '<section class="community-poll" id="communityPoll" aria-label="投票"><div class="community-poll-head"><strong>投票</strong><small>'+total+' 人参与</small></div>'+poll.options.map(o=>{
  const votes=Number(o.votes)||0,percent=total?Math.round(100*votes/total):0,mine=poll.choice===o.index;
  return '<button type="button" class="community-poll-option '+(mine?'chosen':'')+'"'+act('community-vote',p.id+':'+o.index)+' aria-pressed="'+mine+'"><span class="community-vote-bar" style="width:'+Math.min(100,Math.max(0,percent))+'%"></span><span class="community-vote-label">'+(mine?icon('check'):'')+e(o.label)+'</span><span class="community-vote-percent">'+percent+'%</span></button>'
 }).join('')+'<small class="community-poll-note">'+(poll.choice===null?'选择一个选项':'已投票，可更改选择')+'</small></section>'
}
async function communityVoteAction(spec){
 const [id,choice]=String(spec).split(':'),p=postSnapshots.get(id),key=token+':'+id+':vote',t=token;
 if(!p?.poll||postPending.has(key)||Number(choice)===p.poll.choice)return;
 postPending.add(key);postRevisions.set(id,(postRevisions.get(id)||0)+1);
 const block=$('#communityPoll');if(block)for(const btn of block.querySelectorAll('button'))btn.disabled=true;
 try{
  const poll=await api('/posts/'+id+'/vote','PUT',{choice:Number(choice)});if(t!==token)return;
  const next={...(postSnapshots.get(id)||p),poll};rememberPost(next);reads.put('/posts/'+id,next);
  if(screen==='post'&&String(param)===id&&$('#communityPoll')){$('#communityPoll').outerHTML=communityPollMarkup(next)}
  communityUpdateListActions(next)
 }catch(ex){if(t===token)toast(ex.message)}finally{postPending.delete(key);if(block?.isConnected)for(const btn of block.querySelectorAll('button'))btn.disabled=false}
}
// Tags are fetched fresh in the profile screen, including on re-entry after account switch.
function communityTagsMarkup(data,self){
 const tags=[data.role,...(data.interests||[])].filter(Boolean);if(!tags.length||(!self&&!data.is_public))return '';
 return '<div class="community-profile-labels" aria-label="身份与兴趣">'+tags.map(label=>'<span class="community-profile-tag">'+e(label)+'</span>').join('')+(self&&!data.is_public?'<small>仅自己可见</small>':'')+'</div>'
}
async function communityProfileHydrate(id,self,stamp=serial,t=token){
 const el=$('#communityProfileTags');if(!el)return;
 try{const data=await request('/profile-tags/'+id);if(t===token&&stamp===serial&&el.isConnected)el.innerHTML=communityTagsMarkup(data,self)}catch{}
}
function communityTagEditFields(){return '<section class="community-tag-edit" id="communityTagEdit"><div class="edit-section-title">身份与兴趣<span class="muted">（选填）</span></div><label for="editRoleTag">身份标签</label><input id="editRoleTag" name="roleTag" maxlength="24" placeholder="自定义身份" disabled><label for="editInterestTags">兴趣标签</label><input id="editInterestTags" name="interestTags" maxlength="105" placeholder="用逗号分隔，最多 5 个" disabled><label class="community-tag-visibility"><span>在个人主页公开标签</span><input id="editTagsPublic" name="tagsPublic" type="checkbox" class="switch" disabled></label><small id="editTagStatus">正在加载标签…</small></section>'}
async function communityTagEditLoad(form,stamp=serial,t=token){
 try{const d=await request('/profile-tags');if(t!==token||stamp!==serial||!form.isConnected)return;
  form.elements.roleTag.value=d.role||'';form.elements.interestTags.value=(d.interests||[]).join('，');form.elements.tagsPublic.checked=!!d.is_public;
  for(const f of ['roleTag','interestTags','tagsPublic'])form.elements[f].disabled=false;form.dataset.tagsReady='1';$('#editTagStatus').textContent='默认仅自己可见，随时可隐藏'
 }catch(ex){if(t===token&&stamp===serial&&form.isConnected)$('#editTagStatus').textContent='标签暂未加载，你仍可保存其他资料'}
}
function communityTagEditData(form){
 if(form.dataset.tagsReady!=='1')return null;
 const role=form.elements.roleTag.value.trim(),interests=form.elements.interestTags.value.split(/[，,、]/).map(s=>s.trim()).filter(Boolean);
 if(interests.length>5||interests.some(x=>x.length>20))throw Error('最多 5 个兴趣标签，每项不超过 20 字');
 if(new Set(interests.map(s=>s.toLocaleLowerCase())).size!==interests.length)throw Error('兴趣标签请勿重复');
 return {role,interests,is_public:form.elements.tagsPublic.checked}
}
roleModuleActions['post']=id=>communityOpenPost(id);
roleModuleActions['community-comment']=id=>communityOpenPost(id,true);
roleModuleActions['community-history']=()=>go('community-history');
roleModuleActions['community-history-clear']=communityHistoryClear;
roleModuleActions['community-vote']=communityVoteAction;
