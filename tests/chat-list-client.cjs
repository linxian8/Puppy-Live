const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const handlers={},calls=[],timers=new Map;let timerSeq=0,now=0,dialogChoice=null;
const makeCache=data=>({data,get(){return {data:this.data}},invalidate(){},put(k,v){this.data=v}});
const readCache=makeCache([{uid:2,nickname:'旧好友',created:1,unread:3,friend:1},{uid:3,nickname:'新好友',created:2,unread:0,friend:1}]);
const groupsCache=makeCache([{owner:2,nickname:'同一用户的群',group:true,created:3,unread:0}]);
const esc=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const ctx={window:{strangerList:[],addEventListener:(name,fn)=>handlers[name]=fn},document:{addEventListener:(name,fn)=>handlers[name]=fn,querySelector:()=>null},token:'t1',serial:1,screen:'main',tab:'chat',activeDialog:null,refreshTimer:null,Date:{now:()=>now},scrollY:55,reads:readCache,moduleReads:groupsCache,modulePeek:()=>groupsCache.data,chooseAction:async(title,choices)=>{calls.push({title,choices});return dialogChoice},api:async(path,method,body)=>{calls.push({path,method,body});return {ok:true,pinned_at:body.action==='pin'?600:0,marked_unread:body.action==='unread'?1:0}},render:async()=>calls.push('render'),scrollTo:(x,y)=>calls.push(['scroll',x,y]),toast:s=>calls.push(s),setTimeout:fn=>{const id=++timerSeq;timers.set(id,fn);return id},clearTimeout:id=>timers.delete(id),e:esc,av:p=>'<span>'+esc(p.nickname)+'</span>',when:()=> '刚刚',act:(a,id)=>' data-act="'+a+'" data-id="'+esc(id)+'"',roleModuleActions:{},icon:x=>x};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('modules/chat-list-client.js','utf8'),ctx);
vm.runInContext(fs.readFileSync('modules/group-client.js','utf8').split('function groupBubbles')[0],ctx);
const run=code=>vm.runInContext(code,ctx);
const row={isConnected:true,dataset:{chatListKind:'dm',chatListId:'2',chatListTitle:'甲好友',chatListPinned:'0',chatListUnread:'1'}};
const event=overrides=>({target:{closest:()=>row},button:0,isPrimary:true,pointerId:1,clientX:20,clientY:20,preventDefault(){this.prevented=true},stopImmediatePropagation(){this.stopped=true},...overrides});
const tick=()=>new Promise(setImmediate);
(async()=>{
 assert.deepEqual(JSON.parse(JSON.stringify(run("chatListOrder([{uid:1,created:10},{owner:3,group:true,created:20,pinned_at:5},{uid:2,created:30}]).map(x=>x.owner||x.uid)"))),[3,2,1]);
 assert.equal(run('chatListUnread({unread:2,marked_unread:1})'),2);assert.equal(run('chatListUnread({unread:0,marked_unread:1})'),1);
 assert.match(run('chatListDmRow({uid:2,nickname:"<好友>",pinned_at:2,marked_unread:1})'),/chat-list-pinned.*data-chat-list-kind="dm"/);
 assert.match(run('chatListDmRow({uid:2,nickname:"<好友>",pinned_at:2,marked_unread:1})'),/chat-list-unread-dot/);
 assert.match(run('groupRow({owner:2,nickname:"群",member_count:2,unread:4,pinned_at:2})'),/chat-list-kind="group".*chat-list-pin.*unread">4/);
 run('chatListInstall()');handlers.pointerdown(event());assert.equal(timers.size,1);
 handlers.pointermove(event({clientY:75}));assert.equal(timers.size,0);assert.equal(calls.length,0);
 // Hold: menu shows both actions, normal click will be suppressed.
 dialogChoice='pin';handlers.pointerdown(event());for(const [id,fn] of timers){timers.delete(id);fn()}
 await tick();
 assert.equal(calls[0].title,'甲好友');assert.equal(calls[0].choices[0].label,'置顶');assert.equal(calls[0].choices[1].label,'标为已读');
 assert.equal(calls[1].path,'/chat-list/dm/2');assert.equal(calls[1].body.action,'pin');assert.equal(readCache.data[0].pinned_at,600);assert.deepEqual(calls[3],['scroll',0,55]);
 now=2000;handlers.pointerup(event());const click=event();handlers.click(click);assert.ok(click.stopped,'releasing after a long hold must suppress navigation');
 calls.length=0;handlers.pointerdown(event());handlers.pointerup(event());const normalClick=event();handlers.click(normalClick);assert.ok(!normalClick.stopped);assert.equal(timers.size,0);
 row.dataset.chatListPinned='1';dialogChoice='read';
 handlers.contextmenu(event());await tick();assert.equal(calls[0].choices[0].label,'取消置顶');assert.equal(calls[1].body.action,'read');assert.equal(readCache.data.find(x=>x.uid===2).unread,0);
 calls.length=0;row.dataset.chatListKind='group';row.dataset.chatListUnread='0';dialogChoice='unread';handlers.keydown(event({key:'F10',shiftKey:true}));await tick();assert.equal(calls[0].choices[1].label,'标为未读');assert.equal(calls[1].path,'/chat-list/group/2');assert.equal(groupsCache.data[0].marked_unread,1);
 // Clear confirmation must precede all API/cache modifications; keep the
 // row pinned, clear snippet and unread state, and purge sensitive media.
 calls.length=0;row.dataset.chatListKind='dm';row.dataset.chatListUnread='1';dialogChoice='clear';
 readCache.data[0]={...readCache.data[0],body:'old private',img:'img',last_id:42,pinned_at:600,marked_unread:1,unread:2};
 let accepted=false,purged=0;
 ctx.askConfirm=async(...args)=>{calls.push({confirm:args});return accepted};
 ctx.clearMedia=()=>purged++;
 ctx.api=async(path,method,body)=>{calls.push({path,method,body});return{ok:true,pinned_at:600,marked_unread:0,cleared_after:42,cleared_at:5000}};
 handlers.contextmenu(event());await tick();assert.equal(calls[0].choices[0].iconMarkup.includes('svg'),true);assert.equal(calls[0].choices[2].label,'清空聊天记录');assert.equal(calls[1].confirm[0],'清空聊天记录？');assert.equal(calls.length,2);assert.equal(readCache.data[0].body,'old private');assert.equal(purged,0);
 calls.length=0;accepted=true;handlers.contextmenu(event());await tick();assert.equal(calls[2].body.action,'clear');assert.equal(purged,1);assert.equal(readCache.data[0].body,'');assert.equal(readCache.data[0].img,null);assert.equal(readCache.data[0].pinned_at,600);assert.equal(readCache.data[0].unread,0);
 // Synchronization and state changes from a switched account are discarded.
 calls.length=0;ctx.chooseAction=async()=>{ctx.token='t2';return 'pin'};handlers.contextmenu(event());await tick();assert.equal(calls.length,0);
 console.log('PASS chat-list simulated pointer, scrolling cancellation, click suppression, sorting, pin/unread labels, cache and account-switch checks');
})().catch(e=>{console.error(e);process.exitCode=1});
