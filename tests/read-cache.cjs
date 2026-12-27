const assert=require('node:assert/strict');
require('../client/cache.js');
let time=1000,net=0;const storage=new Map();const disk={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
const C=global.SocialReadCache, opts={clock:()=>time,maxEntries:3,maxChars:10000,maxAge:1000};
(async()=>{
 const c=new C(disk,opts);c.select('session-A');
 const fetcher=async()=>{net++;return{n:net}};
 assert.deepEqual(await c.read('/posts',fetcher,{ttl:100}),{n:1});
 assert.deepEqual(await c.read('/posts',fetcher,{ttl:100}),{n:1});assert.equal(net,1);
 time+=101;let updated;assert.deepEqual(await c.read('/posts',fetcher,{ttl:100,onChange:v=>updated=v}),{n:1});await new Promise(r=>setImmediate(r));assert.deepEqual(updated,{n:2});
 const reopened=new C(disk,opts);reopened.select('session-A');assert.deepEqual(reopened.get('/posts').data,{n:2});
 // changed user should never read previous authenticated data
 reopened.select('session-B');assert.equal(reopened.get('/posts'),null);reopened.select('');assert.equal(storage.size,0);
 c.select('session-A');let resolve;const f=()=>new Promise(r=>resolve=r);
 const a=c.fresh('/chats',f),b=c.fresh('/chats',f);await Promise.resolve();resolve([1]);assert.deepEqual(await a,[1]);assert.deepEqual(await b,[1]);
 let oldResolve;const old=c.fresh('/posts',()=>new Promise(r=>oldResolve=r));await Promise.resolve();c.invalidate(k=>k.startsWith('/posts'));oldResolve('old');await old;assert.equal(c.get('/posts'),null);
 c.put('/posts',{v:3});time+=2000;assert.equal(c.get('/posts'),null);
 c.clear();assert.equal(storage.size,0);
 console.log('PASS cache immediate repeat, background revalidation, persistent reload, account isolation, in-flight reuse, invalidation, expiry & clear');
})().catch(e=>{console.error(e);process.exitCode=1})
