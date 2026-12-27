const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
(async()=>{
 const calls=[],toasts=[],urls=[],released=[],renders=[],saved=[],baseRow={item_key:'m:1',source:'manual',kind:'file',title:'一次 <资料>',message:'内容 <script>',author:17,author_name:'某人',created:Date.now(),file_name:'test.txt',mime:'application/octet-stream',bytes:5,favorite:0};
 const nodes={};for(const key of ['#archiveRows','#archiveSearchForm','#archiveSearch','#archiveMore','#archiveCount','#archiveComposer','#archivePreview'])nodes[key]={innerHTML:'',hidden:false,textContent:'',value:'',isConnected:true};
 let hit=null,data={rows:[baseRow],more:false},deferred=null,failure=null;
 const e=s=>String(s??'').replace(/[&<>"]/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[x]));
 const ctx={roleModules:{},roleWidgets:{},roleModuleActions:{},serial:1,token:'acct-A',me:{uid:17},screen:'role-tool',param:'archive|dog:12',e,
  act:(a,b='')=>' data-act="'+e(a)+'" data-id="'+e(b)+'"',button:(text,a,id,cl)=>'<button data-act="'+a+'" data-id="'+e(id)+'">'+text+'</button>',sub:(t,right)=>'<h2>'+t+'</h2>'+right,icon:s=>'<svg>'+s+'</svg>',toolIcon:s=>s,
  shell:html=>renders.push(html),$:sel=>nodes[sel]||null,toast:t=>toasts.push(t),document:{querySelectorAll:()=>[],createElement:()=>({click(){}}),hidden:false},setInterval:()=>1,clearInterval(){},setTimeout,clearTimeout,Date,chatTimer:0,activeDialog:null,
  moduleReads:{get:()=>hit,invalidate:p=>calls.push(['invalidate'])},moduleWarm:async()=>data,draftUrls:new Set(),URL:{createObjectURL:b=>(urls.push(b),'blob:fixture'),revokeObjectURL:u=>released.push(u)},
  api:(path,method='GET',body)=>{calls.push([path,method,body,ctx.token]);if(failure)return Promise.reject(failure);if(deferred){const d=deferred;deferred=null;return d}return Promise.resolve(path.includes('/item/')?baseRow:method==='GET'?data:{ok:true})},
  fetch:async(path,opts)=>{calls.push([path,'fetch',opts,ctx.token]);return {ok:true,blob:async()=>new Blob(['hello'],{type:'application/octet-stream'})}},Blob,FormData,AbortController,FileReader:class{readAsDataURL(){this.result='data:application/octet-stream;base64,aGVsbG8=';this.onload()}},window:{PuppyNative:{saveArchiveFile:(data,name)=>{saved.push([data,name]);return true}}},
  askConfirm:async()=>true,crypto:require('node:crypto').webcrypto
 };
 vm.createContext(ctx);vm.runInContext(fs.readFileSync('modules/archive-client.js','utf8'),ctx);
 const run=x=>vm.runInContext(x,ctx);
 const page=()=>run("roleModules.archive({identity:'dog:12',t:token,stamp:serial})");
 // Layout, tabs and entry point load without data. Unsafe values are text, not HTML.
 let resolve;deferred=new Promise(r=>resolve=r);const first=page();assert.match(renders.at(-1),/小窝档案/);assert.match(renders.at(-1),/收藏/);assert.equal(nodes['#archiveRows'].innerHTML.includes('<资料>'),false);resolve(data);await first;
 assert.match(nodes['#archiveRows'].innerHTML,/一次 &lt;资料&gt;/);assert.doesNotMatch(nodes['#archiveRows'].innerHTML,/<script>/);
 assert.equal(calls[0][0],'/tools/archive?scope=dog%3A12');
 // Selecting a record first verifies source permission; generic content isn't loaded inline.
 await run("roleModuleActions['archive-open']('m:1')");assert.match(nodes['#archiveRows'].innerHTML,/保存文件/);assert.ok(!calls.some(c=>c[1]==='fetch'));
 await run("roleModuleActions['archive-download']('m:1')");
 assert.equal(calls.find(c=>c[1]==='fetch')[2].headers.Authorization,'Bearer acct-A');
 assert.deepEqual(saved,[['data:application/octet-stream;base64,aGVsbG8=','test.txt']]);
 await run("roleModuleActions['archive-favorite']('m:1')");assert.ok(calls.some(c=>c[0].includes('/favorite')&&c[2].favorite));
 await run("roleModuleActions['archive-filter']('favorite')");assert.ok(calls.some(c=>c[0].includes('category=favorite')));
 nodes['#archiveSearch'].value='标题';nodes['#archiveSearchForm'].onsubmit({preventDefault(){}});await new Promise(r=>setImmediate(r));assert.ok(calls.some(c=>c[0].includes('&q='+encodeURIComponent('标题'))));
 // Old cache cannot show another account or a stale snapshot; fresh cache immediately revalidates.
 hit={at:Date.now()-16000,data:{rows:[{...baseRow,title:'旧缓存'}]}};
 let oldResolve;deferred=new Promise(r=>oldResolve=r);const old=page();assert.doesNotMatch(nodes['#archiveRows'].innerHTML,/旧缓存/);oldResolve(data);await old;
 hit={at:Date.now(),data:{rows:[{...baseRow,title:'缓存首屏'}]}};
 let refreshResolve;deferred=new Promise(r=>refreshResolve=r);const refresh=page();assert.match(nodes['#archiveRows'].innerHTML,/缓存首屏/);
 ctx.token='acct-B';ctx.serial++;refreshResolve(data);await refresh;assert.equal(run('archiveCurrent()'),false);
 // Reopening under a new account renders only the new scope; 403 clears visible results.
 hit=null;data={rows:[],more:false};await page();assert.doesNotMatch(nodes['#archiveRows'].innerHTML,/缓存首屏|一次 &lt;资料&gt;/);
 data={rows:[baseRow],more:false};await page();failure=Object.assign(new Error('不可见'),{status:403});await run("roleModuleActions['archive-refresh']()");assert.doesNotMatch(nodes['#archiveRows'].innerHTML,/一次 &lt;资料&gt;/);assert.equal(run('archiveState.rows.length'),0);
 console.log('PASS archive client: local shell, filters/search, escape, scoped cache, fresh access, download, favorites, account switch, revoked access');
})().catch(e=>{console.error(e);process.exit(1)});
