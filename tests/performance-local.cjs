const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
require('../client/cache.js');
(async()=>{
 let now=1000,network=0,resolve;
 const cache=new PuppyModuleCache({clock:()=>now,maxAge:45000});
 cache.select('A');
 const fetcher=()=>{network++;return new Promise(r=>resolve=r)};
 const a=cache.fresh('/groups',fetcher),b=cache.fresh('/groups',fetcher);
 await Promise.resolve();assert.equal(network,1);resolve([{owner:1,nickname:'示例狗狗群'}]);await Promise.all([a,b]);
 const local=cache.peek('/groups');local[0].nickname='Changed';
 assert.equal(cache.peek('/groups')[0].nickname,'示例狗狗群');
 let release;const old=cache.fresh('/groups',()=>new Promise(r=>release=r));await Promise.resolve();
 assert.equal(cache.peek('/groups')[0].nickname,'示例狗狗群');
 cache.select('B');release([{owner:1}]);await old;assert.equal(cache.peek('/groups'),null);
 cache.put('/tools/task?scope=owner',{items:[]});cache.put('/tools/store?identity=owner',{balance:12});cache.invalidate(k=>k.includes('/task'));assert.equal(cache.peek('/tools/task?scope=owner'),null);assert.equal(cache.peek('/tools/store?identity=owner').balance,12);
 now+=45001;assert.equal(cache.peek('/tools/store?identity=owner'),null);
 // Store first render with unresolved network, with and without local data.
 let html='',pending,hit={relation:{id:12},balance:20,products:[],tickets:[]};
 const ctx={roleModules:{},roleWidgets:{},roleModuleActions:{},serial:1,token:'A',screen:'role-tool',param:'store|dog:12',e:String,av:()=>'',icon:()=>'',button:(label,a,id)=>'<button>'+label+'</button>',hydrate:()=>{},shell:v=>html=v,sub:()=>'',toast:()=>{},$:()=>null,clearInterval:()=>{},setInterval:()=>1,modulePeek:()=>hit,api:()=>new Promise(r=>pending=r)};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync('modules/store-client.js','utf8'),ctx);
 const start=()=>vm.runInContext("roleModules.store({identity:'dog:12',owner:false,stamp:1,t:'A',title:'主人的商店'})",ctx);
 let p=start();assert.match(html,/20/);assert.match(html,/货架/);assert.match(html,/我的票夹/);assert.doesNotMatch(html,/sk-block/);pending({...hit,balance:25});await p;assert.match(html,/25/);
 hit=null;p=start();assert.match(html,/我的 Puppy 币/);assert.match(html,/货架/);assert.match(html,/我的票夹/);assert.doesNotMatch(html,/sk-block/);vm.runInContext("roleModuleActions['store-tab']('tickets')",ctx);assert.match(html,/我的票夹/);pending({relation:{id:12},balance:30,products:[],tickets:[]});await p;assert.match(html,/30/);assert.match(html,/还没有兑换记录/);
 // Cache policy intentionally excludes precise coordinates, contract bodies, status details and group histories.
 const app=fs.readFileSync('client/app.js','utf8'),policy=app.match(/function moduleCacheable\(p\)\{[^\n]*\}/)[0];
 const fn=vm.runInNewContext(policy+';moduleCacheable');
 for(const path of ['/groups','/tools/location/summary?role=owner','/tools/task/summary?scope=owner','/tools/task/calendar?scope=dog%3A12&month=2026-12','/tools/store?identity=owner','/tools/contract?identity=owner','/tools/contract?identity=dog%3A12','/tree/1'])assert.equal(fn(path),true);
 for(const path of ['/groups/1','/tools/location?role=owner','/tools/contract/1','/tools/contract/1/voice','/api/chat-search?q=test','/tools/status?identity=owner','/tools/task/1/2/once/photo'])assert.equal(fn(path),false);
 console.log('PASS local-first: in-flight reuse, copy isolation, account switch, expiry, selective invalidation, immediate store tabs/balance, background refresh and sensitive-data exclusions');
})().catch(e=>{console.error(e);process.exitCode=1});
