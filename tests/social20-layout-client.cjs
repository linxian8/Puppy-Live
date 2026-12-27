'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const app=fs.readFileSync('client/app.js','utf8'),system=fs.readFileSync('modules/system-message-client.js','utf8'),layout=fs.readFileSync('modules/zzy-social20-layout.css','utf8');
const history=[],nodes=new Map();
let unread=7,dmResolve,groupResolve,sysResolve;
const pendingDM=new Promise(r=>dmResolve=r),pendingGroups=new Promise(r=>groupResolve=r),pendingSystem=new Promise(r=>sysResolve=r);
const ctx={token:'t',serial:1,screen:'main',tab:'chat',window:{},roleModuleActions:{},
 icon:k=>'<svg data-test-icon="'+k+'"></svg>',act:a=>' data-act="'+a+'"',button:(k,a)=>'<button data-act="'+a+'">'+k+'</button>',
 chatAddButton:()=>'<button data-act="chat-add">加号</button>',chatListHeading:()=>'<h2>消息</h2>',groupRow:g=>'<div class="group-fixture">'+g.nickname+'</div>',
 chatListDmRow:p=>'<button class="dm-fixture">'+p.nickname+'</button>',chatListOrder:a=>a,chatListUnread:p=>p.unread||0,
 groupList:()=>pendingGroups,modulePeek:p=>p==='/groups'?[{group:true,nickname:'旧群'}]:{unread,rows:[]},
 moduleReads:{get:()=>null},reads:{get:()=>null},maintenanceVersion:()=>20,viewApi:()=>pendingDM,api:async()=>pendingSystem,
 updateFriendRequestCount:()=>{},chatListNav:()=>{},groupListMark:()=>{},chatListHolding:()=>false,hydrate:()=>{},
 shell:html=>{history.push(html);nodes.set('#systemInboxBadge',{innerHTML:''});nodes.set('#chatlist',{innerHTML:''})},
 $:q=>nodes.get(q),empty:()=>'',e:s=>String(s)};
vm.createContext(ctx);
vm.runInContext(system,ctx);
vm.runInContext(app.slice(app.indexOf('function chatInboxEntries('),app.indexOf('function friendRequestCount()')),ctx);
const run=s=>vm.runInContext(s,ctx),show=()=>history.at(-1);
async function main(){
 const task=run('chats()');
 const first=show();
 assert.match(first,/class="chat-inbox-grid"[^>]*><button[^>]+data-act="strangers"/);
 assert.match(first,/<strong>陌生人消息<\/strong><\/button><button[^>]+data-act="system-messages"/);
 assert.match(first,/id="systemInboxBadge"><span class="unread">7<\/span>/);
 assert.doesNotMatch(first,/查看收到的打招呼|好友申请、任务与公告|data-test-icon="chevron"/);
 assert.equal((first.match(/chat-inbox-grid/g)||[]).length,1);
 dmResolve([{friend:false,nickname:'陌生用户',unread:104,body:'不得在入口暴露的私聊摘要'},{friend:true,nickname:'好友',unread:1}]);await task;
 const second=show();
 assert.match(second,/<strong>陌生人消息<\/strong><span class="unread">99\+<\/span>/);
 assert.match(second,/好友/);assert.match(second,/旧群/);assert.doesNotMatch(second,/不得在入口暴露|陌生用户/);
 groupResolve([{group:true,nickname:'新群'}]);await new Promise(setImmediate);
 assert.match(nodes.get('#chatlist').innerHTML,/新群/);
 unread=101;sysResolve({unread});await new Promise(setImmediate);
 assert.match(nodes.get('#systemInboxBadge').innerHTML,/99\+/);
 assert.equal(ctx.window.strangerList.length,1);
 assert.match(layout,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(layout,/\.device-detail-actions>\.device-detail-row\[data-act="device-official"\][\s\S]*?margin:0;padding:13px var\(--lg-row-inset\)/);
 assert.match(layout,/\.rel-section>\.rel-section-head,[\s\S]+padding-inline:var\(--lg-row-inset\)/);
 assert.match(layout,/--lg-row-inset:16px/);assert.match(layout,/--lg-row-inset:13px/);
 const generated=fs.readFileSync('client/tools.css','utf8');
 assert.ok(generated.includes(layout),'layout stylesheet assembled into local bundle');
 console.log('PASS compact chat entries on initial and hydrated list, destination actions, capped live badges, no exposed preview, group refresh, shared alignment and local stylesheet');
}
main().catch(err=>{console.error(err);process.exitCode=1});
