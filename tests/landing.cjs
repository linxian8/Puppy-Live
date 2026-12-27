const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{Miniflare}=require('miniflare');
(async()=>{const mf=new Miniflare({modules:true,scriptPath:'dist/server/index.js',compatibilityDate:'2025-09-01',d1Databases:['DB'],r2Buckets:['BUCKET']});
try{let checks=0;const req=async(path,status=200)=>{let r=await mf.dispatchFetch('http://localhost'+path);assert.equal(r.status,status,path);checks++;return r};
const landing=await (await req('/')).text();assert(landing.includes('每一天，'));assert(landing.includes('/home.css'));assert(!landing.includes('/tools.css'));assert(landing.includes('/download?v=21'));assert(landing.includes('href="/app"'));assert(landing.includes('自建版本'));
const css=await req('/home.css');assert(css.headers.get('content-type').startsWith('text/css'));assert.equal(await css.text(),fs.readFileSync('client/home.css','utf8'));
await req('/showcase/unknown.jpg',404);
const manifest=await (await req('/api/version')).json();assert.equal(manifest.versionCode,21);
const apkFile='android/build/Puppy-Live-Social-21.apk';
if(fs.existsSync(apkFile)){assert.equal(manifest.available,true);assert.equal(manifest.sha256,crypto.createHash('sha256').update(fs.readFileSync(apkFile)).digest('hex'));const apk=Buffer.from(await(await req('/download?v=21')).arrayBuffer());assert.equal(crypto.createHash('sha256').update(apk).digest('hex'),manifest.sha256)}
else{assert.equal(manifest.available,false);await req('/download?v=21',404)}
for(const [route,file] of [['/app','index.html'],['/app.js','app.js'],['/style.css','style.css'],['/tools.css','tools.css'],['/admin','admin.html']])assert.equal(await (await req(route)).text(),fs.readFileSync('client/'+file,'utf8'));
console.log('PASS '+checks+' landing, asset, current APK and app/admin route checks');}finally{await mf.dispose()}})().catch(e=>{console.error(e);process.exitCode=1});
