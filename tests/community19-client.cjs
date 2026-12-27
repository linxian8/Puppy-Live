const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const snaps=new Map(),pending=new Set(),toasts=[];
const ctx={
 roleModuleActions:{},postSnapshots:snaps,postPending:pending,postRevisions:new Map(),
 token:'A',serial:1,screen:'main',param:null,
 e:s=>String(s??'').replace(/[&<>"]/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[v])),
 icon:name=>'<svg>'+name+'</svg>',act:(a,id='')=>' data-act="'+a+'" data-id="'+id+'"',
 when:()=>'刚刚',rememberPost:p=>(snaps.set(String(p.id),p),p),profileBtn:()=>'<button>头像</button>',
 toast:m=>toasts.push(m),go:(screen,id)=>calls.push(['go',screen,id]),request:async(path,method,body)=>{calls.push([path,method,body]);return {ok:true}},
 reads:{remove:k=>calls.push(['remove',k])},render:()=>{},document:{querySelectorAll:()=>[]},
};
const calls=[];
vm.createContext(ctx);vm.runInContext(fs.readFileSync('modules/community19-client.js','utf8'),ctx);
const run=s=>vm.runInContext(s,ctx);
(async()=>{
const post={id:3,title:'投票<&>',nickname:'甲',body:'一行\n换行',category:'日常交流',kind:'poll',img:'image-1',likes:1,replies:2,liked:true,poll:{choice:1,total:3,options:[{index:0,label:'茶',votes:1},{index:1,label:'咖啡',votes:2}]}};
ctx.post=post;
let html=run('communityRowMarkup(post)');assert.match(html,/投票&lt;&amp;&gt;/);assert.match(html,/一行 换行/);assert.match(html,/community-thumb/);assert.match(html,/data-community-media="image-1"/);assert.match(html,/data-act="like"/);assert.match(html,/data-act="community-comment"/);assert.match(html,/aria-pressed="true"/);assert.match(html,/3 人投票/);
ctx.post={...post,fixture:1};html=run('communityRowMarkup(post)');assert.match(html,/aria-pressed="true" disabled/);assert.match(html,/aria-label="评论" disabled/);
ctx.post=post;html=run('communityPollMarkup(post)');assert.match(html,/33%/);assert.match(html,/67%/);assert.match(html,/chosen/);assert.match(html,/已投票，可更改选择/);assert.match(html,/data-id="3:1"/);
assert.match(run('communityComposeFields()'),/投票选项（2–6 项）/);assert.match(run('communityComposeFields()'),/问答/);assert.match(run('communityComposeFields()'),/日常打卡/);
ctx.formData={get:k=>k==='kind'?'poll':'',getAll:()=>[' 茶 ',' ','咖啡']};assert.equal(JSON.stringify(run('communityComposeData(formData)')),JSON.stringify({kind:'poll',options:['茶','咖啡']}));
ctx.privateTags={role:'身份',interests:['游戏','<&>'],is_public:false};assert.equal(run('communityTagsMarkup(privateTags,false)'),'');assert.match(run('communityTagsMarkup(privateTags,true)'),/仅自己可见/);assert.match(run('communityTagsMarkup(privateTags,true)'),/&lt;&amp;&gt;/);
run('communityDraftMap().set("3","A 的草稿")');assert.equal(run('communityDraft(3)'),'A 的草稿');ctx.token='B';assert.equal(run('communityDraft(3)'),'');
ctx.post=post;run('communityRowMarkup(post)');await run('communityOpenPost(3,true)');await Promise.resolve();assert.deepEqual(calls[0],['go','post',3]);assert.equal(calls[1][0],'/posts/3/view');assert.deepEqual(calls[2],['remove','/posts?scope=history']);
const app=fs.readFileSync('client/app.js','utf8');assert.match(app,/function row\(p\)\{return communityRowMarkup\(p\)/);assert.match(app,/communityHistoryButton\(\)/);assert.match(app,/await communityHistory\(\)/);assert.match(app,/communityDraftBind\(id,form\)/);assert.match(app,/communityProfileHydrate\(id,self,stamp,t\)/);assert.match(app,/communityTagEditData\(ev.target\)/);
console.log('PASS community UI contracts: compact thumbnail/excerpt, quick actions, poll choices and results, private opt-in tags, draft account isolation, history navigation');
})().catch(e=>{console.error(e);process.exitCode=1});
