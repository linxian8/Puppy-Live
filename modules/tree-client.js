// Two-level relationship trees on the personal profile. Always read current consent from the server.
function treePerson(p,role,shown){
 const isMe=String(p.uid)===String(me?.uid),node=av(p,'tree-avatar')+'<strong>'+e(p.nickname)+'</strong><span class="tree-role '+(role==='主人'?'tree-owner-label':'tree-dog-label')+'">'+role+(isMe?' · 我':'')+'</span>'+(shown===false?'<small class="tree-private">未公开</small>':'');
 return isMe?'<div class="tree-node tree-self">'+node+'</div>':button(node,'profile',p.uid,'tree-node');
}
function treeMarkup(data,self){
 const trees=Array.isArray(data.trees)?data.trees:[],settings=Array.isArray(data.settings)?data.settings:[];
 const graphs=trees.map(({owner,dogs})=>{
  const mine=String(owner.uid)===String(me.uid);
  return '<section class="tree-card"><h3>'+e(mine?'我的小狗':owner.nickname+' 的小狗')+'</h3><div class="tree-scroll" tabindex="0" aria-label="'+e(owner.nickname)+'的关系树，可横向滑动"><div class="tree-canvas">'+treePerson(owner,'主人')+'<span class="tree-trunk" aria-hidden="true"></span><div class="tree-branches">'+dogs.map(p=>'<div class="tree-leaf">'+treePerson(p,'小狗',p.shown)+'</div>').join('')+'</div></div></div></section>'
 }).join('');
 const options=self&&settings.length?'<section class="tree-settings"><h3>展示设置</h3><p class="muted">新建立的关系默认展示，可单独隐藏。双方均开启时，其他人才可以看到。</p>'+settings.map(r=>{
  const ownMaster=String(r.owner.uid)===String(me.uid),other=ownMaster?r.dog:r.owner,status=r.shown?'已展示':r.mine?'对方未展示':'已隐藏';
  return '<div class="tree-setting-row">'+profileBtn(other)+'<div class="tree-setting-info"><strong>'+e(other.nickname)+'</strong><small>'+e(ownMaster?'我的小狗':'我的主人')+' · '+status+'</small></div>'+button(r.mine?'隐藏':'展示','tree-change',r.id+':'+(r.mine?'0':'1'),'tree-toggle '+(r.mine?'tree-toggle-enabled':''))+'</div>'
 }).join('')+'</section>':'';
 return '<div class="tree-page">'+(graphs||'<div class="tree-empty"><span>'+icon('friends')+'</span><h3>'+e(self?'还没有建立关系':'还没有展示的关系')+'</h3></div>')+options+'</div>';
}
// A public sibling/other-person edge may be hidden remotely. Only a very recent
// session-memory snapshot may be shown while revalidating; stale own data is
// reduced to direct relationships and the visibility controls remain off.
const treeFreshMs=5000;
function treeHit(id){return typeof moduleReads==='undefined'?null:moduleReads.get('/tree/'+id)}
function treeWarm(id){
 const hit=treeHit(id);if(hit&&Date.now()-hit.at<treeFreshMs)return;
 void api('/tree/'+id).catch(()=>{})
}
function treeDirectData(id,hit){
 if(String(id)!==String(me?.uid))return null;
 const ours=p=>String(p.uid)===String(id);
 let pairs=hit?.data?.settings;
 if(!Array.isArray(pairs)){
  const snapshot=typeof modulePeek==='function'?modulePeek('/relationships'):null;
  if(!Array.isArray(snapshot?.relations))return null;
  pairs=snapshot.relations.filter(r=>r.active).map(r=>({
   owner:{uid:r.owner,nickname:r.owner_name,avatar:r.owner_avatar},
   dog:{uid:r.dog,nickname:r.dog_name,avatar:r.dog_avatar}
  }));
 }
 const roots=new Map();
 for(const r of pairs){
  if(!r?.owner||!r?.dog||(!ours(r.owner)&&!ours(r.dog)))continue;
  if(!roots.has(r.owner.uid))roots.set(r.owner.uid,{owner:r.owner,dogs:[]});
  roots.get(r.owner.uid).dogs.push({uid:r.dog.uid,nickname:r.dog.nickname,avatar:r.dog.avatar});
 }
 return {trees:[...roots.values()].sort((a,b)=>Number(ours(b.owner))-Number(ours(a.owner))),settings:[]};
}
function treeSkeleton(){
 return '<div class="tree-page tree-pending" role="status" aria-label="关系树正在更新"><section class="tree-card tree-skeleton"><h3>关系树</h3><div class="tree-canvas"><div class="tree-placeholder"><span class="sk-avatar"></span><span class="sk-line"></span></div><span class="tree-trunk" aria-hidden="true"></span><div class="tree-branches">'+Array.from({length:2},()=>'<div class="tree-leaf"><div class="tree-placeholder"><span class="sk-avatar"></span><span class="sk-line"></span></div></div>').join('')+'</div></div></section></div>';
}
function treePendingMarkup(data,offline=false,id=me?.uid){
 return '<div class="tree-update-note" role="status">'+(offline?'暂时无法更新关系，已显示近期内容。':'正在更新展示状态…')+(offline?button('重试','tree-retry',String(id)+':1','secondary compact'):'')+'</div>'+treeMarkup(data,true)
}
function treeInitial(id,self,{fallbackOnly=false}={}){
 const hit=treeHit(id);
 if(!fallbackOnly&&hit&&Date.now()-hit.at<=treeFreshMs)return treeMarkup(hit.data,self);
 const direct=self&&treeDirectData(id,hit);
 return direct?.trees?.length?treePendingMarkup(direct):treeSkeleton();
}
let treeBusy=false,treePoll=null;
async function treeLoad(id,self,stamp=serial,promise=null,{paint=true}={}){
 const currentToken=token,box=$('#profilePosts');
 if(!box)return;
 const current=()=>stamp===serial&&currentToken===token&&profileTab==='tree'&&box.isConnected;
 const draw=html=>{if(!current())return;box.className='';if(box.innerHTML!==html)box.innerHTML=html;for(const scroller of box.querySelectorAll('.tree-scroll'))scroller.scrollLeft=Math.max(0,(scroller.scrollWidth-scroller.clientWidth)/2);hydrate()};
 clearTimeout(treePoll);
 if(paint)draw(treeInitial(id,self));
 try{
  const data=await (promise||api('/tree/'+id));
  if(!current())return;
  draw(treeMarkup(data,self));
  // Keep an open tree current without blocking taps or leaking stale third-party rows.
  treePoll=setTimeout(()=>{if(current()&&!document.hidden&&!treeBusy)void treeLoad(id,self,stamp,null,{paint:false})},15000);
 }catch(ex){
  if(!current())return;
  const direct=self&&![401,403,404,410].includes(ex.status)&&treeDirectData(id,treeHit(id));
  draw(direct?.trees?.length?treePendingMarkup(direct,true,id):'<div class="tree-empty"><p>关系树暂时无法加载</p>'+button('重试','tree-retry',String(id)+':'+(self?'1':'0'),'secondary compact')+'</div>');
 }
}
roleModuleActions['tree-retry']=spec=>{const [id,self]=spec.split(':');return treeLoad(id,self==='1')};
roleModuleActions['tree-change']=async spec=>{
 if(treeBusy)return;
 const [id,show]=spec.split(':'),shown=show==='1',stamp=serial,startToken=token;
 if(!/^\d+$/.test(id)||!['0','1'].includes(show)||profileTab!=='tree')return;
 treeBusy=true;clearTimeout(treePoll);
 const nodes=[...document.querySelectorAll('.tree-toggle')];
 const current=nodes.find(n=>n.dataset.id===spec);
 try{
  if(shown&&!await askConfirm('展示这段关系？','双方开启后，这段关系将显示在个人主页。','开启展示'))return;
  if(stamp!==serial||startToken!==token)return;
  nodes.forEach(n=>n.disabled=true);
  if(current)current.textContent='处理中…';
  await api('/tree/visibility/'+id,'POST',{shown});
  if(stamp!==serial||startToken!==token)return;
  toast(shown?'已开启展示':'已隐藏');
  await treeLoad(me.uid,true,stamp);
 }catch(ex){
  if(stamp===serial&&startToken===token){toast(ex.message);await treeLoad(me.uid,true,stamp)}
 }finally{treeBusy=false;nodes.forEach(n=>n.disabled=false)}
};
