const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const relation={id:12,dog_name:'小狗',balance:20}, data={relation,balance:20,products:[],tickets:[],members:[relation]};
 let html='',calls=[];
 const ctx={roleModules:{},roleWidgets:{},roleModuleActions:{},serial:1,token:'A',screen:'role-tool',param:'store|dog:12',e:String,act:()=>'',av:()=>'',icon:()=>'',button:(label,a,id)=>'<button data-id="'+id+'" data-act="'+a+'">'+label+'</button>',hydrate:()=>{},shell:v=>{html=v},sub:()=>'',toast:()=>{},$:()=>null,clearInterval:()=>{},setInterval:()=>1,api:async(path)=>{calls.push(path);return path.includes('/ledger/')?{relation,ledger:[{amount:-5,reason:'兑换',created:12,balance:20}]}:data}};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync('modules/store-client.js','utf8'),ctx);
 const run=code=>vm.runInContext(code,ctx);
 await run("roleModules.store({identity:'dog:12',owner:false,stamp:1,t:'A',title:'主人的商店'})");
 assert.match(html,/查看流水/);assert.match(html,/我的票夹/);assert.doesNotMatch(html,/币流水/);
 await run("roleModuleActions['store-ledger']('12')");
 assert.match(html,/币流水/);assert.match(html,/我的 Puppy 币/);assert.match(html,/兑换/);assert.equal(calls.filter(x=>x.includes('/ledger/')).length,1);
 run("roleModuleActions['store-return']()");assert.match(html,/查看流水/);assert.doesNotMatch(html,/<h2>币流水/);
 await run("roleModuleActions['store-tab']('coins')");assert.doesNotMatch(html,/<h2>币流水/);
 await run("param='store|owner'; roleModules.store({identity:'owner',owner:true,stamp:1,t:'A',title:'我的商店'})");
 run("roleModuleActions['store-tab']('coins')");assert.match(html,/加币/);assert.match(html,/扣币/);assert.match(html,/流水/);
 console.log('PASS store client: single ledger entry, dog ledger, owner coin controls');
})().catch(e=>{console.error(e);process.exitCode=1});
