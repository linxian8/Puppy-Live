const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('modules/onboarding-client.js','utf8'),app=fs.readFileSync('client/app.js','utf8');
let lastHtml='',calls=[],notes=[],texts=[],attributes={},inputs={},saved=false,hasFocus=false;
const input=value=>({value,validity:'',setCustomValidity(v){this.validity=v},setAttribute(k,v){attributes[k]=v},reportValidity(){return !this.validity},focus(){hasFocus=true},addEventListener(k,f){this[k]=f}});
const status={textContent:'',classList:{toggle(){}}},submit={disabled:false};
const form={elements:{password:input('password123'),passwordConfirm:input('password124')},querySelector(sel){return sel==='#authPasswordStatus'?status:submit}};
const ctx2d={createLinearGradient(){return {addColorStop(){}}},createRadialGradient(){return {addColorStop(){}}},fillRect(){},beginPath(){},moveTo(){},lineTo(){},arcTo(){},closePath(){},fill(){},stroke(){},ellipse(){},fillText(t){texts.push(t)}};
const canvas={getContext(){return ctx2d},toDataURL(type){assert.equal(type,'image/png');return 'data:image/png;base64,fixture'}};
const ctx={console,roleModuleActions:{},tab:'home',screen:'main',param:null,stack:[],profileTab:'posts',me:{uid:12345678,nickname:'private-name',token:'private-token'},root:{},addingAccount:false,chatTimer:1,
 clearInterval(){},release(){},scrollTo(){},render(){calls.push(['render',ctx.screen,ctx.param])},go(s,p){calls.push(['go',s,p])},back(){calls.push(['back'])},shell(html,full){lastHtml=html;assert.equal(full,true)},sub(t,r=''){return '<header>'+t+r+'</header>'},button(t,a,id,k){return '<button data-act="'+a+'">'+t+'</button>'},brandMark(){return 'logo'},icon(k){return '<i>'+k+'</i>'},e:v=>String(v),
 toast:t=>notes.push(t),$:id=>{assert.equal(id,'#auth');return form},api:async(p,m,v)=>{calls.push([p,m,v]);return {token:'testtoken'}},verifyAccount:async()=>({uid:12345678}),activateAccount(){calls.push(['activate'])},FormData:class{get(k){return k==='password'?form.elements.password.value:k==='adult'?'on':k==='nickname'?'sample':k==='uid'?'12345678':form.elements.passwordConfirm.value}},
 document:{createElement(type){assert.equal(type,'canvas');return canvas}},window:{PuppyNative:{saveAccountCard(data){assert.equal(data,'data:image/png;base64,fixture');saved=true;return true}}}};
vm.createContext(ctx);vm.runInContext(source,ctx);
vm.runInContext(app.slice(app.indexOf('function login(register=false)'),app.indexOf('\nfunction go(')),ctx);
const run=s=>vm.runInContext(s,ctx);
(async()=>{
 run('login(true)');assert.match(ctx.root.innerHTML,/name="passwordConfirm"/);assert.match(ctx.root.innerHTML,/autocomplete="new-password"/);
 assert.equal(form.elements.passwordConfirm.validity,'两次输入的密码不一致');assert.equal(status.textContent,'两次输入的密码不一致');
 await form.onsubmit({preventDefault(){},submitter:submit});assert.equal(calls.length,0);assert.ok(hasFocus);
 form.elements.passwordConfirm.value='password123';form.elements.passwordConfirm.input();assert.equal(status.textContent,'');assert.equal(attributes['aria-invalid'],'false');
 await form.onsubmit({preventDefault(){},submitter:submit});
 assert.deepEqual(calls[0].slice(0,2),['/register','POST']);assert.equal(calls[0][2].password,'password123');assert.equal(calls[0][2].passwordConfirm,undefined);assert.equal(calls[0][2].adult,true);assert.equal(ctx.screen,'account-card');assert.equal(ctx.param,'new');
 run('accountCardPage()');assert.match(lastHtml,/12345678/);assert.match(lastHtml,/保存账号卡/);assert.doesNotMatch(lastHtml,/private-token|private-name|password123/);
 await run('accountCardSave()');assert.ok(saved);assert.ok(texts.includes('12345678'));assert.ok(!texts.includes('private-token'));assert.ok(!texts.includes('password123'));assert.ok(!texts.includes('private-name'));
 assert.throws(()=>run("drawAccountCard(document.createElement('canvas'),'secret')"),/账号暂不可用/);
 run("roleModuleActions['onboarding-start']()");assert.equal(ctx.screen,'onboarding');run('onboardingPage()');assert.match(lastHtml,/第 1 步/);assert.match(lastHtml,/找到自己的身份/);
 run("roleModuleActions['onboarding-next']()");assert.match(lastHtml,/第 2 步/);assert.match(lastHtml,/保持联系/);
 run("roleModuleActions['onboarding-prev']()");assert.match(lastHtml,/第 1 步/);
 run("roleModuleActions['onboarding-next']()");run("roleModuleActions['onboarding-next']()");assert.match(lastHtml,/第 3 步/);assert.match(lastHtml,/完成/);run("roleModuleActions['onboarding-done']()");assert.deepEqual(calls.at(-1),['back']);
 run("roleModuleActions['account-card']()");assert.deepEqual(calls.at(-1),['go','account-card','settings']);
 run("roleModuleActions['onboarding']()");assert.deepEqual(calls.at(-1),['go','onboarding','settings']);
 form.elements.passwordConfirm.value='mismatch';run('login(false)');assert.doesNotMatch(ctx.root.innerHTML,/name="passwordConfirm"/);await form.onsubmit({preventDefault(){},submitter:submit});assert.equal(calls.at(-2)[0],'/login');
 const native=fs.readFileSync('android/src/com/yourpuppy/social/MainActivity.java','utf8');assert.match(native,/public boolean saveAccountCard/);assert.match(native,/MediaStore.Images.Media.IS_PENDING/);assert.match(native,/DIRECTORY_PICTURES/);
 console.log('PASS registration matching/password submission, UID-only native card, existing login, newcomer step navigation, settings entry');
})().catch(e=>{console.error(e);process.exitCode=1});
