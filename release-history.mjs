import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function releaseHistory(release){
 const history=JSON.parse(await readFile('releases/history.json','utf8'));
 const archives={};
 for(const f of (await readdir('releases')).filter(f=>/^Puppy-Live-Social-[1-9][0-9]*\.apk$/.test(f))){
  const code=Number(f.match(/(\d+)\.apk$/)[1]);
  if(code>=release.versionCode||code<release.versionCode-4)continue;
  const bytes=await readFile('releases/'+f);
  archives[code]={filename:f,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),base64:bytes.toString('base64')};
 }
 const rows=history.map(item=>{
  const current=item.code===release.versionCode, archived=archives[item.code];
  const tag=current?['newest','当前版本']:item.kind==='apk'?(archived?['archived','历史安装包']:['','早期版本']):['',({website:'官网',server:'后端',preview:'设计预览'})[item.kind]];
  const action=(current&&release.available)||archived?'<div class="release-download"><a class="button outlined" href="'+(current?'/download':'/downloads/'+escape(archived.filename))+'">下载 APK</a><span>'+Math.round((current?release.size:archived.size)/1024)+' KB'+(current?'':' · 兼容性待验证')+'</span></div>':item.kind==='apk'?'<div class="release-download"><span class="archive-note">仅保留更新日志</span></div>':'';
  return '<article class="release-row"><div class="release-info"><h3>'+escape(item.name)+'</h3><time datetime="'+escape(item.date)+'">'+escape(item.date)+'</time><span class="release-tag '+tag[0]+'">'+tag[1]+'</span></div><div class="release-content"><h4>'+escape(item.title)+'</h4><ul>'+item.notes.map(n=>'<li>'+escape(n)+'</li>').join('')+'</ul>'+action+'</div></article>';
 }).join('\n');
 const html=(await readFile('client/releases.html','utf8')).replace('__LATEST_VERSION__',escape(release.versionName)).replace('__RELEASE_ROWS__',rows);
 return {html,css:await readFile('client/releases.css','utf8'),archives};
}
