// A circle archive is a live projection of the sources' permission checks.
// Never copy group/task/contract blobs or add private DMs to the projection.
const ARCHIVE_MAX_BYTES=10*1024*1024,ARCHIVE_TYPES=['all','image','video','audio','text','file','favorite'];
const archiveCanView=(owner='?1',me='?2')=>`EXISTS(SELECT 1 FROM relationships r WHERE r.owner=${owner} AND r.active=1 AND (r.owner=${me} OR r.dog=${me}) AND ${pairVisible('r')})`;
// The archive belongs to the relationship circle, not the separate chat's
// joined timestamp. Restore is a new access interval; simply rejoining chat
// leaves manual archive access unchanged.
const archiveJoined=alias=>`MAX(${alias}.created,COALESCE((SELECT MAX(ap.updated) FROM relationship_proposals ap WHERE ap.owner=${alias}.owner AND ap.dog=${alias}.dog AND ap.kind='restore' AND ap.status='accepted'),0))`;
async function archiveScope(db,me,scope){
 const sc=await taskScope(db,me,scope);
 if(!await one(db,'SELECT 1 WHERE '+archiveCanView(),sc.owner,me))err('小窝档案暂不可见',404);
 // Manual archive uploads are only shared with members present at upload time.
 // Unlike chat, leaving the chat itself does not remove a still-active relation.
 const membership=sc.own?null:await one(db,`SELECT ${archiveJoined('r')} joined FROM relationships r WHERE r.id=? AND r.dog=? AND r.active=1 AND ${pairVisible('r')}`,sc.relation,me);
 if(!sc.own&&!membership)err('小窝档案暂不可见',404);
 return {...sc,joined:membership?.joined||0};
}
const archiveBase=()=>`WITH records AS (
 SELECT 'g:'||m.id item_key,'group' source,'image' kind,'群聊图片' title,m.body message,
 m.src author,u.nickname author_name,m.created created,'群聊图片' file_name,f.mime mime,NULL bytes,f.id ref,
 NULL task_id,NULL relation_id,NULL period,NULL revision
 FROM puppy_group_messages m JOIN media f ON f.id=m.img AND f.entity=m.id AND f.purpose='group'
 JOIN puppy_group_members g ON g.owner=m.owner AND g.uid=?2 JOIN users u ON u.uid=m.src
 WHERE m.owner=?1 AND g.active=1 AND ${groupEligible('g')} AND ${groupMessageVisible()}
 UNION ALL
 SELECT 't:'||e.task_id||':'||e.relation_id||':'||e.period,'task','image',t.title,'',
 r.dog,u.nickname,e.submitted_at,'打卡照片',e.photo_mime,NULL,NULL,e.task_id,e.relation_id,e.period,NULL
 FROM puppy_task_entries e JOIN puppy_tasks t ON t.id=e.task_id
 JOIN relationships r ON r.id=e.relation_id AND r.owner=t.owner JOIN users u ON u.uid=r.dog
 WHERE t.owner=?1 AND ${taskActiveSQL} AND e.photo_key IS NOT NULL
 AND (r.dog=?2 OR (e.photo_revoked=0 AND (t.owner=?2 OR (t.visibility='public' AND e.photo_public=1
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=?2 AND b.dst=r.dog) OR (b.dst=?2 AND b.src=r.dog))))))
 UNION ALL
 SELECT 'c:'||c.id||':'||c.revision,'contract','text','认主契约',c.day||char(10)||c.words,
 r.dog,u.nickname,COALESCE(c.signed_at,c.updated),NULL,NULL,NULL,NULL,NULL,r.id,NULL,c.revision
 FROM puppy_contracts c JOIN relationships r ON r.id=c.relation_id JOIN users u ON u.uid=r.dog
 WHERE r.owner=?1 AND ${contractVisible('r')} AND (r.owner=?2 OR r.dog=?2) AND c.state='signed' AND c.shared=1
 UNION ALL
 SELECT 'a:'||c.id||':'||c.revision,'contract','audio','契约录音','',
 r.dog,u.nickname,COALESCE(c.signed_at,c.updated),'契约录音',CASE WHEN c.voice LIKE 'data:audio/ogg;%' THEN 'audio/ogg' ELSE 'audio/webm' END,NULL,NULL,NULL,r.id,NULL,c.revision
 FROM puppy_contracts c JOIN relationships r ON r.id=c.relation_id JOIN users u ON u.uid=r.dog
 WHERE r.owner=?1 AND ${contractVisible('r')} AND (r.owner=?2 OR r.dog=?2) AND c.state='signed' AND c.shared=1 AND length(c.voice)>0
 UNION ALL
 SELECT 'm:'||a.id,'manual',a.kind,a.title,a.message,a.author,u.nickname,a.created,
 a.file_name,a.mime,a.bytes,a.storage_key,NULL,NULL,NULL,NULL
 FROM puppy_archive_uploads a JOIN users u ON u.uid=a.author
 WHERE a.owner=?1 AND a.deleted IS NULL AND a.created>=MAX(?3,CASE WHEN ?1=?2 THEN 0 ELSE COALESCE((SELECT ${archiveJoined('vr')} FROM relationships vr WHERE vr.owner=?1 AND vr.dog=?2 AND vr.active=1 AND ${pairVisible('vr')}),9223372036854775807) END)
 AND (a.author=a.owner OR EXISTS(SELECT 1 FROM relationships ar WHERE ar.owner=a.owner AND ar.dog=a.author AND ar.active=1 AND ${pairVisible('ar')} AND ${archiveJoined('ar')}<=a.created))
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=?2 AND b.dst=a.author) OR (b.dst=?2 AND b.src=a.author))
), visible_records AS (
 SELECT records.*,EXISTS(SELECT 1 FROM puppy_archive_favorites fav WHERE fav.owner=?1 AND fav.uid=?2 AND fav.item_key=records.item_key) AS favorite
 FROM records WHERE ${archiveCanView()}
)`;
const archiveMeta=({ref,task_id,relation_id,period,revision,...row})=>row;
const archiveKey=key=>typeof key==='string'&&/^(?:g:\d+|t:\d+:\d+:(?:once|\d{4}-\d{2}-\d{2})|[ca]:\d+:\d+|m:\d+)$/.test(key)&&key.length<90;
async function archiveFind(db,me,sc,key){
 if(!archiveKey(key))err('资料不存在',404);
 const row=await one(db,archiveBase()+' SELECT * FROM visible_records WHERE item_key=?4',sc.owner,me,sc.joined,key);
 if(!row)err('资料暂不可见',404);
 return row;
}
function archiveName(input){
 const value=String(input||'文件').replace(/[\x00-\x1f\x7f/\\]/g,'_').trim().slice(0,120);
 return value||'文件';
}
function archiveFileType(b){
 const has=(s,i=0)=>String.fromCharCode(...b.slice(i,i+s.length))===s;
 if(b[0]===255&&b[1]===216&&b[2]===255)return ['image','image/jpeg'];
 if(b[0]===137&&has('PNG',1))return ['image','image/png'];
 if(has('RIFF')&&has('WEBP',8))return ['image','image/webp'];
 if(has('GIF87a')||has('GIF89a'))return ['image','image/gif'];
 if(has('ftyp',4))return ['video','video/mp4'];
 if(b[0]===26&&b[1]===69&&b[2]===223&&b[3]===163)return ['video','video/webm'];
 if(has('OggS'))return ['audio','audio/ogg'];
 if(has('ID3')||b[0]===255&&(b[1]&224)===224)return ['audio','audio/mpeg'];
 if(has('RIFF')&&has('WAVE',8))return ['audio','audio/wav'];
 // Unknown content is a download only, never displayed or executed inline.
 return ['file','application/octet-stream'];
}
const archiveFileHeaders=(mime,filename)=>({'Content-Type':mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Content-Disposition':(mime==='application/octet-stream'?'attachment':'inline')+"; filename*=UTF-8''"+encodeURIComponent(archiveName(filename)).replace(/['()*]/g,x=>'%'+x.charCodeAt(0).toString(16))});
async function archiveFile(db,me,sc,key,req,env){
 const row=await archiveFind(db,me,sc,key);
 if(row.source==='group')return groupApi(db,me,'/api/group-media/'+row.ref,'GET',req,env);
 if(row.source==='task')return taskApi(db,me,'/api/tools/task/'+row.task_id+'/'+row.relation_id+'/'+row.period+'/photo','GET',req,env);
 if(row.source==='contract'&&row.kind==='audio'){
  const c=await one(db,`SELECT c.voice FROM puppy_contracts c JOIN relationships r ON r.id=c.relation_id WHERE c.id=? AND c.revision=? AND c.state='signed' AND c.shared=1 AND r.owner=? AND (r.owner=? OR r.dog=?) AND ${contractVisible('r')}`,uid(key.split(':')[1]),row.revision,sc.owner,me,me);
  if(!c?.voice)err('录音暂不可见',404);
  const data=atob(c.voice.slice(c.voice.indexOf(',')+1)),bytes=Uint8Array.from(data,x=>x.charCodeAt(0));
  return new Response(bytes,{headers:archiveFileHeaders(row.mime,row.file_name)});
 }
 if(row.source==='manual'&&row.ref){
  const object=await env.BUCKET.get(row.ref);if(!object)err('文件不存在',404);
  // Recheck after asynchronous retrieval, in case the original record was removed.
  await archiveFind(db,me,sc,key);
  return new Response(object.body,{headers:archiveFileHeaders(row.mime,row.file_name)});
 }
 err('资料暂无附件',404);
}
async function archiveApi(db,me,path,method,req,env){
 const url=new URL(req.url),scope=url.searchParams.get('scope'),sc=await archiveScope(db,me,scope),base='/api/tools/archive';
 const match=path.match(/^\/api\/tools\/archive\/(file|item)\/([^/]+)$/);
 if(match&&method==='GET'){let key;try{key=decodeURIComponent(match[2])}catch{err('资料不存在',404)}return match[1]==='file'?archiveFile(db,me,sc,key,req,env):json(archiveMeta(await archiveFind(db,me,sc,key)))}
 if(path===base&&method==='GET'){
  const cat=url.searchParams.get('category')||'all';if(!ARCHIVE_TYPES.includes(cat))err('请选择分类');
  const q=str(url.searchParams.get('q')||'',100);
  const before=url.searchParams.get('before'),beforeKey=url.searchParams.get('beforeKey');
  if(before!==null&&(!Number.isSafeInteger(Number(before))||!archiveKey(beforeKey)))err('请重新加载');
  const where=` WHERE (?4='all' OR (?4='favorite' AND favorite=1) OR kind=?4)
 AND (?5='' OR instr(lower(title||' '||message||' '||COALESCE(file_name,'')||' '||author_name),lower(?5))>0)
 AND (?6=0 OR COALESCE(created,0)<?6 OR (COALESCE(created,0)=?6 AND item_key<?7))`;
  const rows=await all(db,archiveBase()+' SELECT * FROM visible_records'+where+' ORDER BY COALESCE(created,0) DESC,item_key DESC LIMIT 61',sc.owner,me,sc.joined,cat,q,Number(before)||0,beforeKey||'');
  return json({owner:sc.owner,rows:rows.slice(0,60).map(archiveMeta),more:rows.length>60});
 }
 if(path===base+'/favorite'&&method==='POST'){
  const o=await body(req);if(typeof o.favorite!=='boolean')err('请选择有效操作');
  await archiveFind(db,me,sc,o.key);
  if(o.favorite)await run(db,'INSERT OR IGNORE INTO puppy_archive_favorites(uid,owner,item_key,created) VALUES(?,?,?,?)',me,sc.owner,o.key,now());
  else await run(db,'DELETE FROM puppy_archive_favorites WHERE uid=? AND owner=? AND item_key=?',me,sc.owner,o.key);
  return json({ok:true});
 }
 if(path===base+'/remove'&&method==='POST'){
  const o=await body(req),row=await archiveFind(db,me,sc,o.key);
  if(row.source!=='manual'||row.author!==me)err('只能移除自己主动上传的资料',403);
  await run(db,'UPDATE puppy_archive_uploads SET deleted=? WHERE owner=? AND author=? AND id=? AND deleted IS NULL',now(),sc.owner,me,uid(o.key.split(':')[1]));
  if(row.ref)await env.BUCKET.delete(row.ref);
  return json({ok:true});
 }
 if(path===base&&method==='POST'){
  await limited(db,'archive-upload:'+me,30,3600000);
  if(Number(req.headers.get('content-length'))>ARCHIVE_MAX_BYTES+20000)err('请选择小于 10 MB 的文件',413);
  if(!req.headers.get('content-type')?.startsWith('multipart/form-data'))err('请求格式有误');
  const f=await req.formData(),nonce=str(f.get('nonce'),100,8);
  const existing=await one(db,'SELECT id,owner,deleted FROM puppy_archive_uploads WHERE author=? AND nonce=?',me,nonce);
  if(existing){if(existing.owner!==sc.owner||existing.deleted)err('请重新上传',409);return json({id:existing.id},201)}
  if(f.get('share')!=='yes')err('请确认向当前小窝成员共享');
  const file=f.get('file'),title=str(f.get('title')||'',100),message=str(f.get('message')||'',3000);
  let kind='text',mime=null,filename=null,key=null,bytes=0;
  if(file&&typeof file.arrayBuffer==='function'&&file.size){
   if(file.size>ARCHIVE_MAX_BYTES)err('请选择小于 10 MB 的文件',413);
   const buffer=new Uint8Array(await file.arrayBuffer());bytes=buffer.length;
   if(!bytes||bytes>ARCHIVE_MAX_BYTES)err('请选择有效文件',413);
   [kind,mime]=archiveFileType(buffer);filename=archiveName(file.name);
   // Generic files are always downloads; media types require recognized signatures.
   key='archive/'+rand();await env.BUCKET.put(key,buffer);
  }
  if(!title&&!message&&!key)err('请填写留言或添加文件');
  try{
   const row=await one(db,`INSERT OR IGNORE INTO puppy_archive_uploads(owner,author,nonce,kind,title,message,file_name,mime,storage_key,bytes,created)
     SELECT ?1,?2,?4,?5,?6,?7,?8,?9,?10,?11,?3 WHERE ${archiveCanView()} RETURNING id`,
     sc.owner,me,now(),nonce,kind,title||filename||'小窝留言',message,filename,mime,key,bytes);
   if(row)return json(row,201);
   if(key)await env.BUCKET.delete(key);
   const old=await one(db,'SELECT id,owner,deleted FROM puppy_archive_uploads WHERE author=? AND nonce=?',me,nonce);
   if(old&&old.owner===sc.owner&&!old.deleted)return json({id:old.id},201);
   err('资料未保存，请重新查看小窝',409);
  }catch(ex){if(key)await env.BUCKET.delete(key);throw ex}
 }
 err('页面不存在',404);
}
