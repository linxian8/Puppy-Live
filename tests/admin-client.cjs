const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('client/admin.js','utf8');
const nodes={},calls=[];
const node=()=>({innerHTML:'',textContent:'',isConnected:true,classList:{add(){},remove(){}},focus(){}});
const root=node(),toast=node();
root.replaceChildren=()=>{root.innerHTML=''};
root.addEventListener=(kind,fn)=>{if(kind==='click')root.clickHandler=fn};
let rootHtml='';
Object.defineProperty(root,'innerHTML',{get(){return rootHtml},set(v){
 rootHtml=v;
 if(v.includes('id="adminLogin"')){
  const f=node();f.elements={key:{value:''}};f.querySelector=()=>f.error||(f.error=node());nodes.adminLogin=f;
 }
 if(v.includes('id="adminContent"')){
  const content=node();nodes.adminContent=content;
  Object.defineProperty(content,'innerHTML',{get(){return content.markup||''},set(x){content.markup=x;if(x.includes('id="adminFilters"')){
   const f=node();f.elements={q:{value:''},status:{value:''}};f.requestSubmit=()=>f.onsubmit({preventDefault(){}});nodes.adminFilters=f;nodes.rowCount=node();nodes.adminRows=node();nodes.adminPages=node();
  }}})
 }
}});
nodes.adminRoot=root;nodes.adminToast=toast;
let failAuth=false;
const fetch=async(url,opt)=>{
 calls.push({url,opt});
 const path=url.replace(/^\/api\/admin/,'');let value,status=200;
 if(path==='/login'){value={token:'admin-token',expires:99999999}}
 else if(failAuth){value={error:'会话过期'};status=401}
 else if(path==='/stats')value={users:2,suspended_users:1,posts:3,hidden_posts:0,reports_pending:1,feedback_pending:1,announcements_active:1};
 else if(path.startsWith('/users?'))value={items:[{uid:12345678,nickname:'<img onerror=evil>',bio:'<script>x</script>',suspended:0,created:1}],total:1};
 else if(path.startsWith('/feedback?'))value={items:[{id:1,uid:12345678,nickname:'test',body:'<svg onload=evil>',status:'pending',created:1}],total:1};
 else if(path.startsWith('/announcements?'))value={items:[{id:1,title:'<b>标题</b>',body:'<script>bad</script>',type:'update',active:1,popup:1,min_version:17,max_version:18,updated:2}],total:1};
 else value={ok:true};
 return {ok:status<400,status,json:async()=>value};
};
const ctx={document:{getElementById:k=>nodes[k],activeElement:null},window:{addEventListener(){}},fetch,URLSearchParams,AbortController,Date,setTimeout:()=>1,clearTimeout(){},console};
vm.createContext(ctx);vm.runInContext(source,ctx);
const click=async dataset=>root.clickHandler({target:{closest:()=>({disabled:false,dataset})},preventDefault(){}});
const tick=()=>new Promise(setImmediate);
(async()=>{
 assert.match(rootHtml,/管理员身份验证/);nodes.adminLogin.elements.key.value='secret-for-fixture';
 await nodes.adminLogin.onsubmit({preventDefault(){},currentTarget:nodes.adminLogin,submitter:{disabled:false}});
 assert.equal(calls[0].url,'/api/admin/login');assert.equal(JSON.parse(calls[0].opt.body).key,'secret-for-fixture');assert.equal(calls[1].opt.headers.Authorization,'Bearer admin-token');
 assert.match(nodes.adminContent.innerHTML,/待处理举报/);assert.match(nodes.adminContent.innerHTML,/注册账号/);
 await click({tab:'users'});await tick();assert.match(nodes.adminRows.innerHTML,/&lt;img onerror=evil&gt;/);assert.doesNotMatch(nodes.adminRows.innerHTML,/<script>/);assert.match(nodes.adminRows.innerHTML,/暂停访问/);
 await click({tab:'feedback',status:'pending'});await tick();assert.match(calls.at(-1).url,/status=pending/);assert.match(nodes.adminRows.innerHTML,/&lt;svg onload=evil&gt;/);
 await click({tab:'announcements'});await tick();assert.match(nodes.adminRows.innerHTML,/版本 17 — 18/);assert.match(nodes.adminRows.innerHTML,/停止展示/);assert.doesNotMatch(nodes.adminRows.innerHTML,/<script>/);
 failAuth=true;await click({action:'refresh'});await tick();assert.match(rootHtml,/管理员会话已过期/);assert.doesNotMatch(rootHtml,/账号管理/);
 assert.ok(!source.includes('localStorage')&&!source.includes('sessionStorage'));
 assert.match(source,/cache:'no-store'/);
 console.log('PASS admin local UI login, authenticated dashboard, tab filters, escaped records, version-targeted announcement and expired-session clearing')
})().catch(e=>{console.error(e);process.exitCode=1})
