const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{Miniflare}=require('miniflare');
(async()=>{const mf=new Miniflare({modules:true,scriptPath:'dist/server/index.js',compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});
try{
 let checks=0;const req=async(path,status=200)=>{const r=await mf.dispatchFetch('http://localhost'+path);assert.equal(r.status,status,path);checks++;return r};
 const home=await(await req('/')).text();assert(home.includes('href="/releases"'));
 const history=await(await req('/releases')).text();assert(history.includes('每一次进步。'));assert(history.includes('Social.21'));assert(!history.includes('__RELEASE_ROWS__'));assert.equal((history.match(/>下载 APK</g)||[]).length,fs.existsSync('android/build/Puppy-Live-Social-21.apk')?1:0);
 const css=await req('/releases.css');assert(css.headers.get('content-type').startsWith('text/css'));assert.equal(await css.text(),fs.readFileSync('client/releases.css','utf8'));
 await req('/downloads/Puppy-Live-Social-20.apk',404);await req('/downloads/unknown.apk',404);
 const latest=await(await req('/api/version')).json();assert.equal(latest.versionCode,21);assert.equal(latest.url,'/download?v=21');
 if(latest.available){const bytes=Buffer.from(await(await req(latest.url)).arrayBuffer());assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),latest.sha256)}else await req(latest.url,404);
 console.log('PASS '+checks+' release history and exact-download checks');
}finally{await mf.dispose()}})().catch(e=>{console.error(e);process.exitCode=1});
