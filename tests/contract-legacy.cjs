const {Miniflare}=require('miniflare'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const mf=new Miniflare({modules:true,script:"export default {fetch(){return new Response('ok')}}",compatibilityDate:'2025-09-01',d1Databases:['DB']});try{
 const db=await mf.getD1Database('DB');
 const migrate=async f=>{for(const s of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(s.trim())await db.prepare(s.trim()).run()};
 const run=(q,...p)=>db.prepare(q).bind(...p).run();
 const all=(q,...p)=>db.prepare(q).bind(...p).all().then(x=>x.results);
 for(const f of ['0000_social.sql','0001_relationships.sql','0004_contract.sql'])await migrate(f);
 for(let uid=1;uid<=4;uid++)await run('INSERT INTO users(uid,nickname,salt,password,created) VALUES(?,?,?,?,?)',uid,'测试'+uid,'salt','password',1);
 await run('INSERT INTO relationships(id,owner,dog,active,version,created,updated) VALUES(1,1,2,1,1,10,10),(2,3,4,1,1,10,10)');
 // Exact persisted latest contract event uniquely identifies an older trusted trigger notice.
 await run("INSERT INTO puppy_contracts(id,relation_id,state,shared,day,words,created,updated) VALUES(1,1,'invited',1,'2025-01-01','约定',20,20)");
 await run("UPDATE puppy_contracts SET state='review',revision=2,updated=21,signature='签名' WHERE id=1");
 await run("UPDATE puppy_contracts SET state='signed',revision=3,updated=22,signed_at=22 WHERE id=1");
 // Unrelated manual copy, even identical text and generated-looking nonce, has no matching timestamp.
 await run("INSERT INTO messages(src,dst,body,nonce,created) VALUES(1,2,'契约证书已生成','deadbeefdeadbeefdeadbeefdeadbeef',23)");
 // Ambiguous legacy candidate is never labeled.
 await run("INSERT INTO puppy_contracts(id,relation_id,state,shared,day,words,created,updated) VALUES(2,2,'invited',1,'2025-01-01','约定',30,30)");
 await run("INSERT INTO messages(src,dst,body,nonce,created) VALUES(3,4,'有一份新的契约邀请','cafebabecafebabecafebabecafebabe',30)");
 await migrate('0013_contract_cards.sql');
 const cards=await all("SELECT cm.*,m.created,m.body FROM puppy_contract_message cm JOIN messages m ON m.id=cm.message_id");
 assert.equal(cards.length,1);assert.equal(cards[0].contract_id,1);assert.equal(cards[0].event,'signed');assert.equal(cards[0].revision,3);assert.equal(cards[0].created,22);
 await run("UPDATE puppy_contracts SET state='invited',revision=4,updated=24,signed_at=NULL WHERE id=1");
 const newer=await all("SELECT cm.*,m.body FROM puppy_contract_message cm JOIN messages m ON m.id=cm.message_id WHERE cm.contract_id=1 ORDER BY cm.revision");
 assert.equal(newer.length,2);assert.equal(newer[1].event,'amended');assert.equal(newer[1].body,'主人邀请你签署修改后的认主契约');
 console.log('PASS additive contract-card migration, verified legacy state, no forged/ambiguous text classification, amendment trigger');
 }finally{await mf.dispose()}
})().catch(e=>{console.error(e);process.exitCode=1});
