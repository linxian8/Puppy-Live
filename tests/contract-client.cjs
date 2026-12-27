const vm=require('node:vm'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const relation={id:7,owner:11,dog:22,owner_name:'主人甲',dog_name:'小狗乙',active:1},signed={id:17,revision:3,state:'signed',day:'2025-05-02',words:'自愿的约定',signature:'示例'};
 const ctx={roleModules:{},roleWidgets:{},roleModuleActions:{},me:{uid:22},serial:1,token:'t',screen:'role-tool',param:'contract|dog:7',html:'',calls:[],current:signed};
 ctx.api=async path=>{ctx.calls.push(path);return {relation,current:ctx.current,history:[]}};
 ctx.e=x=>String(x??'');ctx.act=(a,b)=>' data-act="'+a+'" data-id="'+b+'"';ctx.button=(s,a,b)=>'<button'+ctx.act(a,b)+'>'+s+'</button>';ctx.av=()=>'<span>头像</span>';ctx.icon=x=>'<i>'+x+'</i>';ctx.toolIcon=ctx.icon;ctx.relationEmpty=t=>'<p>'+t+'</p>';ctx.sub=t=>'<header>'+t+'</header>';ctx.shell=s=>ctx.html=s;ctx.hydrate=()=>{};
 const save={},canvas={isConnected:true};ctx.$=s=>s==='.contract-page'?{querySelectorAll:()=>[]}:ctx.html.includes('id="contract-certificate"')?(s==='#contract-certificate'?canvas:s==='#contract-save'?save:null):null;
 ctx.back=()=>{};ctx.go=(s,p)=>{ctx.screen=s;ctx.param=p};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync('modules/contract-client.js','utf8'),ctx);
 vm.runInContext('contractDrawCertificate=()=>{};contractCertificateAvatar=async()=>null',ctx);
 await vm.runInContext("roleModules.contract({stamp:1,t:'t',identity:'dog:7',owner:false})",ctx);
 assert.deepEqual(ctx.calls,['/tools/contract/7']);assert.match(ctx.html,/id="contract-certificate"/);assert.doesNotMatch(ctx.html,/契约列表|返回列表/);
 ctx.calls=[];ctx.current={...signed,state:'invited'};await vm.runInContext("roleModules.contract({stamp:1,t:'t',identity:'dog:7',owner:false})",ctx);
 assert.deepEqual(ctx.calls,['/tools/contract/7']);assert.match(ctx.html,/签署认主契约|id="contract-submit"/);assert.doesNotMatch(ctx.html,/契约列表|返回列表/);
 ctx.current=null;await vm.runInContext("roleModules.contract({stamp:1,t:'t',identity:'dog:7',owner:false})",ctx);assert.match(ctx.html,/主人还没有发来契约/);
 const message={contract_event:'signed',contract_status:'signed',contract_relation_id:7,contract_id:17,contract_revision:3,contract_latest:3};ctx.msg=message;
 const card=vm.runInContext('contractBubble(msg)',ctx);assert.match(card,/契约证书/);assert.match(card,/data-act="contract-chat-open" data-id="7:17"/);
 ctx.current=signed;ctx.calls=[];vm.runInContext("roleModuleActions['contract-chat-open']('7:17')",ctx);await vm.runInContext('contractChatView(param)',ctx);
 assert.equal(ctx.screen,'contract-chat');assert.deepEqual(ctx.calls,['/tools/contract/7']);assert.match(ctx.html,/contract-certificate/);assert.doesNotMatch(ctx.html,/返回列表/);
 ctx.current={...signed,id:18};await vm.runInContext('contractChatView(param)',ctx);assert.match(ctx.html,/暂不可查看/);assert.doesNotMatch(ctx.html,/contract-certificate/);
 ctx.msg={...message,contract_status:'unavailable'};const disabled=vm.runInContext('contractBubble(msg)',ctx);assert.match(disabled,/ disabled/);assert.doesNotMatch(disabled,/data-act=/);
 assert.match(fs.readFileSync('client/app.js','utf8'),/m.contract_id&&m.contract_event\?contractBubble\(m\)/);
 console.log('PASS contract direct dog entry, invitation, empty state, authenticated chat cards, click-to-view, historical ID mismatch and unavailable state');
})().catch(e=>{console.error(e);process.exitCode=1})
