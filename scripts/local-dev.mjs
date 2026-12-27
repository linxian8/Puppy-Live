import {Miniflare} from 'miniflare';
import {readdirSync,readFileSync} from 'node:fs';
const port=Number(process.env.PORT||8787);
const bindings={};
for(const name of ['PUPPY_ADMIN_KEY_HASH','TASK_SCHEDULER_TOKEN'])if(process.env[name])bindings[name]=process.env[name];
const mf=new Miniflare({modules:true,scriptPath:'dist/server/index.js',compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET'],bindings,host:'127.0.0.1',port});
try{
 const db=await mf.getD1Database('DB');
 for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())for(const part of readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(part.trim())await db.prepare(part.trim()).run();
 console.log('Puppy Live local development (temporary empty database): '+await mf.ready);
}catch(e){await mf.dispose();throw e}
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{await mf.dispose();process.exit(0)});
