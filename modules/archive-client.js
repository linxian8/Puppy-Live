// The archive's entire interface lives in the APK. Only results and files need
// the network. Files always use fresh authenticated requests; no persistent blob cache.
const archiveCategories=[['all','全部'],['image','图片'],['video','视频'],['audio','录音'],['text','留言'],['file','文件'],['favorite','收藏']];
const archiveSourceLabels={group:'狗狗群',task:'任务打卡',contract:'契约',manual:'主动上传'};
const archiveTypeLabels={image:'图片',video:'视频',audio:'录音',text:'文本',file:'文件'};
let archiveState=null,archiveSeq=0,archiveBusy=false;
const archivePath=(identity,category='all',q='',before=null)=>{
 let p='/tools/archive?scope='+encodeURIComponent(identity);
 if(category!=='all')p+='&category='+encodeURIComponent(category);
 if(q)p+='&q='+encodeURIComponent(q);
 if(before)p+='&before='+encodeURIComponent(before.created||0)+'&beforeKey='+encodeURIComponent(before.item_key);
 return p;
};
const archiveCurrent=(s=archiveState)=>!!s&&s===archiveState&&s.t===token&&s.stamp===serial&&screen==='role-tool'&&param==='archive|'+s.identity;
const archiveEndpoint=(s,key,action='file')=>'/tools/archive/'+action+'/'+encodeURIComponent(key)+'?scope='+encodeURIComponent(s.identity);
function archiveGlyph(kind){
 const marks={image:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="m4 17 5-6 4 4 3-3 4 5"/><circle cx="16" cy="8" r="1.5"/>',video:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3Z"/>',audio:'<path d="M4 10v4m4-7v10m4-14v18m4-14v10m4-7v4"/>',text:'<path d="M3 5h18v12H9l-5 4v-4H3zM7 9h10M7 13h7"/>',file:'<path d="M5 3h10l4 4v14H5zM15 3v5h4M8 13h8M8 16h5"/>',star:'<path d="m12 3 2.8 5.7 6.3.9-4.5 4.4 1.1 6.3-5.7-3-5.7 3 1.1-6.3-4.5-4.4 6.3-.9Z"/>'};
 return '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">'+(marks[kind]||marks.file)+'</svg>';
}
const archiveDate=t=>new Date(Number(t)).toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric'});
function archiveSize(n){return n>=1024*1024?(n/1024/1024).toFixed(1)+' MB':n>=1024?Math.round(n/1024)+' KB':n?n+' B':''}
function archiveRow(row,s){
 const selected=s.open===row.item_key,type=archiveTypeLabels[row.kind]||'文件',source=archiveSourceLabels[row.source]||'档案',summary=[source,row.author_name,archiveSize(row.bytes)].filter(Boolean).join(' · ');
 return '<article class="archive-row card"><div class="archive-row-top"><button class="archive-record"'+act('archive-open',row.item_key)+' aria-expanded="'+String(selected)+'"><span class="archive-glyph kind-'+e(row.kind)+'">'+archiveGlyph(row.kind)+'</span><span class="archive-copy"><strong>'+e(row.title||type)+'</strong><small>'+e(summary)+'</small></span></button><button class="archive-star '+(row.favorite?'is-favorite':'')+'"'+act('archive-favorite',row.item_key)+' aria-label="'+(row.favorite?'取消收藏':'收藏')+'" aria-pressed="'+String(!!row.favorite)+'">'+archiveGlyph('star')+'</button></div>'+
 (selected?'<div class="archive-detail">'+(row.message?'<p class="archive-text">'+e(row.message)+'</p>':'')+(row.mime&&row.kind!=='text'?'<div class="archive-preview" id="archivePreview">'+(row.kind==='file'?'<p class="muted">'+e(row.file_name||row.title)+'</p>':'<div class="archive-preview-placeholder muted">正在加载…</div>')+'</div>'+button('保存文件','archive-download',row.item_key,'secondary archive-save'):'')+(row.source==='manual'&&row.author===me.uid?button('移除','archive-remove',row.item_key,'archive-remove'):'')+'</div>':(row.message?'<p class="archive-excerpt">'+e(row.message)+'</p>':''))+'</article>';
}
function archiveRenderRows(s){
 if(!archiveCurrent(s)||!$('#archiveRows'))return;
 const out=[];let prev='';
 for(const row of s.rows){const date=archiveDate(row.created);if(date!==prev){out.push('<h3 class="archive-date">'+e(date)+'</h3>');prev=date}out.push(archiveRow(row,s))}
 $('#archiveRows').innerHTML=out.join('')||'<div class="archive-empty"><span class="archive-glyph">'+toolIcon('archive')+'</span><strong>'+e(s.loaded?(s.q?'没有找到资料':s.category==='favorite'?'暂无收藏':'暂无资料'):'')+'</strong></div>';
 $('#archiveMore').hidden=!s.more;
 $('#archiveCount').textContent=s.loaded?(s.rows.length+(s.more?'+':'')+' 项'):'';
}
function archiveForm(s){
 const area=$('#archiveComposer');if(!area)return;area.hidden=!s.composing;if(!s.composing){area.innerHTML='';return}
 area.innerHTML='<section class="card archive-upload-card"><div class="archive-form-heading"><h3>添加资料</h3>'+button(icon('close'),'archive-compose','','iconbutton')+'</div><form id="archiveUploadForm"><label for="archiveTitle">标题</label><input id="archiveTitle" name="title" maxlength="100" placeholder="选填"><label for="archiveMessage">留言</label><textarea id="archiveMessage" name="message" maxlength="3000" rows="4" placeholder="记录小窝里的点滴…"></textarea><label class="archive-file-pick" for="archiveUploadFile">'+archiveGlyph('file')+'<span id="archiveFileLabel">选择图片、视频或文件</span></label><input id="archiveUploadFile" type="file" name="file" accept="*/*" class="file-input"><p class="muted archive-file-limit">文件最大 10 MB</p><label class="archive-consent"><input type="checkbox" name="share" value="yes" required><span>向当前小窝成员共享</span></label><button type="submit" class="primary fullbutton">发布资料</button></form></section>';
 const form=$('#archiveUploadForm'),file=$('#archiveUploadFile');
 file.onchange=()=>{const f=file.files?.[0];$('#archiveFileLabel').textContent=f?f.name+' · '+archiveSize(f.size):'选择图片、视频或文件'};
 const nonce=crypto.randomUUID();
 form.onsubmit=async ev=>{
  ev.preventDefault();if(!archiveCurrent(s)||archiveBusy)return;
  const data=new FormData(form),selected=data.get('file');
  if(selected?.size>10*1024*1024){toast('文件最大 10 MB');return}
  if(!String(data.get('title')||'').trim()&&!String(data.get('message')||'').trim()&&!selected?.size){toast('请填写留言或添加文件');return}
  data.set('nonce',nonce);const submit=ev.submitter;archiveBusy=true;submit.disabled=true;
  try{await archiveUpload(s,data);if(!archiveCurrent(s))return;s.composing=false;s.open='';s.category='all';s.q='';$('#archiveSearch').value='';archiveForm(s);archiveUpdateTabs(s);toast('资料已发布');await archiveLoad(s)}
  catch(ex){if(archiveCurrent(s)){toast(ex.message);submit.disabled=false}}finally{archiveBusy=false}
 };
}
function archiveUpdateTabs(s){
 document.querySelectorAll('[data-act="archive-filter"]').forEach(b=>{const on=b.dataset.id===s.category;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on))});
}
function archiveClear(s){
 archiveReleasePreview(s);s.rows=[];s.loaded=true;s.more=false;s.open='';archiveRenderRows(s);
}
async function archiveUpload(s,data){
 const ctrl=new AbortController,timeout=setTimeout(()=>ctrl.abort(),60000);
 moduleReads.invalidate(k=>k.startsWith('/tools/archive'));
 try{
  const r=await fetch('/api'+archivePath(s.identity),{method:'POST',headers:{Authorization:'Bearer '+s.t},body:data,signal:ctrl.signal});
  const result=await r.json();if(!r.ok)throw Object.assign(new Error(result.error||'上传失败'),{status:r.status});return result;
 }catch(ex){if(ex.name==='AbortError')throw Error('上传超时，请重试');throw ex}
 finally{clearTimeout(timeout);if(s.t===token)moduleReads.invalidate(k=>k.startsWith('/tools/archive'))}
}
async function archiveLoad(s,append=false){
 if(!archiveCurrent(s))return;
 const seq=++archiveSeq,before=append?s.rows.at(-1):null,path=archivePath(s.identity,s.category,s.q,before);
 try{
  const d=await api(path);if(!archiveCurrent(s)||seq!==archiveSeq)return;
  s.lastVerified=Date.now();const previous=JSON.stringify([s.rows,s.more,s.loaded]);s.rows=append?[...new Map([...s.rows,...d.rows].map(r=>[r.item_key,r])).values()]:d.rows;
  s.loaded=true;s.more=!!d.more;
  if(s.open&&!s.rows.some(r=>r.item_key===s.open)){archiveReleasePreview(s);s.open=''}
  if(JSON.stringify([s.rows,s.more,s.loaded])!==previous){archiveRenderRows(s);if(s.open)void archivePreview(s,s.open)}
 }catch(ex){if(archiveCurrent(s)&&seq===archiveSeq){if([401,403,404,410].includes(ex.status)){moduleReads.invalidate(k=>k.startsWith('/tools/archive'));archiveClear(s)}else if(!append&&!s.rows.length){s.loaded=true;archiveRenderRows(s)}else if(Date.now()-(s.lastVerified||0)>40000){archiveClear(s)}toast(ex.message)}}
}
async function archiveFetchBlob(s,key){
 const r=await fetch('/api'+archiveEndpoint(s,key),{headers:{Authorization:'Bearer '+s.t},cache:'no-store'});
 if(!r.ok){const ex=new Error('资料暂不可见');ex.status=r.status;throw ex}
 const blob=await r.blob();if(!archiveCurrent(s)||blob.size>10*1024*1024)throw new Error('文件暂不可用');
 return blob;
}
function archiveReleasePreview(s){
 if(s?.previewUrl){URL.revokeObjectURL(s.previewUrl);draftUrls.delete(s.previewUrl);s.previewUrl=null}
}
async function archivePreview(s,key){
 const row=s.rows.find(x=>x.item_key===key),panel=$('#archivePreview');
 if(!archiveCurrent(s)||!panel||!row||!['image','video','audio'].includes(row.kind))return;
 archiveReleasePreview(s);
 try{
  const blob=await archiveFetchBlob(s,key);if(!archiveCurrent(s)||s.open!==key||!panel.isConnected)return;
  const allowed={image:/^image\/(?:jpeg|png|webp|gif)$/,video:/^video\/(?:mp4|webm)$/,audio:/^audio\/(?:ogg|webm|mpeg|wav)$/};
  if(!allowed[row.kind].test(blob.type))throw Error('暂时无法预览');
  const url=URL.createObjectURL(blob);draftUrls.add(url);s.previewUrl=url;
  const media=document.createElement(row.kind==='image'?'img':row.kind);media.src=url;
  if(row.kind==='image')media.alt=row.title;else{media.controls=true;media.preload='metadata';if(row.kind==='video')media.playsInline=true}
  panel.replaceChildren(media);
 }catch(ex){if(archiveCurrent(s)&&s.open===key&&panel.isConnected){panel.textContent=ex.message;if([401,403,404,410].includes(ex.status)){s.rows=s.rows.filter(x=>x.item_key!==key);s.open='';archiveRenderRows(s)}}}
}
function archiveFilename(row,mime){
 const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','video/mp4':'mp4','video/webm':'webm','audio/ogg':'ogg','audio/webm':'webm','audio/mpeg':'mp3','audio/wav':'wav'}[mime];
 const base=(row.file_name||row.title||'小窝资料').replace(/[\x00-\x1f/\\]/g,'_').slice(0,120);
 return ext&&!/\.[A-Za-z\d]{1,8}$/.test(base)?base+'.'+ext:base;
}
async function archiveDownload(s,key){
 const row=s.rows.find(r=>r.item_key===key);if(!row||archiveBusy)return;archiveBusy=true;
 try{
  const blob=await archiveFetchBlob(s,key),name=archiveFilename(row,blob.type);if(!archiveCurrent(s))return;
  if(window.PuppyNative&&typeof window.PuppyNative.saveArchiveFile==='function'){
   const data=await new Promise((resolve,reject)=>{const f=new FileReader;f.onload=()=>resolve(f.result);f.onerror=reject;f.readAsDataURL(blob)});
   if(!archiveCurrent(s))return;
   if(!window.PuppyNative.saveArchiveFile(data,name))throw Error('暂时无法打开保存位置');
  }else{
   const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),20000);toast('已发起保存');
  }
 }catch(ex){if(archiveCurrent(s))toast(ex.message)}finally{archiveBusy=false}
}
async function archivePage(ctx){
 archiveReleasePreview(archiveState);
 const s={identity:ctx.identity,t:ctx.t,stamp:ctx.stamp,category:'all',q:'',rows:[],more:false,loaded:false,open:'',composing:false,previewUrl:null,lastVerified:0};
 archiveState=s;
 // A prefetch snapshot can supply the initial first screen; it is short lived,
 // session-specific and immediately revalidated. No attachments are cached.
 const hit=moduleReads.get(archivePath(s.identity)),cached=hit&&Date.now()-hit.at<=15000?hit.data:null;if(cached){s.rows=cached.rows;s.loaded=true;s.more=!!cached.more;s.lastVerified=hit.at}
 shell(sub('小窝档案',button(icon('plus'),'archive-compose','','iconbutton'))+'<div class="pagepad archive-page"><form id="archiveSearchForm" class="archive-search">'+icon('search')+'<input id="archiveSearch" type="search" maxlength="100" placeholder="搜索资料" aria-label="搜索资料"><button type="submit">搜索</button></form><div class="archive-tabs" role="group" aria-label="资料分类">'+archiveCategories.map(([k,label])=>'<button type="button"'+act('archive-filter',k)+' class="'+(k==='all'?'selected':'')+'" aria-pressed="'+String(k==='all')+'">'+e(label)+'</button>').join('')+'</div><div id="archiveComposer" hidden></div><div class="archive-toolbar"><span id="archiveCount"></span>'+button(icon('refresh'),'archive-refresh','','archive-refresh iconbutton')+'</div><div id="archiveRows"></div><button type="button" id="archiveMore" class="secondary fullbutton"'+act('archive-more')+' hidden>查看更多</button></div>');
 archiveRenderRows(s);
 $('#archiveSearchForm').onsubmit=ev=>{ev.preventDefault();if(archiveCurrent(s)){s.q=$('#archiveSearch').value.trim();s.open='';s.rows=[];s.more=false;s.loaded=false;archiveReleasePreview(s);archiveRenderRows(s);void archiveLoad(s)}};
 let debounce;$('#archiveSearch').oninput=ev=>{clearTimeout(debounce);if(!ev.target.value)debounce=setTimeout(()=>{if(archiveCurrent(s)&&s.q){s.q='';s.open='';s.rows=[];s.loaded=false;archiveLoad(s)}},100)};
 await archiveLoad(s);
 if(archiveCurrent(s))chatTimer=setInterval(async()=>{if(!archiveCurrent(s)||archiveBusy||s.composing||document.hidden||activeDialog)return;
  if(s.open){const key=s.open;try{await api(archiveEndpoint(s,key,'item'))}catch(ex){if(archiveCurrent(s)&&s.open===key&&[401,403,404,410].includes(ex.status)){archiveReleasePreview(s);s.open='';s.rows=s.rows.filter(r=>r.item_key!==key);archiveRenderRows(s)}}}
  // Refresh current visible list and access without interrupting paginated browsing.
  if(!archiveCurrent(s))return;
  if(s.rows.length<=60)await archiveLoad(s);
  else{try{await api(archivePath(s.identity,s.category,s.q));if(archiveCurrent(s))s.lastVerified=Date.now()}
   catch(ex){if(archiveCurrent(s)&&([401,403,404,410].includes(ex.status)||Date.now()-(s.lastVerified||0)>40000)){moduleReads.invalidate(k=>k.startsWith('/tools/archive'));archiveClear(s)}}}
 },20000);
}
roleModules.archive=archivePage;
roleWidgets.archive=async ctx=>{const path=archivePath(ctx.identity),data=await moduleWarm(path);return '<span class="archive-widget-summary">'+(data?.rows.length?(data.rows.length+(data.more?'+':'')+' 项资料'):'查看小窝档案')+'</span>'};
roleModuleActions['archive-compose']=()=>{const s=archiveState;if(archiveCurrent(s)){s.composing=!s.composing;archiveForm(s);if(s.composing)$('#archiveComposer').scrollIntoView({behavior:'smooth',block:'nearest'})}};
roleModuleActions['archive-filter']=key=>{const s=archiveState;if(!archiveCurrent(s)||!archiveCategories.some(x=>x[0]===key)||key===s.category)return;s.category=key;s.open='';s.rows=[];s.more=false;s.loaded=false;archiveReleasePreview(s);archiveUpdateTabs(s);archiveRenderRows(s);return archiveLoad(s)};
roleModuleActions['archive-refresh']=()=>{const s=archiveState;if(archiveCurrent(s))return archiveLoad(s)};
roleModuleActions['archive-more']=()=>{const s=archiveState;if(archiveCurrent(s)&&s.more)return archiveLoad(s,true)};
roleModuleActions['archive-open']=async key=>{
 const s=archiveState;if(!archiveCurrent(s)||archiveBusy)return;
 archiveReleasePreview(s);if(s.open===key){s.open='';archiveRenderRows(s);return}
 archiveBusy=true;
 try{const fresh=await api(archiveEndpoint(s,key,'item'));if(!archiveCurrent(s))return;
  const i=s.rows.findIndex(r=>r.item_key===key);if(i<0)return;s.rows[i]=fresh;s.open=key;archiveRenderRows(s);void archivePreview(s,key)
 }catch(ex){if(archiveCurrent(s)){if([401,403,404,410].includes(ex.status)){s.rows=s.rows.filter(r=>r.item_key!==key);archiveRenderRows(s)}toast(ex.message)}}finally{archiveBusy=false}
};
roleModuleActions['archive-download']=key=>{const s=archiveState;if(archiveCurrent(s))return archiveDownload(s,key)};
roleModuleActions['archive-favorite']=async key=>{
 const s=archiveState,row=s?.rows.find(r=>r.item_key===key);if(!archiveCurrent(s)||!row||archiveBusy)return;archiveBusy=true;
 try{await api('/tools/archive/favorite?scope='+encodeURIComponent(s.identity),'POST',{key,favorite:!row.favorite});if(!archiveCurrent(s))return;row.favorite=row.favorite?0:1;if(!row.favorite&&s.category==='favorite'){s.rows=s.rows.filter(r=>r.item_key!==key);s.open=''}archiveRenderRows(s);if(s.open)void archivePreview(s,s.open)}
 catch(ex){if(archiveCurrent(s))toast(ex.message)}finally{archiveBusy=false}
};
roleModuleActions['archive-remove']=async key=>{
 const s=archiveState,row=s?.rows.find(r=>r.item_key===key);if(!archiveCurrent(s)||!row||row.source!=='manual'||row.author!==me.uid||archiveBusy)return;
 if(!await askConfirm('移除这条资料？','此操作会从小窝档案移除你的上传资料。','移除',true)||!archiveCurrent(s))return;
 archiveBusy=true;
 try{await api('/tools/archive/remove?scope='+encodeURIComponent(s.identity),'POST',{key});if(archiveCurrent(s)){toast('已移除');archiveReleasePreview(s);s.open='';await archiveLoad(s)}}
 catch(ex){if(archiveCurrent(s))toast(ex.message)}finally{archiveBusy=false}
};
