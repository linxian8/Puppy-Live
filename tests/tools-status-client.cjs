const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const calls=[],pending=[],row={relationship_id:11,version:3,owner_name:'示例主人',tags:[],updated_at:null};
 const box={innerHTML:''},sync={textContent:''};const ctx={
  roleModules:{},roleWidgets:{},roleModuleActions:{},serial:1,token:'A',screen:'role-tool',param:'status|dog:11',tab:'home',me:{uid:17},
  localStorage:{getItem:()=>null,setItem:()=>{}},api:(route,method='GET',body)=>{if(method==='GET')return Promise.resolve({rows:[{...row,tags:[...row.tags]}]});calls.push({route,method,body});return new Promise(resolve=>pending.push(()=>{row.tags=method==='DELETE'?[]:body.tags;resolve({tags:row.tags,updated_at:Date.now()})}))},toast:()=>{},wantIdentity:()=> 'dog:11',
  e:s=>String(s),act:(a,b='')=>' data-act="'+a+'" data-id="'+b+'"',button:(label,a)=>'<button data-act="'+a+'">'+label+'</button>',hydrate:()=>{},shell:()=>{},sub:()=>'',icon:()=>'',av:()=>'',relationEmpty:()=>'',document:{},$:q=>q==='.puppy-status-sync'?sync:q==='#puppy-status-body'||q==='#widget-status'?box:null
 };
 vm.createContext(ctx);vm.runInContext(fs.readFileSync('modules/status-client.js','utf8'),ctx);
 const run=code=>vm.runInContext(code,ctx),tick=()=>new Promise(r=>setImmediate(r));
 await run("roleModules.status({identity:'dog:11',owner:false,stamp:1,t:'A',title:'我的近况'})");
 assert.equal(calls.length,0);assert.ok(box.innerHTML.includes('戴锁中')&&box.innerHTML.includes('戴肛塞中')&&box.innerHTML.includes('玩玩具中'));
 assert.ok(!/确认共享|停止共享|当前共享|共享状态|好心情|点击选择状态|仅 示例主人 可见/.test(box.innerHTML));
 const done=run("roleModuleActions['status-toggle']('0')");await tick();
 assert.equal(calls.length,1);assert.equal(calls[0].body.tags[0].label,'戴锁中');
 run("roleModuleActions['status-toggle']('1')");run("roleModuleActions['status-toggle']('0')");
 assert.ok(box.innerHTML.includes('aria-pressed="true" aria-label="戴肛塞中"'));assert.equal(calls.length,1);
 pending.shift()();await tick();assert.equal(calls.length,2);assert.equal(calls[1].body.tags.length,1);assert.equal(calls[1].body.tags[0].label,'戴肛塞中');
 run("roleModuleActions['status-clear']()");pending.shift()();await tick();assert.equal(calls.length,3);assert.equal(calls[2].method,'DELETE');pending.shift()();await done;assert.equal(row.tags.length,0);
 row.tags=[{label:'示例状态',icon:'🌙'}];row.updated_at=Date.now();const widget=await run("screen='main'; roleWidgets.status({identity:'dog:11',owner:false,stamp:1,t:'A',title:'我的近况'})");assert.ok(widget.includes('示例状态')&&widget.includes('更新于')&&!widget.includes('自定义')&&!widget.includes('清除状态')&&!widget.includes('data-act'));assert.equal(calls.length,3);
 row.tags=[];await run("screen='role-tool'; roleModules.status({identity:'dog:11',owner:false,stamp:1,t:'A',title:'我的近况'})");
 const q=run("roleModuleActions['status-toggle']('2')");await tick();assert.equal(calls[3].body.tags[0].label,'玩玩具中');
 run("roleModuleActions['status-toggle']('1')");run("token='B'");pending.shift()();await q;assert.equal(calls.length,4,'queued old-account toggle must never publish using new token');
 console.log('PASS status client: presets, direct taps, coalescing, clear, read-only widget, account isolation');
})().catch(e=>{console.error(e);process.exitCode=1});
