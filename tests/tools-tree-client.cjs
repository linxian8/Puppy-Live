const fs=require('fs'),vm=require('node:vm'),assert=require('node:assert/strict');
(async()=>{
 const p=(uid,nickname)=>({uid,nickname,avatar:null});
 const a=p(1,'主人甲'),b=p(2,'<小狗乙>'),c=p(3,'小狗丙'),d=p(4,'主人丁');
 const rows=[{id:10,owner:a,dog:b,mine:false,peer:true,shown:false},{id:11,owner:d,dog:a,mine:true,peer:true,shown:true}];
 const data={trees:[{owner:a,dogs:[{...b,shown:false},c]},{owner:d,dogs:[{...a,shown:true}]}],settings:rows};
 const box={innerHTML:'',className:'loading',isConnected:true,querySelectorAll:()=>[]},calls=[],confirmations=[],toasts=[];
 let confirm=true,readPending=null,hit=null,relationshipSnapshot=null;
 const controls=[{dataset:{id:'10:1'},disabled:false,textContent:'展示'},{dataset:{id:'11:0'},disabled:false,textContent:'隐藏'}];
 const ctx={roleModules:{},roleWidgets:{},roleModuleActions:{},serial:1,token:'account-A',profileTab:'tree',me:a,
  e:s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x])),
  button:(label,a,b,k)=>'<button data-act="'+a+'" data-id="'+b+'" class="'+k+'">'+label+'</button>',
  av:()=>'<span class="avatar"></span>',profileBtn:p=>'<button data-act="profile" data-id="'+p.uid+'"></button>',icon:()=>'<svg></svg>',hydrate:()=>{},
  $:q=>q==='#profilePosts'?box:null,document:{querySelectorAll:()=>controls},toast:x=>toasts.push(x),
  askConfirm:async(...args)=>{confirmations.push(args);return confirm},
  clearTimeout:()=>{},setTimeout:()=>1,moduleReads:{get:()=>hit},modulePeek:path=>path==='/relationships'?relationshipSnapshot:null,
  api:async(path,method='GET',payload)=>{
   calls.push({path,method,payload,token:ctx.token});
   if(method==='POST'){const r=rows.find(r=>r.id===Number(path.split('/').at(-1)));r.mine=payload.shown;r.shown=r.mine&&r.peer;return {ok:true}}
   if(readPending)return readPending;
   return data
  }
 };
 vm.createContext(ctx);vm.runInContext(fs.readFileSync('modules/tree-client.js','utf8'),ctx);const run=code=>vm.runInContext(code,ctx);
 await run('treeLoad(1,true)');
 assert.equal(calls[0].path,'/tree/1');assert.equal(box.className,'');
 assert.ok(box.innerHTML.includes('我的小狗')&&box.innerHTML.includes('主人丁 的小狗'));
 assert.ok(box.innerHTML.includes('展示设置')&&box.innerHTML.includes('未公开')&&box.innerHTML.includes('隐藏'));
 assert.ok(box.innerHTML.includes('默认展示')&&box.innerHTML.includes('可单独隐藏'));
 assert.ok(box.innerHTML.includes('&lt;小狗乙&gt;')&&!box.innerHTML.includes('<小狗乙>'));
 assert.ok(box.innerHTML.includes('data-act="profile" data-id="2"'));
 const other=run('treeMarkup({trees:[{owner:{uid:3,nickname:"甲"},dogs:[{uid:4,nickname:"乙"}]}]},false)');
 assert.ok(!other.includes('展示设置')&&!other.includes('tree-change'));
 confirm=false;await run("roleModuleActions['tree-change']('10:1')");
 assert.equal(calls.filter(c=>c.method==='POST').length,0);
 confirm=true;await run("roleModuleActions['tree-change']('10:1')");
 assert.equal(calls.filter(c=>c.method==='POST').length,1);assert.equal(calls.find(c=>c.method==='POST').payload.shown,true);
 assert.ok(confirmations[0][1].includes('个人主页'));assert.ok(box.innerHTML.includes('已展示'));
 await run("roleModuleActions['tree-change']('11:0')");
 assert.equal(calls.filter(c=>c.method==='POST').at(-1).payload.shown,false);assert.equal(confirmations.length,2);
 assert.ok(controls.every(n=>!n.disabled));
 // Ignore an in-flight fetch when a different account tab becomes active.
 let resolve;readPending=new Promise(r=>{resolve=r});
 const old=run('treeLoad(1,true)');assert.ok(box.innerHTML.includes('tree-skeleton'));run("token='account-B';serial=2;me={uid:99}");box.innerHTML='new account view';
 resolve(data);await old;assert.equal(box.innerHTML,'new account view');
 // Weak-network first paint is a view-shaped local graph, not a blank loading screen.
 run("token='account-A';serial=3;me={uid:1,nickname:'主人甲'}");
 relationshipSnapshot={relations:[{id:10,owner:1,dog:2,owner_name:'主人甲',dog_name:'<小狗乙>',active:1},{id:90,owner:9,dog:3,owner_name:'他人',dog_name:'无权查看',active:1}]};
 readPending=new Promise(r=>{resolve=r});
 const weak=run('treeLoad(1,true)');
 assert.ok(box.innerHTML.includes('&lt;小狗乙&gt;')&&!box.innerHTML.includes('无权查看')&&!box.innerHTML.includes('tree-change'));
 assert.ok(box.innerHTML.includes('更新展示状态'));resolve(data);await weak;
 // Fresh own cache paints full authorized graph before network completes.
 hit={at:Date.now(),data};readPending=new Promise(r=>{resolve=r});
 const revisit=run('treeLoad(1,true)');
 assert.ok(box.innerHTML.includes('展示设置')&&box.innerHTML.includes('小狗丙'));resolve(data);await revisit;
 // Stale own fallback strips sibling edges and stale visibility controls.
 hit={at:Date.now()-15000,data};readPending=new Promise(r=>{resolve=r});
 const stale=run('treeLoad(1,true)');
 assert.ok(box.innerHTML.includes('&lt;小狗乙&gt;')&&!box.innerHTML.includes('小狗丙')&&!box.innerHTML.includes('tree-change'));resolve(data);await stale;
 // Stale other-profile tree is never rendered; authorization errors clear the view.
 hit={at:Date.now()-12000,data};let reject;readPending=new Promise((_,r)=>{reject=r});
 const otherWeak=run('treeLoad(2,false)');
 assert.ok(box.innerHTML.includes('tree-skeleton')&&!box.innerHTML.includes('小狗丙'));
 reject(Object.assign(new Error('forbidden'),{status:403}));await otherWeak;assert.ok(box.innerHTML.includes('暂时无法加载')&&!box.innerHTML.includes('小狗丙'));
 const app=fs.readFileSync('client/app.js','utf8');assert.ok(app.includes("['saved','收藏'],['tree','关系树']")&&app.includes('treeLoad(id,self,stamp,postsPromise,{paint:false})')&&app.includes('void treeWarm(id)'));
 console.log('PASS tree client: third tab, graph nodes, independent controls, confirmation, account isolation, local first paint, fresh cache, stale redaction');
})().catch(e=>{console.error(e);process.exitCode=1});
