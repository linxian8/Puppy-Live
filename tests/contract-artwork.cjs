const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('modules/contract-client.js','utf8');
let labels=[],colors=[],paths=[];
const gradient={addColorStop:(p,c)=>colors.push(c)};
const brush=new Proxy({measureText:s=>({width:Array.from(s).length*49}),fillText:s=>labels.push(s),createLinearGradient:()=>gradient},{get(t,p){return p in t?t[p]:(()=>{})}});
const c={width:0,height:0,getContext:()=>brush};
const context={roleModules:{},roleModuleActions:{},roleWidgets:{},Path2D:function(d){paths.push(d)},c};
vm.createContext(context);vm.runInContext(source,context);
const expected='我自愿认你为主人，成为你的小狗。\n我愿忠诚于你，珍惜你的信任，守好我们的约定。\n我愿服从你的指引，认真完成你交给我的任务。';
assert.equal(vm.runInContext('contractTemplate',context),expected);
assert.equal(vm.runInContext('contractWrap(contractTemplate,s=>Array.from(s).length*49).length',context),3);
for(const blue of [true,false]){
 labels=[];colors=[];paths=[];
 vm.runInContext(`contractDrawCertificate(c,{owner_name:'示例主人',dog_name:'示例小狗'},{id:4,revision:7,day:'2025-05-02',words:contractTemplate,signature:'示例签名'},${blue})`,context);
 assert.equal(c.width,1440);assert.equal(c.height,1894);assert.ok(labels.includes('认 主 契 约'));assert.ok(labels.includes('已认主'));assert.ok(labels.includes('示例签名'));assert.ok(labels.some(s=>s.includes('2025 年 05 月 02 日')));
 assert.ok(paths.some(s=>s==='M720 676C610 552 610 800 720 676C830 552 830 800 720 676'));assert.ok(colors.includes(blue?'#182e4d':'#6d283a'));
}
assert.ok(source.includes("是否要和你的小狗缔结主仆契约？"));
assert.ok(!source.includes('id="contract-revoke"'));assert.ok(source.includes('id="contract-amend"'));assert.ok(source.includes("roleModuleActions['contract-manage']"));
console.log('PASS Wall47 artwork geometry, both themes, exact template, textual signature, revision and management entry');
