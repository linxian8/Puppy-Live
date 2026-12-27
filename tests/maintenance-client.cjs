const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('modules/maintenance-client.js','utf8');
let ms=1000000,timers=[],dialogs=[],calls=[],rows=[{id:1,title:'公告1',body:'使用提示',type:'general',popup:1,updated:1}],release={versionCode:21,versionName:'3.0-social.21',available:true,url:'/download?v=21'},stored=new Map(),choice='skip',manualHold=false,holdApi=null,nodes={};
const ctx={
 token:'t1',me:{uid:101},screen:'main',serial:1,activeDialog:null,navigator:{userAgent:'YourPuppySocial/20'},
 Date:{now:()=>ms},document:{hidden:false,querySelector:()=>({classList:{add(){}}})},
 localStorage:{getItem:k=>stored.get(k)||null,setItem:(k,v)=>stored.set(k,v)},
 location:{href:''},roleModuleActions:{},toast(){},go:(s)=>calls.push(['go',s]),
 appDialog:o=>{
  dialogs.push(o);const body={textContent:o.message},layer={querySelector:()=>body};ctx.activeDialog={layer};ctx.dialogBody=body;
  if(manualHold)return new Promise(resolve=>ctx.resolveDialog=x=>{ctx.activeDialog=null;resolve(x)});
  ctx.activeDialog=null;return Promise.resolve(choice)
 },
 api:async(p,m,d)=>{calls.push([p,m,d]);if(p.startsWith('/announcements')){if(holdApi)return holdApi;return rows}if(p==='/version')return release;if(p==='/feedback')return {ok:true,id:1};throw new Error('unexpected '+p)},
 setTimeout:fn=>{timers.push(fn);return timers.length},console,
 shell:html=>{ctx.pageHtml=html;const field={value:'',oninput:null},counter={textContent:''},button={disabled:true,textContent:'提交反馈'},status={textContent:''},form={querySelector:()=>button};nodes={'#maintenanceFeedbackForm':form,'#maintenanceFeedbackBody':field,'#maintenanceFeedbackCount':counter,'#maintenanceFeedbackStatus':status};ctx.feedbackButton=button},
 sub:t=>t,$:k=>nodes[k]
};
vm.createContext(ctx);vm.runInContext(source,ctx);
const tick=()=>new Promise(setImmediate);
const fire=async()=>{assert.ok(timers.length);timers.shift()();await tick();await tick()};
const run=s=>vm.runInContext(s,ctx);
(async()=>{
 // Registration's UID dialog takes precedence; startup retries only after it closes.
 ctx.activeDialog={layer:{}};
 run('maintenanceStartup()');assert.equal(calls.length,0);ctx.activeDialog=null;await fire();await fire();
 assert.equal(dialogs.length,1);assert.match(dialogs[0].message,/公告1/);assert.match(dialogs[0].message,/3.0-social.21/);assert.ok(dialogs[0].choices.some(x=>x.value==='skip'));
 const seen=JSON.parse(stored.get('puppy_maintenance_v1_101'));assert.equal(seen.skipVersion,21);assert.ok(seen.seen.includes('1:1'));
 assert.ok(stored.get('puppy_announcement_cache_v1_101_20'));
 const initialCalls=calls.length;run('maintenanceStartup()');assert.equal(timers.length,0);assert.equal(calls.length,initialCalls);
 ms+=300001;rows=[{id:1,title:'新公告',body:'新的内容',type:'general',popup:1,updated:2}];choice=null;run('maintenanceStartup()');await fire();
 assert.equal(dialogs.length,2);assert.equal(dialogs[1].title,'应用公告');assert.match(dialogs[1].message,/新公告/);assert.ok(!dialogs[1].choices.some(x=>x.value==='download'));
 // Manual view presents cached data immediately and updates from fresh network.
 manualHold=true;let releaseApi;holdApi=new Promise(resolve=>releaseApi=resolve);
 const pending=run('maintenanceViewAnnouncements()');assert.match(dialogs.at(-1).message,/新公告/);assert.match(dialogs.at(-1).message,/正在更新/);
 releaseApi([{id:2,title:'刚发布',body:'立即可见',type:'general',popup:0,updated:3}]);await tick();assert.match(ctx.dialogBody.textContent,/刚发布/);ctx.resolveDialog(null);await pending;holdApi=null;manualHold=false;
 // Another account uses its own cache and skip state.
 ctx.me={uid:202};ctx.token='t2';rows=[{id:3,title:'另一个账号',body:'独立状态',type:'general',popup:1,updated:4}];assert.equal(run('maintenanceCachedRows(me.uid)'),null);run('maintenanceStartup()');await fire();assert.match(dialogs.at(-1).message,/另一个账号/);assert.ok(dialogs.at(-1).choices.some(x=>x.value==='download'));
 // Feedback is a local page and private POST, not a community post.
 run('maintenanceFeedbackPage()');assert.match(ctx.pageHtml,/仅供运营团队查看/);assert.equal(ctx.feedbackButton.disabled,true);
 nodes['#maintenanceFeedbackBody'].value='建议改进';nodes['#maintenanceFeedbackBody'].oninput();assert.equal(ctx.feedbackButton.disabled,false);
 await nodes['#maintenanceFeedbackForm'].onsubmit({preventDefault(){}});
 assert.equal(calls.at(-1)[0],'/feedback');assert.equal(calls.at(-1)[1],'POST');assert.equal(calls.at(-1)[2].body,'建议改进');assert.match(nodes['#maintenanceFeedbackStatus'].textContent,/反馈已提交/);
 assert.ok(!run("maintenanceSafeDownload({available:true,url:'https://outside.invalid/file',versionCode:21})"));
 console.log('PASS maintenance registration-dialog priority, account/version scoped cache, 5-minute recheck, explicit skip, fresh manual announcement and private feedback')
})().catch(e=>{console.error(e);process.exitCode=1})
