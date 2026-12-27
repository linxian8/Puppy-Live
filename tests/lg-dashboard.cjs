const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
(async()=>{
 let targetA={isConnected:true,textContent:''},targetB={isConnected:true,textContent:''},pending=[];
 const ctx={roleTools:[],modulePeek:p=>p.includes('/store')?{balance:120,products:4}:{pending:2,review:3},moduleWarm:p=>new Promise(r=>pending.push([p,r])),e:x=>String(x??''),act:(a,id)=>' data-act="'+a+'" data-id="'+id+'"',toolIcon:k=>k,serial:1,token:'a',screen:'main',tab:'home',wantIdentity:()=> 'dog:10',$:s=>s==='#hero-task'?targetA:targetB};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync('modules/dashboard-client.js','utf8'),ctx);
 let html=vm.runInContext("dashboardHeroMetrics('dog:10')",ctx);assert.match(html,/120/);assert.match(html,/2<\/b>/);assert.match(html,/store\|dog:10/);
 html=vm.runInContext("dashboardHeroMetrics('owner')",ctx);assert.match(html,/货架在售/);assert.match(html,/4<\/b>/);assert.match(html,/3<\/b>/);
 vm.runInContext("loadDashboardHero('dog:10',{stamp:1,t:'a'})",ctx);
 assert.equal(targetA.textContent,2);assert.equal(targetB.textContent,120);
 for(const [p,r] of pending.splice(0))r(p.includes('task')?{pending:6}:{balance:150});await Promise.resolve();assert.equal(targetA.textContent,6);assert.equal(targetB.textContent,150);
 vm.runInContext("loadDashboardHero('dog:10',{stamp:1,t:'a'})",ctx);ctx.token='b';for(const [p,r] of pending.splice(0))r(p.includes('task')?{pending:99}:{balance:999});await Promise.resolve();assert.equal(targetA.textContent,2);assert.equal(targetB.textContent,120);
 console.log('PASS glass dashboard: role-specific cached metrics, click destinations, fresh update, account-switch late-response isolation')
})().catch(e=>{console.error(e);process.exitCode=1});
