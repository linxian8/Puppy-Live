const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');

(async()=>{
 const relation={id:7,owner:11,dog:22,owner_name:'主人甲',dog_name:'小狗乙',active:1};
 const signed={id:17,revision:3,state:'signed',day:'2025-05-02',words:'仅允许双方查看的誓词',signature:'私密签名'};
 const metadata={id:17,relation_id:7,revision:3,state:'signed',day:signed.day,updated:1,signed_at:1};
 let html='',pending=[],summary=null,listInner='';
 const list={set innerHTML(v){listInner=v},get innerHTML(){return listInner},insertAdjacentHTML(_,v){listInner+=v}};
 const canvas={isConnected:true},save={};
 const context={roleModules:{},roleWidgets:{},roleModuleActions:{},me:{uid:22},serial:1,token:'t',screen:'role-tool',param:'contract|dog:7',shell:v=>{html=v},hydrate:()=>{},sub:t=>'<header>'+t+'</header>',button:(label,a,id)=>'<button data-act="'+a+'" data-id="'+id+'">'+label+'</button>',av:p=>'<span>'+p.nickname+'</span>',icon:x=>'<i>'+x+'</i>',toolIcon:x=>'<i>'+x+'</i>',relationEmpty:t=>'<p>'+t+'</p>',act:(a,b)=>' data-act="'+a+'" data-id="'+b+'"',e:String,modulePeek:()=>summary,$:selector=>selector==='#contract-list'&&html.includes('id="contract-list"')?list:selector==='.contract-page'?{querySelectorAll:()=>[]}:html.includes('id="contract-certificate"')?(selector==='#contract-certificate'?canvas:selector==='#contract-save'?save:null):null,api:path=>new Promise((resolve,reject)=>pending.push({path,resolve,reject})),toast:()=>{}};
 vm.createContext(context);vm.runInContext(fs.readFileSync('modules/contract-client.js','utf8'),context);
 vm.runInContext('contractDrawCertificate=()=>{};contractCertificateAvatar=async()=>null',context);
 context.relation=relation;
 const renderDog=()=>vm.runInContext("roleModules.contract({stamp:serial,t:token,identity:'dog:7',owner:false,members:[relation]})",context);
 let p=renderDog(); // a completely stalled network, first render must already be meaningful
 assert.match(html,/主人甲/);assert.match(html,/契约详情/);assert.doesNotMatch(html,/正在更新契约|私密签名/);assert.equal(pending[0].path,'/tools/contract/7');
 pending.shift().resolve({relation,current:null,history:[]});await p;assert.match(html,/主人还没有发来契约/);

 summary={items:[{relation,current:metadata}]};p=renderDog();
 assert.match(html,/已签署/);assert.match(html,/契约证书/);assert.match(html,/contract-certificate-placeholder/);
 assert.doesNotMatch(html,/id="contract-certificate"|仅允许双方查看的誓词|私密签名/);
 pending.shift().resolve({relation,current:signed,history:[]});await p;assert.match(html,/id="contract-certificate"/);

 // A recently authorized certificate renders immediately on re-entry, but an authorization failure removes it.
 p=renderDog();assert.match(html,/id="contract-certificate"/);assert.doesNotMatch(html,/contract-certificate-placeholder/);
 pending.shift().reject(Object.assign(Error('关系已结束或暂不可见'),{status:404}));await p;assert.match(html,/暂不可见/);assert.doesNotMatch(html,/contract-certificate-placeholder|已签署|私密签名/);
 // A late response from the previous account cannot redraw the next account.
 p=renderDog();context.token='other';context.serial++;html='another account';
 pending.shift().resolve({relation,current:signed,history:[]});await p;assert.equal(html,'another account');

 // Owner list comes from the local roster, is interactive before the summary arrives,
 // and cannot be replaced by a late list response after entering a detail.
 context.token='t';context.serial++;context.me={uid:11};context.param='contract|owner';summary=null;
 const owner=()=>vm.runInContext("roleModules.contract({stamp:serial,t:token,identity:'owner',owner:true,members:[relation]})",context);
 p=owner();assert.match(html,/小狗乙/);assert.match(html,/data-act="contract-open"/);assert.doesNotMatch(html,/正在更新/);
 const d=vm.runInContext("roleModuleActions['contract-open'](7)",context);assert.match(html,/小狗乙/);assert.match(html,/契约详情/);
 const oldList=pending.shift();assert.equal(oldList.path,'/tools/contract?identity=owner');oldList.resolve({items:[{relation,current:metadata}]});await p;assert.doesNotMatch(html,/id="contract-list"/);
 pending.shift().resolve({relation,current:signed,history:[]});await d;assert.match(html,/id="contract-certificate"/);

 summary={items:[{relation,current:metadata}]};p=owner();assert.match(html,/小狗乙/);assert.match(html,/已签署/);pending.shift().resolve({items:[]});await p;assert.match(listInner,/暂无成员/);
 assert.match(await vm.runInContext("roleWidgets.contract({identity:'owner',owner:true},true)",context),/1 份已签署/);
 console.log('PASS contract local-first cold/warm views, authorized local detail with fresh revalidation, account/route races, local owner rows/widget and revocation');
})().catch(e=>{console.error(e);process.exitCode=1});
