const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const env={roleModules:{},roleWidgets:{},roleModuleActions:{}};
vm.createContext(env);vm.runInContext(fs.readFileSync('modules/task-client.js','utf8'),env);
const paths=vm.runInContext("['accept','decline','submit','approve','photo'].map(a=>taskRoute({id:12,relation:3,period:'once'},a))",env);
assert.deepEqual(Array.from(paths),['/tools/task/12/3/accept','/tools/task/12/3/decline','/tools/task/12/3/once/submit','/tools/task/12/3/once/approve','/tools/task/12/3/once/photo']);
// Fixed Shanghai day: later today and an active overnight task count; tomorrow never does.
const day=Date.parse('2026-12-25T12:00:00+08:00');env.day=day;env.at=Date.parse;assert.equal(vm.runInContext("taskToday({start:at('2026-12-25T23:00:00+08:00'),end:at('2026-12-26T01:00:00+08:00')},day)",env),true);assert.equal(vm.runInContext("taskToday({start:at('2026-12-26T00:00:00+08:00'),end:at('2026-12-26T02:00:00+08:00')},day)",env),false);assert.equal(vm.runInContext("taskToday({start:at('2026-12-24T23:00:00+08:00'),end:at('2026-12-25T01:00:00+08:00')},day)",env),true);
const dashboardEnv={me:{uid:100},roleTools:[{k:'task'},{k:'store'},{k:'members'},{k:'status'},{k:'device'}],localStorage:{getItem:k=>dashboardEnv.data[k]||null},data:{}};
vm.createContext(dashboardEnv);vm.runInContext(fs.readFileSync('modules/dashboard-client.js','utf8'),dashboardEnv);
const layout=()=>Array.from(vm.runInContext("dashboardLayout('owner')",dashboardEnv));assert.deepEqual(layout(),['task','status','store']);
dashboardEnv.data.puppy_dashboard_v1_100_owner=JSON.stringify(['device','members','device','store','invalid']);
assert.deepEqual(layout(),['device','store']);assert.deepEqual(Array.from(vm.runInContext("dashboardLayout('dog:3')",dashboardEnv)),['task','status','store']);
dashboardEnv.me={uid:101};assert.deepEqual(layout(),['task','status','store']);
console.log('PASS task client route mapping and dashboard identity/account isolation');
const ui=fs.readFileSync('modules/task-client.js','utf8'),css=fs.readFileSync('modules/zz-expressive.css','utf8');
assert.ok(ui.includes('role="switch"'));assert.ok(!ui.includes("'task-skip'")&&!ui.includes("'task-more'"));
assert.ok(ui.includes("filePicker('taskFile','file'"));assert.ok(css.includes('input[type=radio],.task-form input[type=checkbox]')&&css.includes('max-width:20px'));
console.log('PASS task rest switch and fixed-width photo audience controls');
