const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const app=fs.readFileSync('client/app.js','utf8');
let calls=[],html='',confirmed=[],choices=[],nodes={},listFixture=[],profile={uid:2,friend:false,friend_request:null},rel409=false,accept409=false;
const ctx={token:'T',serial:1,me:{uid:1},document:{querySelectorAll:()=>[]},button:(label,a,id,klass='')=>'<button class="'+klass+'" data-act="'+a+'" data-id="'+id+'">'+label+'</button>',act:(a,id)=>' data-act="'+a+'" data-id="'+id+'"',e:String,av:()=>'<span class="avatar"></span>',icon:()=>'<svg></svg>',sub:x=>x,hydrate:()=>{},shell:v=>{html=v;nodes={};if(v.includes('id="peopleRows"'))nodes['#peopleRows']={innerHTML:''};if(v.includes('id="addUidForm"')){nodes['#addUidForm']={elements:{uid:{value:''}},dataset:{}};nodes['#addUidResult']={innerHTML:''}}},$:k=>nodes[k]||null,reads:{get:()=>null,remove:()=>{}},viewApi:async()=>[],empty:x=>x,modulePeek:()=>[],toast:msg=>calls.push(['toast',msg]),render:async()=>calls.push(['render']),askConfirm:async(...args)=>{calls.push(['confirm',args[0]]);return confirmed.shift()},chooseAction:async(...args)=>{calls.push(['choice',args[0]]);return choices.shift()},api:async(p,m,d)=>{calls.push(['api',p,m,d]);if(p==='/users/2')return profile;if(p==='/users/1/friends'||p==='/users/1/following'||p==='/users/1/followers')return listFixture;if(p.startsWith('/users?q='))return [{uid:12345678,nickname:'查到的用户',following:0,follows_me:1,friend:0,friend_request:null}];if(p==='/friends/requests')return [{uid:2,nickname:'收到',direction:'incoming'},{uid:3,nickname:'发出',direction:'outgoing'}];if(rel409&&p==='/users/2/friend'&&m==='DELETE'){let er=new Error('active relation');er.status=409;throw er};if(accept409&&p==='/users/2/friend'&&m==='PUT'){let er=new Error('stale');er.status=409;throw er};return {ok:true}}};
vm.createContext(ctx);
vm.runInContext(app.slice(app.indexOf('function friendButton('),app.indexOf('async function blocks(')),ctx);
(async()=>{
 const label=p=>vm.runInContext("friendButton("+JSON.stringify(p)+")",ctx),perform=action=>vm.runInContext("friendAction('2','"+action+"')",ctx);
 assert.match(label({uid:2,following:true,follows_me:true,friend:false}),/加好友/);
 assert.match(label({uid:2,following:false,follows_me:false,friend:true}),/已是好友/);
 assert.match(label({uid:2,friend_request:'incoming'}),/回应申请/);
 assert.match(label({uid:2,friend_request:'outgoing'}),/已申请/);
 await vm.runInContext("people('1:new')",ctx);
 assert.match(html,/添加好友/);assert.match(html,/输入 8 位 UID/);
 assert.match(nodes['#peopleRows'].innerHTML,/收到的申请/);assert.match(nodes['#peopleRows'].innerHTML,/发出的申请/);assert.match(nodes['#peopleRows'].innerHTML,/friend-accept/);assert.match(nodes['#peopleRows'].innerHTML,/撤回/);assert.match(nodes['#peopleRows'].innerHTML,/忽略/);
 calls=[];const form=nodes['#addUidForm'];form.elements.uid.value='12345';await form.onsubmit({preventDefault(){}});assert.equal(calls.length,0);assert.match(nodes['#addUidResult'].innerHTML,/8 位 UID/);
 form.elements.uid.value='12345678';await form.onsubmit({preventDefault(){}});assert.equal(calls[0][1],'/users?q=12345678&exact=uid');assert.match(nodes['#addUidResult'].innerHTML,/查到的用户/);assert.match(nodes['#addUidResult'].innerHTML,/people-follow/);assert.match(nodes['#addUidResult'].innerHTML,/加好友/);
 listFixture=[{uid:1,nickname:'我',following:0,friend:0},{uid:2,nickname:'甲',following:1,follows_me:1,friend:1},{uid:3,nickname:'乙',following:0,friend:0,friend_request:'incoming'}];
 for(const type of ['friends','following','followers']){await vm.runInContext("people('1:"+type+"')",ctx);const rows=nodes['#peopleRows'].innerHTML;assert.match(rows,/互关/);assert.match(rows,/已是好友/);assert.match(rows,/回应申请/);assert.ok(!rows.includes('data-id="1:'));assert.ok(!rows.includes('data-act="friend-action" data-id="1"'))}
 calls=[];await vm.runInContext("peopleFollow('2:remove')",ctx);assert.ok(calls.some(x=>x[1]==='/users/2/follow'&&x[2]==='DELETE'));

 calls=[];await perform('friend-action');assert.equal(calls[1][1],'/users/2/friend');assert.equal(calls[1][2],'PUT');
 calls=[];profile.friend_request='incoming';await perform('friend-accept');assert.equal(calls[0][3].accept,true);
 calls=[];await perform('friend-dismiss');assert.equal(calls[1][1],'/users/2/friend?pending_only=1');assert.equal(calls[1][2],'DELETE');
 calls=[];profile.friend_request='outgoing';confirmed=[true];await perform('friend-action');assert.ok(calls.some(x=>x[1]==='/users/2/friend?pending_only=1'));
 calls=[];profile.friend_request=null;profile.friend=true;confirmed=[true,false];rel409=true;await perform('friend-action');assert.equal(calls.filter(x=>x[0]==='confirm').length,2);assert.equal(calls.some(x=>x[1]==='/users/2/friend?end_relations=1'),false);
 calls=[];confirmed=[true,true];await perform('friend-action');assert.equal(calls.some(x=>x[1]==='/users/2/friend?end_relations=1'),true);
 calls=[];profile.friend=false;accept409=true;await perform('friend-accept');assert.ok(calls.some(x=>x[0]==='toast'&&x[1]==='stale'));
 assert.ok(!app.includes('互相关注成为好友'));
 assert.ok(app.includes("Boolean(p.friend),allow=friend||!d.greeted"));
 assert.ok(app.includes("if(!p.friend){shell(sub('建立 Puppy 关系')"));
 assert.ok(app.includes("tree_notice:true"));
 console.log('PASS independent friend UI states; request inbox; send/accept/dismiss/withdraw; stale accept error; relation deletion requires second confirmation; chat and relation friend gating; tree notice');
})().catch(e=>{console.error(e);process.exitCode=1})
