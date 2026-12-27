const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const app=fs.readFileSync('client/app.js','utf8'),group=fs.readFileSync('modules/group-client.js','utf8');
const htmlEscape=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const ctx={token:'one',serial:1,param:'',me:{uid:1,nickname:'自己'},go:(...x)=>ctx.calls.push(x),calls:[],act:(a,id)=>' data-act="'+a+'" data-id="'+htmlEscape(id)+'"',e:htmlEscape,av:p=>'<span>'+htmlEscape(p.nickname)+'</span>',icon:p=>'<svg data-icon="'+p+'"></svg>',button:(x,a,id)=>'<button data-act="'+a+'" data-id="'+id+'">'+x+'</button>',groupAvatar:()=>'<svg class="group-avatar"></svg>',when:()=>'刚刚',empty:x=>x,chooseAction:()=>{},modulePeek:()=>[{direction:'incoming'}],updateFriendRequestCount:()=>{},hydrate:()=>{},sub:x=>x,shell:x=>{ctx.html=x;ctx.nodes['#chatSearchForm']={};ctx.nodes['#chatSearchResults']={innerHTML:''}},FormData:class{get(){return ctx.input}},api:async p=>{ctx.calls.push(['api',p]);return {contacts:[{uid:2,nickname:'测试联系人',friend:1}],groups:[],messages:[]}},setTimeout:()=>{}};
ctx.nodes={'#chatmenu':{innerHTML:''}};
ctx.$=k=>ctx.nodes[k];
vm.createContext(ctx);
vm.runInContext(app.slice(app.indexOf('function friendRequestCount(){'),app.indexOf('function chatAdd(){')),ctx); // Replace the request refresh to keep it deterministic in this mock.
vm.runInContext("updateFriendRequestCount=()=>{}",ctx);
vm.runInContext(app.slice(app.indexOf('function chatAdd(){'),app.indexOf('async function chat(id){')),ctx);
vm.runInContext(group.slice(group.indexOf('function groupBubbles('),group.indexOf('async function groupHydrate(')),ctx);
(async()=>{
 vm.runInContext('chatAdd()',ctx);
 const menu=ctx.nodes['#chatmenu'].innerHTML;
 assert.match(menu,/添加好友/);assert.match(menu,/好友列表/);assert.match(menu,/我的群聊/);assert.match(menu,/newFriendCount/);assert.match(menu,/personPlus/);assert.match(menu,/contacts/);assert.match(menu,/group/);assert.doesNotMatch(menu,/查找用户|新朋友/);
 const rows=vm.runInContext('chatSearchRows({contacts:[{uid:2,nickname:"好友",friend:1}],groups:[{owner:3,nickname:"群聊",member_count:2}],messages:[{kind:"dm",conversation:2,id:5,nickname:"好友",sender:"自己",preview:"<script>"}]})',ctx);
 assert.match(rows,/data-act="chat-open" data-id="2"/);assert.match(rows,/data-act="group-open" data-id="3"/);assert.match(rows,/data-act="chat-search-result" data-id="dm:2:5"/);assert.ok(!rows.includes('<script>'));assert.match(rows,/&lt;script&gt;/);
 vm.runInContext('openMatchedChat("dm:2:5")',ctx);assert.deepEqual(ctx.calls.pop(),['chat-history','dm:2:5']);
 vm.runInContext('openMatchedChat("group:3:8")',ctx);assert.deepEqual(ctx.calls.pop(),['chat-history','group:3:8']);
 const node={classList:{add:()=>{},remove:()=>{}},scrollIntoView:()=>{ctx.scrolled=true}};
 ctx.log={querySelector:q=>q==='[data-chat-message-id="8"]'?node:null};
 assert.equal(vm.runInContext('focusMatchedChatMessage("group",3,log)',ctx),true);assert.equal(ctx.scrolled,true);
 const avatar=vm.runInContext('chatAvatar(me,me.uid)',ctx);assert.match(avatar,/data-act="profile" data-id="1"/);
 const g=vm.runInContext('groupBubbles([{id:1,src:1,nickname:"自己",body:"a"},{id:2,src:2,nickname:"好友",body:"b"}])',ctx);
 assert.match(g,/data-act="profile" data-id="1"/);assert.match(g,/data-act="profile" data-id="2"/);
 await vm.runInContext('chatSearch()',ctx);assert.match(ctx.html,/搜索聊天/);assert.match(ctx.html,/联系人、群聊或聊天记录/);
 ctx.input='搜索';ctx.nodes['#chatSearchForm'].onsubmit({preventDefault(){}});await new Promise(setImmediate);assert.ok(ctx.calls.some(c=>c[1]==='/chat-search?q=%E6%90%9C%E7%B4%A2'));assert.match(ctx.nodes['#chatSearchResults'].innerHTML,/测试联系人/);
 assert.match(app,/screen==='chat'\?\[\{label:'访问主页'/);
 assert.match(app,/m.src!==me.uid\?chatAvatar\(p,id\)/);assert.match(app,/m.src===me.uid\?chatAvatar\(me,me.uid\)/);
 console.log('PASS chat search local page, three menu items, badge, profile avatars, escaped results and matching conversation navigation')
})().catch(e=>{console.error(e);process.exitCode=1})
