'use strict';
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const localKey='social_devices_v1_17',id='123e4567-e89b-42d3-a456-426614174000',key='a'.repeat(64),card={id,nativeKey:key,kind:'dglab',battery:31,measured_at:1234};
 const db=new Map([[localKey,JSON.stringify([card])]]);
 const nodes={device:{innerHTML:''},scan:{innerHTML:''}};let shellHtml='',btState='disconnected',shares=[],apiCalls=[],nativeCalls=[],counter=0;
 const native={connectionStatus:k=>{assert.equal(k,key);return btState},scan:(kind,op)=>{nativeCalls.push(['scan',kind]);native.snapshot=()=>JSON.stringify({op,state:'done',items:[{key,kind,name:'local'}]})},readBattery:(k,op)=>{nativeCalls.push(['battery',k]);native.snapshot=()=>JSON.stringify({op,state:'done',battery:null,message:'no battery'})},cancel:()=>{}};
 const context={me:{uid:17},document:{hidden:false,querySelectorAll:()=>[]},window:{PuppyDevice:native},token:'T',serial:1,screen:'role-tool',param:'device|dog:11',roleModules:{},roleWidgets:{},roleModuleActions:{},scrollY:0,scrollTo:()=>{},setInterval:()=>1,clearInterval:()=>{},setTimeout,crypto:{randomUUID:()=>String(++counter)},localStorage:{getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v)},
  e:x=>String(x??''),when:t=>'上次',toolIcon:()=>'<svg/>',icon:()=>'<svg/>',act:(a,i='')=>' data-act="'+a+'" data-id="'+i+'"',button:(label,a,i)=>'<button data-act="'+a+'" data-id="'+i+'">'+label+'</button>',sub:(title,right='')=>'<header>'+title+right+'</header>',shell:m=>{shellHtml=m},hydrate:()=>{},$:q=>q==='#deviceContent'?nodes.device:q==='#deviceScan'?nodes.scan:null,toast:()=>{},av:r=>r.nickname||'',askConfirm:async()=>true,relationEmpty:s=>s,
  api:async(path,method='GET',body)=>{apiCalls.push([path,method,body]);if(method==='GET')return{shares,members:[]};if(method==='POST'){if(body.action==='share')shares=[{device_id:body.device_id,kind:body.kind,battery:body.battery,measured_at:body.measured_at}];if(body.action==='revoke')shares=[];return{shares}}return{ok:true}}
 };
 vm.createContext(context);vm.runInContext(fs.readFileSync('modules/device-client.js','utf8'),context);
 const run=s=>vm.runInContext(s,context),page=()=>nodes.device.innerHTML;
 await run("roleModules.device({t:'T',stamp:1,owner:false,identity:'dog:11',title:'我的设备'})");
 assert.match(shellHtml,/device-add/);assert.match(page(),/蓝牙未连接/);assert.match(page(),/31%/);assert.match(page(),/device-detail/);assert.match(page(),/device-refresh/);
 assert.doesNotMatch(page(),/解绑|停止共享|郊狼面板|设备面板|蓝牙按需连接|打开郊狼官方/);assert.doesNotMatch(page(),/添加设备/);
 btState='connected';assert.match(run('deviceCard(deviceLocal()[0],deviceCtx)'),/蓝牙已连接/);btState='unknown';assert.match(run('deviceCard(deviceLocal()[0],deviceCtx)'),/蓝牙状态未知/);
 run("roleModuleActions['device-add']()");assert.match(shellHtml,/添加设备/);assert.match(page(),/困兽锁盒/);assert.match(page(),/郊狼 3.0/);assert.doesNotMatch(page(),/设备面板/);
 assert.equal(run('deviceBack()'),true);assert.match(shellHtml,/我的设备/);
 run("roleModuleActions['device-detail']('"+id+"')");assert.match(page(),/设备面板/);assert.match(page(),/打开郊狼官方 App/);assert.match(page(),/向主人共享/);assert.match(page(),/解绑设备/);
 await run("roleModuleActions['device-share']('"+id+"')");assert.match(page(),/停止共享/);assert.equal(apiCalls.at(-1)[2].consent,true);
 await run("roleModuleActions['device-revoke']('"+id+"')");assert.match(page(),/向主人共享/);assert.equal(apiCalls.at(-1)[2].action,'revoke');
 await run("roleModuleActions['device-refresh']('"+id+"')");const saved=JSON.parse(db.get(localKey));assert.equal(saved[0].battery,31);assert.equal(saved[0].measured_at,1234);assert.equal(nativeCalls.length,2);
 await run("roleModuleActions['device-remove']('"+id+"')");assert.equal(JSON.parse(db.get(localKey)).length,0);assert.match(shellHtml,/我的设备/);
 const owner=run("deviceCard({device_id:'x',relation_id:3,kind:'trapped',battery:null},{owner:true},true)");assert.match(owner,/蓝牙状态未知/);assert.doesNotMatch(owner,/device-refresh|解绑/);assert.match(owner,/3\|x/);
 context.token='other';assert.equal(run("deviceBack()"),false);
 console.log('PASS compact device list, + page, detail routing/back, truthful native state, sharing/revoke, last reading preserved, owner isolation');
})().catch(e=>{console.error(e);process.exitCode=1});
