import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
let failures=0;
for(const f of readdirSync('tests').filter(f=>f.endsWith('.cjs')).sort()){
 const r=spawnSync(process.execPath,['tests/'+f],{stdio:'inherit'});
 if(r.status!==0){console.error('FAIL '+f);failures++}
}
if(failures)process.exitCode=1;
