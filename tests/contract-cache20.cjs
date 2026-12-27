const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync('modules/contract-client.js','utf8');
const relation={id:7,owner:11,dog:22,active:1,version:2,owner_name:'主人甲',dog_name:'小狗乙',owner_avatar:'owner-image',dog_avatar:'dog-image'};
const signed={id:17,relation_id:7,revision:3,state:'signed',day:'2025-05-02',words:'私密约定',signature:'私密签名',ink:'[[[1,2],[3,4]]]',voice:'PRIVATE RECORDING',signed_at:123,updated:123};
const data={relation,current:signed,history:[]};
const summary={items:[{relation,current:{id:17,revision:3,state:'signed',day:signed.day,updated:123,signed_at:123}}]};
let now=1800000000000;const storage=new Map;
function setup(token='sessionA',uid=22,withTimers=false){
 const C={roleModules:{},roleWidgets:{},roleModuleActions:{},serial:1,token,me:{uid},screen:'role-tool',param:'contract|dog:7',html:'',renders:0,draws:[],pending:[],summary:null,document:{hidden:false},Date:class extends Date{static now(){return now}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}};
 const timers=new Map;let timerSerial=0;
 if(withTimers){C.setTimeout=(fn,delay)=>{const id=++timerSerial;timers.set(id,{fn,at:now+delay});return id};C.clearTimeout=id=>timers.delete(id);C.advance=ms=>{now+=ms;for(const [id,t] of [...timers].sort((a,b)=>a[1].at-b[1].at)){if(t.at<=now&&timers.has(id)){timers.delete(id);t.fn()}}}}
 const controls={},canvas={isConnected:true}; const classes={add(){},remove(){}};
 C.$=selector=>selector==='.contract-page'?{querySelectorAll:()=>[]}:C.html.includes('id="contract-certificate"')?(selector==='#contract-certificate'?canvas:['#contract-save','#contract-theme-blue','#contract-theme-rose','#contract-amend','#contract-proof-audio'].includes(selector)?(controls[selector]||=( {classList:classes,setAttribute(){}} )):null):null;
 C.shell=v=>{C.html=v;C.renders++};C.sub=t=>'<header>'+t+'</header>';C.button=(label,a,id)=>'<button>'+label+'</button>';C.av=p=>'<span>'+p.nickname+'</span>';C.icon=x=>'<i>'+x+'</i>';C.toolIcon=C.icon;C.relationEmpty=t=>'<p>'+t+'</p>';C.act=()=>'';C.e=String;C.modulePeek=()=>C.summary;C.hydrate=()=>{};C.toast=()=>{};
 C.api=path=>new Promise((resolve,reject)=>C.pending.push({path,resolve,reject}));
 C.relation=relation; C.summaryData=summary; C.data=data;
 vm.createContext(C);vm.runInContext(source,C);
 vm.runInContext('contractDrawCertificate=(cv,r,c,blue,images)=>draws.push({blue,images,signature:c.signature,words:c.words});contractCertificateAvatar=async id=>({id})',C);
 C.run=code=>vm.runInContext(code,C);C.open=()=>C.run("roleModules.contract({stamp:serial,t:token,owner:false,identity:'dog:7',members:[relation]})");C.controls=controls;
 return C
}
const flush=()=>new Promise(r=>setImmediate(r));
(async()=>{
 let C=setup();
 // Summary prefetch uses one in-flight detail shared with navigation.
 C.run("contractObserveSummary('dog:7',summaryData)");assert.equal(C.pending.length,1);assert.equal(C.pending[0].path,'/tools/contract/7');
 let p=C.open();assert.match(C.html,/正在同步/);assert.equal(C.pending.length,1);
 C.pending.shift().resolve(data);await p;await flush();
 assert.match(C.html,/id="contract-certificate"/);
 assert.equal(C.draws.at(-1).signature,'私密签名');assert.deepEqual(Array.from(C.draws.at(-1).images,x=>x.id),['owner-image','dog-image']);
 const saved=storage.get('puppy_signed_certificate_v1');assert.ok(saved.includes('私密签名'));assert.ok(saved.includes('[[[1,2],[3,4]]]'));assert.ok(!saved.includes('PRIVATE RECORDING'));
 // Revisit renders full themed certificate+decoded avatars on the first paint,
 // never resets chosen theme on unchanged network response.
 p=C.open();const oldRenders=C.renders;
 assert.match(C.html,/id="contract-certificate"/);assert.doesNotMatch(C.html,/正在同步|contract-certificate-placeholder/);
 assert.deepEqual(Array.from(C.draws.at(-1).images,x=>x.id),['owner-image','dog-image']);
 assert.equal(C.controls['#contract-save'].disabled,true);C.controls['#contract-theme-rose'].onclick();assert.equal(C.draws.at(-1).blue,false);
 C.pending.shift().resolve(data);await p;assert.equal(C.renders,oldRenders);assert.equal(C.draws.at(-1).blue,false);assert.equal(C.controls['#contract-save'].disabled,false);
 // Cold reload never trusts a persisted document alone. A fresh summary that
 // matches the signed revision renews the lease and pre-decodes the avatar cache.
 C=setup();assert.equal(C.run("contractReadLocal({identity:'dog:7',owner:false,members:[relation]},7)"),null);
 C.run("contractObserveSummary('dog:7',summaryData)");await flush();assert.equal(C.pending.length,0);
 p=C.open();assert.match(C.html,/id="contract-certificate"/);assert.deepEqual(Array.from(C.draws.at(-1).images,x=>x.id),['owner-image','dog-image']);
 // A denied detail immediately erases the cached document and local view.
 C.pending.shift().reject(Object.assign(Error('关系已结束或暂不可见'),{status:404}));await p;
 assert.match(C.html,/暂不可见/);assert.doesNotMatch(C.html,/id="contract-certificate"/);assert.ok(!storage.get('puppy_signed_certificate_v1').includes('私密签名'));
 // A pending old prefetch must not resurrect data after a relation ended.
 C.run("contractObserveSummary('dog:7',summaryData)");assert.equal(C.pending.length,1);
 C.run("contractObserveRelations({relations:[]})");C.pending.shift().resolve(data);await flush();assert.equal(C.run("contractReadLocal({identity:'dog:7',owner:false,members:[relation]},7)"),null);
 // Lease expiry and revised summary fail closed. Local mutation and logout clear storage.
 p=C.open();C.pending.shift().resolve(data);await p;await flush();now+=20001;
 assert.equal(C.run("contractReadLocal({identity:'dog:7',owner:false,members:[relation]},7)"),null);
 C.run("contractObserveSummary('dog:7',{items:[{relation,current:{id:17,revision:4,state:'invited'}}]})");
 assert.ok(!storage.get('puppy_signed_certificate_v1').includes('私密签名'));
 p=C.open();C.pending.shift().resolve(data);await p;assert.ok(storage.get('puppy_signed_certificate_v1').includes('私密签名'));
 C.run("contractInvalidatePath('/users/11/block')");assert.equal(storage.has('puppy_signed_certificate_v1'),false);
 // A switched account cannot access either the stored content or decoded avatars.
 p=C.open();C.pending.shift().resolve(data);await p;await flush();C.token='sessionB';C.me={uid:99};C.run('contractCacheSelect()');
 assert.equal(C.run("contractReadLocal({identity:'dog:7',owner:false,members:[relation]},7)"),null);
 assert.equal(C.run("contractCachedAvatar('owner-image')"),null);
 assert.equal(storage.has('puppy_signed_certificate_v1'),false);
 // Visible signed screens renew their leases without a redraw. A stalled refresh
 // may not keep the certificate visible after the authorization deadline.
 C=setup('sessionC',22,true);
 p=C.open();C.pending.shift().resolve(data);await p;await flush();
 C.advance(15000);assert.equal(C.pending.length,1);assert.equal(C.controls['#contract-save'].disabled,true);
 C.advance(5001);assert.doesNotMatch(C.html,/id="contract-certificate"/);
 C.pending.shift().reject(Object.assign(Error('关系已结束或暂不可见'),{status:404}));await flush();
 assert.match(C.html,/暂不可见/);
 p=C.open();C.pending.shift().resolve(data);await p;await flush();
 C.document.hidden=true;C.run('contractVisibilityChanged()');assert.doesNotMatch(C.html,/id="contract-certificate"/);
 C.document.hidden=false;C.run('contractVisibilityChanged()');assert.equal(C.pending.length,1);assert.doesNotMatch(C.html,/id="contract-certificate"/);
 C.pending.shift().resolve(data);await flush();assert.match(C.html,/id="contract-certificate"/);C.run('contractCleanup()');
 console.log('PASS signed certificate persisted scope, prefetch reuse, immediate warm/cold-summary render, decoded avatars, preserved theme, revocation/expiry/invalidation and cross-account isolation');
})().catch(e=>{console.error(e);process.exitCode=1});
