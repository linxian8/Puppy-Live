const assert=require('node:assert/strict'),fs=require('node:fs');
const style=fs.readFileSync('client/tools.css','utf8'),lg=fs.readFileSync('modules/zzz-liquid-glass.css','utf8'),app=fs.readFileSync('client/app.js','utf8'),html=fs.readFileSync('client/index.html','utf8');
for(const cls of ['tabnav','role-overview-card','dash-shortcut','dash-widget','forumtools','post-detail','chatlog','profile-top','drawer','modal-panel','task-card','store-ticket','contract-box','puppy-status-grid','device-card','loc-map','tree-card','relation-message','contract-message','bubble','hero-metric'])assert(lg.includes('.'+cls),'missing LG visual coverage '+cls);
assert(style.trim().endsWith(lg.trim()));assert(lg.includes('--lg-wall'));assert(lg.includes('--lg-glass'));assert(lg.includes('backdrop-filter'));assert(lg.includes('prefers-reduced-motion'));assert(lg.includes('prefers-reduced-transparency'));assert(lg.includes('max-width:350px'));
assert(app.includes('class="brand-glyph"'));assert(app.includes("aria-current=\"page\""));assert(html.includes('/tools.css'));assert(app.includes("||'21')+'</p>"));
const xml=fs.readFileSync('android/res/drawable-anydpi-v33/puppy.xml','utf8');assert(xml.includes('monochrome'));assert(fs.existsSync('brand/puppy-live.svg'));
const manifest=fs.readFileSync('android/AndroidManifest.xml','utf8'),native=fs.readFileSync('android/src/com/yourpuppy/social/MainActivity.java','utf8');
assert(manifest.includes('android:versionCode="21"'));assert(native.includes('YourPuppySocial/21'));
console.log('PASS LG coverage, local stylesheet precedence, contrast fallback, motion, small screens, original B logo, matching app version');
