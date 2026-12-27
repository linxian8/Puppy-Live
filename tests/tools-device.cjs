const {Miniflare}=require('miniflare'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const mf=new Miniflare({modules:true,scriptPath:'dist/server/index.js',compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});
 let checks=0;
 try{
 const db=await mf.getD1Database('DB');
 for(const file of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort().map(x=>x.slice(0,-4)))for(const s of fs.readFileSync('drizzle/'+file+'.sql','utf8').split('--> statement-breakpoint'))if(s.trim())await db.prepare(s.trim()).run();
 const call=async(path,method='GET',user=null,body=null,status=200)=>{const h={};if(user)h.Authorization='Bearer '+user.token;if(body)h['Content-Type']='application/json';const r=await mf.dispatchFetch('http://local/api'+path,{method,headers:h,body:body?JSON.stringify(body):undefined}),j=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(j));checks++;return j};
 const reg=nickname=>call('/register','POST',null,{nickname,password:'testpass-2000',adult:true},201);
 const o=await reg('测试主人'),d=await reg('测试成员'),x=await reg('无关用户'),o2=await reg('第二主人');
 const link=async(a,b)=>{await call('/users/'+b.uid+'/friend','PUT',a);await call('/users/'+a.uid+'/friend','PUT',b);const p=await call('/relationships/proposals','POST',a,{other:b.uid,role:'owner',terms:{}},201);await call('/relationships/proposals/'+p.id,'POST',b,{action:'accept',version:p.version,terms:{}});return (await call('/relationships','GET',a)).relations.find(r=>r.dog===b.uid&&r.active).id};
 const rid=await link(o,d),rid2=await link(o2,d),path='/tools/device/dog/'+rid,path2='/tools/device/dog/'+rid2;
 const caps=await call('/tools/device/panel','GET',d);assert.equal(caps.schema_version,1);assert.equal(caps.capabilities.battery.available,true);assert.equal(caps.capabilities.physical_connection_status.scope,'local');assert.equal(caps.capabilities.output_start.available,false);assert.equal(caps.capabilities.remote_output.available,false);assert.equal((await call('/tools/device/panel','POST',d,{},501)).code,'NOT_IMPLEMENTED');

 const id='52e390e4-37cd-497a-b81c-c4a87f3417ae',sample={device_id:id,kind:'trapped',battery:52,measured_at:Date.now()};
 await call(path,'GET',x,null,404);await call(path,'POST',o,{action:'share',consent:true,...sample},404);await call(path,'POST',d,{action:'share',...sample},400);
 await call(path,'POST',d,{action:'reading',...sample},409);
 assert.equal((await call('/tools/device/owner','GET',o)).shares.length,0);
 let result=await call(path,'POST',d,{action:'share',consent:true,...sample});assert.equal(result.shares[0].battery,52);
 assert.equal((await call('/tools/device/owner','GET',o)).shares[0].battery,52);
 assert.equal((await call('/tools/device/owner','GET',o2)).shares.length,0);
 assert.equal((await call('/tools/device/owner','GET',x)).shares.length,0);
 await call(path,'POST',d,{action:'reading',...sample,battery:101},400);
 await call(path,'POST',d,{action:'reading',...sample,battery:71});assert.equal((await call('/tools/device/owner','GET',o)).shares[0].battery,71);
 await call(path,'POST',d,{action:'revoke',device_id:id});assert.equal((await call('/tools/device/owner','GET',o)).shares.length,0);
 await call(path,'POST',d,{action:'reading',...sample},409);
 await call(path,'POST',d,{action:'share',consent:true,...sample});
 await call(path2,'POST',d,{action:'share',consent:true,...sample});
 await call('/tools/device/all/'+id,'DELETE',x);assert.equal((await call('/tools/device/owner','GET',o)).shares.length,1);
 await call('/tools/device/all/'+id,'DELETE',d);assert.equal((await call('/tools/device/owner','GET',o)).shares.length,0);assert.equal((await call('/tools/device/owner','GET',o2)).shares.length,0);
 await call(path,'POST',d,{action:'share',consent:true,...sample});
 await call('/relationships/'+rid+'/end','POST',d,{});
 assert.equal((await call('/tools/device/owner','GET',o)).shares.length,0);await call(path,'GET',d,null,404);
 console.log('PASS '+checks+' device checks, explicit consent, isolation, revocation, ending relationship, battery validation');
 }finally{await mf.dispose()}
})().catch(e=>{console.error(e);process.exitCode=1});
