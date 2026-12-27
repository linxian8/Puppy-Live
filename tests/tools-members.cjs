const {Miniflare}=require('miniflare'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{const mf=new Miniflare({modules:true,scriptPath:'dist/server/index.js',compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});let checks=0;
try{const db=await mf.getD1Database('DB');for(const file of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())for(const stmt of fs.readFileSync('drizzle/'+file,'utf8').split('--> statement-breakpoint'))if(stmt.trim())await db.prepare(stmt.trim()).run();
async function call(path,method='GET',auth=null,body=null,status=200){const h={};if(auth)h.Authorization='Bearer '+auth.token;if(body)h['Content-Type']='application/json';const r=await mf.dispatchFetch('http://localhost/api'+path,{method,headers:h,body:body?JSON.stringify(body):undefined});const j=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(j));checks++;return j}
const reg=name=>call('/register','POST',null,{nickname:name,password:'safe-test-1234',adult:true},201);
const a=await reg('主人甲'),b=await reg('小狗乙'),c=await reg('小狗丙'),d=await reg('其他主人');
const pair=async(x,y)=>{await call('/users/'+y.uid+'/friend','PUT',x);await call('/users/'+x.uid+'/friend','PUT',y);const p=await call('/relationships/proposals','POST',x,{other:y.uid,role:'owner',terms:{}},201);await call('/relationships/proposals/'+p.id,'POST',y,{action:'accept',version:p.version,terms:{}});return (await call('/relationships','GET',x)).relations.find(r=>r.owner===x.uid&&r.dog===y.uid).id};
const r1=await pair(a,b),r2=await pair(a,c),r3=await pair(d,b);
const get=(actor,role,status)=>call('/tools/members?identity='+encodeURIComponent(role),'GET',actor,null,status);
assert.equal((await get(a,'owner')).people.length,2);
assert.deepEqual((await get(b,'dog:'+r1)).people.map(x=>x.uid).sort(),[b.uid,c.uid].sort());
assert.equal((await get(b,'dog:'+r3)).people.length,1);
await get(c,'dog:'+r1,403);await get(d,'dog:'+r1,403);await get(b,'personal',400);
await call('/relationships/'+r2+'/end','POST',c,{});
assert.equal((await get(b,'dog:'+r1)).people.length,1);
await get(c,'dog:'+r2,403);
console.log('PASS '+checks+' member API checks, relationship scope isolated');
}finally{await mf.dispose()}})().catch(e=>{console.error(e);process.exitCode=1});
