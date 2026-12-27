import {readFile,writeFile,readdir} from 'node:fs/promises';
const files=await readdir('modules');const read=async predicate=>(await Promise.all(files.filter(predicate).sort().map(f=>readFile('modules/'+f,'utf8')))).join('\n;\n');
const js="'use strict';\nconst roleModules=Object.create(null),roleWidgets=Object.create(null),roleModuleActions=Object.create(null);\n"+await read(f=>f.endsWith('-client.js'));
const css=(await Promise.all(files.filter(f=>f.endsWith('.css')).sort().map(f=>readFile('modules/'+f,'utf8')))).join('\n');
await writeFile('client/tool-modules.js',js);await writeFile('client/tools.css',css);
