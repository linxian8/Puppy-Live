import { HOME, APP, CSS, CLIENT, CACHE, TOOLS, TOOLS_CSS, APK, RELEASE, ADMIN_HTML, ADMIN_JS, ADMIN_CSS, HOME_CSS, SHOWCASE, RELEASE_HISTORY, RELEASE_CSS, ARCHIVED_APKS } from './assets.mjs';
const categories=['日常交流','寻找伙伴','经验分享','建议反馈'];
const now=()=>Date.now(), enc=new TextEncoder(), rand=()=>crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const hash=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
async function pw(p,s){const k=await crypto.subtle.importKey('raw',enc.encode(p),'PBKDF2',false,['deriveBits']);return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:enc.encode(s),iterations:100000,hash:'SHA-256'},k,256))}
const err=(s,status=400)=>{throw Object.assign(new Error(s),{status})};
const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const html=(x,type='text/html')=>new Response(x,{headers:{'Content-Type':type+'; charset=utf-8','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https://tile.openstreetmap.org; media-src 'self' blob: data:; connect-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'",'Cache-Control':'no-cache'}});
const str=(x,max,min=0)=>{if(typeof x!=='string'||x.trim().length<min||x.length>max)err('请检查输入内容');return x.trim()};
const uid=x=>{const n=Number(x);if(!Number.isSafeInteger(n)||n<1)err('无效编号');return n};
const sql=(db,q,...a)=>db.prepare(q).bind(...a);
const one=(db,q,...a)=>sql(db,q,...a).first();
const all=async(db,q,...a)=>(await sql(db,q,...a).all()).results;
const run=(db,q,...a)=>sql(db,q,...a).run();
async function limited(db,k,max,period){const bucket=Math.floor(now()/period);const row=await one(db,'INSERT INTO limits(key,bucket,n) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET n=CASE WHEN bucket=excluded.bucket THEN n+1 ELSE 1 END,bucket=excluded.bucket RETURNING n',k,bucket);if(row.n>max)err('操作太频繁，请稍后再试',429)}
const visible=(col='u.uid')=>`NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=? AND b.dst=${col}) OR (b.dst=? AND b.src=${col}))`;
const profileCols='u.uid,u.nickname,u.bio,u.avatar,u.cover,u.created';
// Viewer-relative social state is shared by people lists and exact UID search.
const viewerSocialCols="EXISTS(SELECT 1 FROM follows WHERE src=?1 AND dst=u.uid) following,EXISTS(SELECT 1 FROM follows WHERE dst=?1 AND src=u.uid) follows_me,EXISTS(SELECT 1 FROM friendships fs WHERE fs.lo=min(u.uid,?1) AND fs.hi=max(u.uid,?1) AND fs.status='accepted') friend,(SELECT CASE WHEN fs.requester=?1 THEN 'outgoing' ELSE 'incoming' END FROM friendships fs WHERE fs.lo=min(u.uid,?1) AND fs.hi=max(u.uid,?1) AND fs.status='pending') friend_request";

async function profile(db,me,other){const r=await one(db,`SELECT ${profileCols}, (SELECT count(*) FROM follows WHERE src=u.uid) following_count,(SELECT count(*) FROM follows WHERE dst=u.uid) followers_count,(SELECT count(*) FROM likes l JOIN posts p ON l.post=p.id WHERE p.uid=u.uid) likes_count, EXISTS(SELECT 1 FROM follows WHERE src=? AND dst=u.uid) following, EXISTS(SELECT 1 FROM follows WHERE dst=? AND src=u.uid) follows_me, EXISTS(SELECT 1 FROM mute WHERE src=? AND dst=u.uid) muted, EXISTS(SELECT 1 FROM friendships f WHERE f.lo=min(u.uid,?1) AND f.hi=max(u.uid,?1) AND f.status='accepted') friend,(SELECT CASE WHEN f.requester=?1 THEN 'outgoing' ELSE 'incoming' END FROM friendships f WHERE f.lo=min(u.uid,?1) AND f.hi=max(u.uid,?1) AND f.status='pending') friend_request FROM users u WHERE u.uid=? AND ${visible()}`,me,me,me,other,me,me);if(!r)err('用户不存在或暂不可见',404);return r}
async function exists(db,me,other){if(me===other)err('请选择其他用户');await profile(db,me,other)}
const postsSQL=`SELECT p.id,p.uid,p.title,p.body,p.category,p.img,p.created,p.updated,p.featured,p.pinned,p.kind,p.poll_options,u.nickname,u.avatar,(SELECT count(*) FROM comments c WHERE c.post=p.id) replies,(SELECT count(*) FROM likes l WHERE l.post=p.id) likes,EXISTS(SELECT 1 FROM likes l WHERE l.post=p.id AND l.uid=?) liked,EXISTS(SELECT 1 FROM bookmarks b WHERE b.post=p.id AND b.uid=?) saved FROM posts p JOIN users u ON u.uid=p.uid`;
async function mediaOwned(db,me,id,purpose){if(!id)return null;const row=await one(db,'SELECT id FROM media WHERE id=? AND uid=? AND purpose=? AND entity IS NULL',id,me,purpose);if(!row)err('图片无效，请重新选择');return id}
async function session(db,me){const token=rand();await run(db,'INSERT INTO sessions VALUES(?,?,?)',await hash(token),me,now()+30*864e5);return {uid:me,token}}
async function body(req){if(Number(req.headers.get('content-length'))>5000000)err('文件太大',413);try{return await req.json()}catch{err('请求格式错误')}}

// All agreements describe only future in-app relationship formation. Ending is always unilateral.
const agreementKeys=['owner_no_owner','owner_no_dog','dog_no_owner','dog_no_dog'];
const parseAgreement=o=>agreementKeys.map(k=>{if(o[k]!==undefined&&typeof o[k]!=='boolean')err('请选择有效的协议选项');return Number(o[k]===true)});
const relationViewSQL='SELECT r.*,a.nickname owner_name,a.avatar owner_avatar,b.nickname dog_name,b.avatar dog_avatar FROM relationships r JOIN users a ON a.uid=r.owner JOIN users b ON b.uid=r.dog';
const proposalViewSQL='SELECT p.*,a.nickname owner_name,a.avatar owner_avatar,b.nickname dog_name,b.avatar dog_avatar,r.id relation_id,r.active relation_active,r.version relation_version FROM relationship_proposals p JOIN users a ON a.uid=p.owner JOIN users b ON b.uid=p.dog LEFT JOIN relationships r ON r.owner=p.owner AND r.dog=p.dog';
const pairVisible=(alias)=>'NOT EXISTS(SELECT 1 FROM blocks WHERE (src='+alias+'.owner AND dst='+alias+'.dog) OR (src='+alias+'.dog AND dst='+alias+'.owner))';
const getProposal=(db,me,id)=>one(db,proposalViewSQL+' WHERE p.id=? AND (p.owner=? OR p.dog=?) AND '+pairVisible('p'),id,me,me);
const mutualFriends=async(db,a,b)=>!!await one(db,"SELECT 1 FROM friendships WHERE lo=? AND hi=? AND status='accepted' AND NOT EXISTS(SELECT 1 FROM blocks WHERE (src=? AND dst=?) OR (src=? AND dst=?))",Math.min(a,b),Math.max(a,b),a,b,b,a);
async function friendAction(db,me,other,method,req,url){
 await exists(db,me,other);
 const lo=Math.min(me,other),hi=Math.max(me,other),t=now();
 if(method==='PUT'){
  const o=await req.json().catch(()=>({}));
  await limited(db,'friend:'+me,60,3600000);
  let r;
  if(o.accept===true){
   r=await one(db,"UPDATE friendships SET status='accepted',updated=? WHERE lo=? AND hi=? AND ((status='pending' AND requester<>?) OR status='accepted') RETURNING status",t,lo,hi,me);
   if(!r)err('好友申请已更新，请刷新',409);
  }else{
   r=await one(db,"INSERT INTO friendships(lo,hi,requester,status,created,updated) VALUES(?,?,?,'pending',?,?) ON CONFLICT(lo,hi) DO UPDATE SET status=CASE WHEN friendships.requester<>excluded.requester THEN 'accepted' ELSE friendships.status END,updated=excluded.updated RETURNING status",lo,hi,me,t,t);
  }
  return json({ok:true,status:r.status});
 }
 const confirmed=url.searchParams.get('end_relations')==='1',pendingOnly=url.searchParams.get('pending_only')==='1';
 const deletion=sql(db,"DELETE FROM friendships WHERE lo=? AND hi=? AND (?=0 OR status='pending') AND (?=1 OR NOT EXISTS(SELECT 1 FROM relationships WHERE active=1 AND min(owner,dog)=? AND max(owner,dog)=?)) RETURNING status",lo,hi,Number(pendingOnly),Number(confirmed),lo,hi);
 let r;
 if(confirmed&&!pendingOnly){
  // The confirmed delete and all affected directional receipts are one transaction.
  const results=await db.batch([sql(db,`INSERT INTO puppy_relationship_end_events(relation_id,version,actor,ending,created)
   SELECT r.id,r.version+1,?,'friendship',? FROM relationships r
   WHERE r.active=1 AND min(r.owner,r.dog)=? AND max(r.owner,r.dog)=? AND ${pairVisible('r')}
   AND EXISTS(SELECT 1 FROM friendships f WHERE f.lo=? AND f.hi=? AND f.status='accepted')`,me,t,lo,hi,lo,hi),deletion]);
  r=results[1].results[0];
 }else r=await deletion.first();
 if(!r&&await one(db,'SELECT 1 FROM friendships WHERE lo=? AND hi=?',lo,hi))err(pendingOnly?'好友申请已更新，请刷新':'删除好友将同时结束双方的 Puppy 关系，请确认',409);
 return json({ok:true});
}
async function relationshipApi(db,me,path,method,req){
 if(path==='/api/relationships'&&method==='GET'){
  const relations=await all(db,relationViewSQL+' WHERE (r.owner=? OR r.dog=?) AND '+pairVisible('r')+' ORDER BY active DESC, updated DESC',me,me);
  const proposals=await all(db,proposalViewSQL+' WHERE (p.owner=? OR p.dog=?) AND '+pairVisible('p')+' ORDER BY (p.status=\'pending\') DESC,p.updated DESC LIMIT 100',me,me);
  return json({relations,proposals});
 }
 if(path==='/api/relationships/proposals'&&method==='POST'){
  const o=await body(req),other=uid(o.other),role=o.role;if(other===me||!['owner','dog'].includes(role))err('请选择好友和身份');
  if(!await mutualFriends(db,me,other))err('添加好友后可以建立关系',403);
  await limited(db,'relationship:'+me,30,3600000);
  const owner=role==='owner'?me:other,dog=role==='dog'?me:other,relation=await one(db,'SELECT * FROM relationships WHERE owner=? AND dog=?',owner,dog);
  let kind=relation?(relation.active?'revise':'restore'):'create';
  if(kind==='revise'&&o.kind!=='revise')err('关系已建立，可从关系详情修改协议',409);
  if(kind==='restore'&&o.kind!=='restore')err('此关系曾结束，请从历史关系发起恢复',409);
  const pending=await one(db,'SELECT id FROM relationship_proposals WHERE owner=? AND dog=? AND status=\'pending\'',owner,dog);if(pending)err('已有待确认的邀请，请先处理',409);
  const terms=parseAgreement(o.terms||{});const time=now();
  const row=await one(db,'INSERT INTO relationship_proposals(owner,dog,proposer,base_version,kind,owner_no_owner,owner_no_dog,dog_no_owner,dog_no_dog,actor,created,updated,tree_notice_proposer) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id',owner,dog,me,relation?.version||0,kind,...terms,me,time,time,Number(kind==='create' && o.tree_notice===true));
  return json(await getProposal(db,me,row.id),201)
 }
 let match=path.match(/^\/api\/relationships\/proposals\/(\d+)$/);
 if(match){
  const id=uid(match[1]),p=await getProposal(db,me,id);if(!p)err('邀请不存在或暂不可见',404);
  if(method==='GET'){const history=await all(db,'SELECT * FROM relationship_history WHERE proposal_id=? ORDER BY revision DESC',id);return json({...p,history})}
  if(method==='POST'){
   const o=await body(req),action=o.action,revision=Number(o.version);
   if(!Number.isSafeInteger(revision)||revision!==p.version||p.status!=='pending')err('邀请已更新，请重新查看',409);
   if(!['accept','counter','reject','withdraw'].includes(action))err('请选择有效操作');
   const receiver=me!==p.proposer;if(action==='withdraw'?receiver:!receiver)err('当前邀请等待另一方操作',403);
   if(['accept','counter'].includes(action)&&!await mutualFriends(db,p.owner,p.dog))err('请先恢复好友关系',403);
   let row;const t=now();
   if(action==='counter'){const terms=parseAgreement(o.terms||{});row=await one(db,'UPDATE relationship_proposals SET proposer=?,actor=?,version=version+1,owner_no_owner=?,owner_no_dog=?,dog_no_owner=?,dog_no_dog=?,updated=?,tree_notice_proposer=?,tree_notice_receiver=0 WHERE id=? AND version=? AND status=\'pending\' AND proposer<>? RETURNING id',me,me,...terms,t,Number(p.kind==='create' && o.tree_notice===true),id,revision,me)}
   else {const status={accept:'accepted',reject:'rejected',withdraw:'withdrawn'}[action];row=await one(db,'UPDATE relationship_proposals SET status=?,actor=?,updated=?,tree_notice_receiver=? WHERE id=? AND version=? AND status=\'pending\' AND proposer'+(action==='withdraw'?'=':'<>')+'? RETURNING id',status,me,t,Number(action==='accept' && p.kind==='create' && o.tree_notice===true),id,revision,me)}
   if(!row)err('邀请已更新，请重新查看',409);return json(await getProposal(db,me,id));
  }
 }
 match=path.match(/^\/api\/relationships\/(\d+)(?:\/(end))?$/);
 if(match){const id=uid(match[1]),r=await one(db,relationViewSQL+' WHERE r.id=? AND (r.owner=? OR r.dog=?) AND '+pairVisible('r'),id,me,me);if(!r)err('关系不存在或暂不可见',404);
  if(method==='GET'&&!match[2]){
   const end_history=await all(db,`SELECT e.version,e.actor,e.ending,e.created FROM puppy_relationship_end_events e JOIN relationships r ON r.id=e.relation_id WHERE r.id=? AND (r.owner=? OR r.dog=?) AND ${pairVisible('r')} ORDER BY e.version DESC`,id,me,me);
   return json({...r,end_history});
  }
  if(method==='POST'&&match[2]==='end'){
   const t=now();
   // The INSERT trigger ends the relation and creates exactly one durable chat receipt.
   await run(db,`INSERT INTO puppy_relationship_end_events(relation_id,version,actor,ending,created)
    SELECT r.id,r.version+1,?,'direct',? FROM relationships r WHERE r.id=? AND r.active=1 AND (r.owner=? OR r.dog=?) AND ${pairVisible('r')}`,me,t,id,me,me);
   return json({ok:true})
  }
 }
 err('页面不存在',404)
}
export default {scheduled:taskScheduled,async fetch(req,env){try{
const url=new URL(req.url),path=url.pathname,method=req.method,db=env.DB;
if(method==='GET'&&path==='/')return html(HOME);
if(method==='GET'&&path==='/releases')return html(RELEASE_HISTORY);
if(method==='GET'&&path==='/releases.css')return html(RELEASE_CSS,'text/css');
if(method==='GET'&&path.startsWith('/downloads/')){const match=path.match(/^\/downloads\/Puppy-Live-Social-([1-9][0-9]*)\.apk$/);const archive=match&&Object.prototype.hasOwnProperty.call(ARCHIVED_APKS,match[1])?ARCHIVED_APKS[match[1]]:null;if(!archive)return json({error:'历史版本暂无下载'},404);const bytes=Uint8Array.from(atob(archive.base64),c=>c.charCodeAt(0));return new Response(bytes,{headers:{'Content-Type':'application/vnd.android.package-archive','Content-Disposition':'attachment; filename="'+archive.filename+'"','Content-Length':String(bytes.length),'Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'}})}
if(method==='GET'&&path==='/home.css')return html(HOME_CSS,'text/css');
if(method==='GET'&&path.startsWith('/showcase/')){const name=path.slice('/showcase/'.length);if(!Object.prototype.hasOwnProperty.call(SHOWCASE,name))return json({error:'图片不存在'},404);const bytes=Uint8Array.from(atob(SHOWCASE[name]),c=>c.charCodeAt(0));return new Response(bytes,{headers:{'Content-Type':'image/jpeg','Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'}})}
if(method==='GET'&&path==='/app')return html(APP);
if(method==='GET'&&['/admin','/admin.js','/admin.css'].includes(path)){const response=path==='/admin'?html(ADMIN_HTML):path==='/admin.js'?html(ADMIN_JS,'application/javascript'):html(ADMIN_CSS,'text/css');response.headers.set('Cache-Control','no-store');return response}
if(method==='GET'&&path==='/style.css')return html(CSS,'text/css');
if(method==='GET'&&path==='/cache.js')return html(CACHE,'application/javascript');
if(method==='GET'&&path==='/app.js')return html(CLIENT,'application/javascript');
if(method==='GET'&&path==='/tool-modules.js')return html(TOOLS,'application/javascript');
if(method==='GET'&&path==='/tools.css')return html(TOOLS_CSS,'text/css');
if(method==='GET'&&path==='/api/health')return json({ok:true,version:RELEASE.versionCode,channel:'social'});
if(method==='GET'&&path==='/api/version')return json({...RELEASE,available:RELEASE.available,url:'/download?v=21'});
if(method==='GET'&&path==='/download'){if(!RELEASE.available)return json({error:'此部署尚未构建 Android 安装包'},404);const bytes=Uint8Array.from(atob(APK),c=>c.charCodeAt(0));return new Response(bytes,{headers:{'Content-Type':'application/vnd.android.package-archive','Content-Disposition':'attachment; filename="Puppy-Live-Social-21.apk"','Content-Length':String(bytes.length),'Cache-Control':'no-cache'}})}
if(path.startsWith('/api/admin/'))return await adminApi(db,env,path,method,req);
if(path==='/api/internal/task-settle')return await taskSchedulerApi(req,env);
if(method==='POST'&&(path==='/api/register'||path==='/api/login')){
 const o=await body(req);const ip=await hash(req.headers.get('CF-Connecting-IP')||'local');await limited(db,'auth:'+ip,30,10*60e3);
 const pass=str(o.password,128,8);
 if(path.endsWith('register')){if(o.adult!==true)err('请确认已年满18岁');const name=str(o.nickname,30,1),salt=rand();const password=await pw(pass,salt);for(let attempt=0;attempt<32;attempt++){let n;do{n=crypto.getRandomValues(new Uint32Array(1))[0]}while(n>=4230000000);const id=10000000+n%90000000;if(fixtureUserIds.has(id))continue;const result=await one(db,'INSERT INTO users(uid,nickname,salt,password,created) VALUES(?,?,?,?,?) ON CONFLICT(uid) DO NOTHING RETURNING uid',id,name,salt,password,now());if(result)return json(await session(db,result.uid),201)}err('暂时无法注册，请重试',503)}
 const id=uid(o.uid);await limited(db,'login:'+id,10,10*60e3);const u=await one(db,'SELECT uid,salt,password FROM users WHERE uid=?',id);if(!u||await pw(pass,u.salt)!==u.password)err('UID 或密码错误',401);await adminRequireActiveAccount(db,id);return json(await session(db,id))
}
const token=req.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];if(!token)err('请先登录',401);
const digest=await hash(token);const s=await one(db,'SELECT s.uid,u.suspended FROM sessions s JOIN users u ON u.uid=s.uid WHERE s.token=? AND s.expires>?',digest,now());if(!s)err('登录已过期',401);const me=s.uid;if(s.suspended)err('账号暂时停用，请联系管理员',403);
if(path==='/api/announcements'||path==='/api/feedback')return await adminPublicApi(db,me,path,method,req);
if(path==='/api/system-messages')return await systemMessagesApi(db,me,path,method,req);
if(path==='/api/notifications'&&method==='GET')return await notificationApi(db,me,path,method,req);
const fixtureResult=await communityFixtureRoute(db,me,path,method);if(fixtureResult)return fixtureResult;
if(path.startsWith('/api/relationships'))return await relationshipApi(db,me,path,method,req);
if(path==='/api/groups'||path.startsWith('/api/groups/')||path.startsWith('/api/group-media/'))return await groupApi(db,me,path,method,req,env);
if(path==='/api/chat-search')return await chatSearchApi(db,me,path,method,req);
if(path.startsWith('/api/chat-list/'))return await chatListApi(db,me,path,method,req);
if(path.startsWith('/api/tree/'))return await treeApi(db,me,path,method,req);
const toolsMatch=path.match(/^\/api\/tools\/(task|store|contract|status|location|device|members|archive)(?:\/|$)/);
if(toolsMatch){
 const handler=({task:typeof taskApi==='function'?taskApi:null,store:typeof storeApi==='function'?storeApi:null,contract:typeof contractApi==='function'?contractApi:null,status:typeof statusApi==='function'?statusApi:null,location:typeof locationApi==='function'?locationApi:null,device:typeof deviceApi==='function'?deviceApi:null,members:membersApi,archive:typeof archiveApi==='function'?archiveApi:null})[toolsMatch[1]];
 if(!handler)err('功能暂不可用',503);return await handler(db,me,path,method,req,env);
}

if(path==='/api/profile-tags'||path.startsWith('/api/profile-tags/'))return await communityTagsApi(db,me,path,method,req);
if(path==='/api/me'&&method==='GET'){const p=await profile(db,me,me);const settings=await one(db,'SELECT dm_open,alerts FROM users WHERE uid=?',me);return json({...p,...settings})}
if(path==='/api/logout'&&method==='POST'){if(typeof locationLogout==='function')await locationLogout(db,me,req);await run(db,'DELETE FROM sessions WHERE token=?',digest);return json({ok:true})}
if(path==='/api/password'&&method==='POST'){const o=await body(req),u=await one(db,'SELECT salt,password FROM users WHERE uid=?',me);await limited(db,'pw:'+me,5,600000);if(await pw(str(o.old,128,8),u.salt)!==u.password)err('当前密码错误');const salt=rand();await db.batch([sql(db,'UPDATE users SET salt=?,password=? WHERE uid=?',salt,await pw(str(o.password,128,8),salt),me),sql(db,'DELETE FROM sessions WHERE uid=? AND token<>?',me,digest)]);return json({ok:true})}
if(path==='/api/me'&&method==='PATCH'){const o=await body(req),current=await one(db,'SELECT * FROM users WHERE uid=?',me);const avatar=o.avatar===undefined?current.avatar:await mediaOwned(db,me,o.avatar,'avatar'),cover=o.cover===undefined?current.cover:await mediaOwned(db,me,o.cover,'cover');const update=sql(db,'UPDATE users SET nickname=?,bio=?,avatar=?,cover=?,dm_open=?,alerts=? WHERE uid=?',o.nickname===undefined?current.nickname:str(o.nickname,30,1),o.bio===undefined?current.bio:str(o.bio,200),avatar,cover,o.dm_open===undefined?current.dm_open:Number(o.dm_open===true),o.alerts===undefined?current.alerts:Number(o.alerts===true),me);if(o.tags!==undefined)await db.batch([update,communityTagsStatement(db,me,o.tags)]);else await update.run();return json({ok:true})}
if(path==='/api/users'&&method==='GET'){const q=str(url.searchParams.get('q')||'',60);if(url.searchParams.get('exact')==='uid'){if(!/^[1-9]\d{7}$/.test(q))err('请输入 8 位 UID');await limited(db,'uid-search:'+me,60,600000);return json([...(await all(db,`SELECT ${profileCols},${viewerSocialCols} FROM users u WHERE u.uid=?2 AND u.uid<>?1 AND ${visible()} LIMIT 1`,me,uid(q),me,me)),...(await communityFixturePeople(db,me,q,true))].slice(0,1))}if(!q)return json([]);return json([...(await all(db,`SELECT ${profileCols} FROM users u WHERE (CAST(u.uid AS TEXT)=? OR u.nickname LIKE ?) AND ${visible()} LIMIT 30`,q,'%'+q+'%',me,me)),...(await communityFixturePeople(db,me,q,false))].slice(0,30))}
let m=path.match(/^\/api\/users\/(\d+)(?:\/(follow|block|mute|following|followers|friends|friend))?$/);
if(m){const other=uid(m[1]),act=m[2];if(method==='GET'&&!act)return json(await profile(db,me,other));
if(act==='friend'&&['PUT','DELETE'].includes(method))return await friendAction(db,me,other,method,req,url);
if(method==='GET'&&['following','followers','friends'].includes(act)){await profile(db,me,other);if(act==='friends')return json(await all(db,`SELECT ${profileCols},${viewerSocialCols} FROM users u JOIN friendships f ON u.uid=CASE WHEN f.lo=?2 THEN f.hi ELSE f.lo END AND (f.lo=?2 OR f.hi=?2) AND f.status='accepted' WHERE ${visible()} ORDER BY f.updated DESC LIMIT 100`,me,other,me,me));const cond=act==='followers'?'f.dst=?2 AND f.src=u.uid':'f.src=?2 AND f.dst=u.uid';return json(await all(db,`SELECT ${profileCols},${viewerSocialCols} FROM users u JOIN follows f ON ${cond} WHERE ${visible()} ORDER BY f.created DESC LIMIT 100`,me,other,me,me))}
if(['PUT','DELETE'].includes(method)&&['follow','block','mute'].includes(act)){if(me===other)err('请选择其他用户');if(act==='follow'&&method==='PUT')await exists(db,me,other);let table={follow:'follows',block:'blocks',mute:'mute'}[act];if(method==='DELETE')await run(db,`DELETE FROM ${table} WHERE src=? AND dst=?`,me,other);else if(act==='follow')await run(db,'INSERT OR IGNORE INTO follows VALUES(?,?,?)',me,other,now());else if(act==='block')await db.batch([sql(db,'INSERT OR IGNORE INTO blocks VALUES(?,?)',me,other),sql(db,'DELETE FROM follows WHERE (src=? AND dst=?) OR (src=? AND dst=?)',me,other,other,me)]);else await run(db,'INSERT OR IGNORE INTO mute VALUES(?,?)',me,other);return json({ok:true})}}
if(path==='/api/friends/requests'&&method==='GET')return json(await all(db,`SELECT ${profileCols},CASE WHEN f.requester=?1 THEN 'outgoing' ELSE 'incoming' END direction,f.updated FROM friendships f JOIN users u ON u.uid=CASE WHEN f.lo=?1 THEN f.hi ELSE f.lo END WHERE (f.lo=?1 OR f.hi=?1) AND f.status='pending' AND ${visible()} ORDER BY f.updated DESC LIMIT 100`,me,me,me));
if(path==='/api/blocks'&&method==='GET')return json(await all(db,'SELECT u.uid,u.nickname,u.avatar FROM users u JOIN blocks b ON b.dst=u.uid WHERE b.src=?',me));
if(path==='/api/posts'&&method==='GET'){let cond=['p.hidden=0',visible()],args=[me,me],q=str(url.searchParams.get('q')||'',100),cat=url.searchParams.get('category'),scope=url.searchParams.get('scope');if(q){cond.push('(p.title LIKE ? OR p.body LIKE ?)');args.push('%'+q+'%','%'+q+'%')}if(categories.includes(cat)){cond.push('p.category=?');args.push(cat)}if(scope==='following'){cond.push('EXISTS(SELECT 1 FROM follows WHERE src=? AND dst=p.uid)');args.push(me)}if(scope==='saved'){cond.push('EXISTS(SELECT 1 FROM bookmarks WHERE uid=? AND post=p.id)');args.push(me)}if(scope==='featured')cond.push('p.featured=1');if(scope==='history'){cond.push('EXISTS(SELECT 1 FROM puppy_post_history h WHERE h.post=p.id AND h.uid=?)');args.push(me)}const kind=url.searchParams.get('kind');if(communityKinds.includes(kind)){cond.push('p.kind=?');args.push(kind)}if(url.searchParams.has('uid')){cond.push('p.uid=?');args.push(uid(url.searchParams.get('uid')))}const order=scope==='history'?'(SELECT viewed FROM puppy_post_history h WHERE h.uid='+Number(me)+' AND h.post=p.id) DESC,p.id DESC':(scope==='hot'?'p.pinned DESC,replies DESC,likes DESC,p.updated DESC':'p.pinned DESC,p.updated DESC');const rows=await communityPostData(db,me,await all(db,postsSQL+' WHERE '+cond.join(' AND ')+' ORDER BY '+order+' LIMIT 100',me,me,...args));return json(scope==='history'||kind&&kind!=='discussion'?rows:await communityFixtureFeed(db,me,url,rows))}
if(path==='/api/posts/history'&&method==='DELETE'){await run(db,'DELETE FROM puppy_post_history WHERE uid=?',me);return json({ok:true})}
if(path==='/api/posts'&&method==='POST'){await limited(db,'post:'+me,20,3600000);const o=await body(req),cat=str(o.category,30,1);if(!categories.includes(cat))err('请选择分类');const {kind,options}=communityPostInput(o),img=await mediaOwned(db,me,o.img,'post'),t=now();const p=await one(db,'INSERT INTO posts(uid,title,body,category,img,created,updated,kind,poll_options) VALUES(?,?,?,?,?,?,?,?,?) RETURNING id',me,str(o.title,100,1),str(o.body,5000,img||kind==='poll'?0:1),cat,img,t,t,kind,JSON.stringify(options));if(img)await run(db,'UPDATE media SET entity=? WHERE id=?',p.id,img);return json(p,201)}
m=path.match(/^\/api\/posts\/(\d+)(?:\/(comments|like|save|view|vote))?$/);
if(m){const id=uid(m[1]),act=m[2],p=await one(db,postsSQL+' WHERE p.id=? AND p.hidden=0 AND '+visible(),me,me,id,me,me);if(!p)err('帖子已不存在',404);if(!act&&method==='GET')return json((await communityPostData(db,me,[p]))[0]);if(act==='view'&&method==='POST')return await communityRecordView(db,me,id);if(act==='vote'&&method==='PUT'){await limited(db,'poll:'+me,120,3600000);return await communityVote(db,me,p,req)}if(!act&&method==='DELETE'){if(p.uid!==me)err('没有权限',403);await run(db,'DELETE FROM posts WHERE id=?',id);return json({ok:true})}
if(act==='comments'&&method==='GET')return json(await all(db,`SELECT c.*,u.nickname,u.avatar FROM comments c JOIN users u ON u.uid=c.uid WHERE c.post=? AND ${visible()} ORDER BY c.id LIMIT 200`,id,me,me));
if(act==='comments'&&method==='POST'){await limited(db,'comment:'+me,80,3600000);const o=await body(req),t=now();await db.batch([sql(db,'INSERT INTO comments(post,uid,body,created) VALUES(?,?,?,?)',id,me,str(o.body,2000,1),t),sql(db,'UPDATE posts SET updated=? WHERE id=?',t,id)]);return json({ok:true},201)}
if(['like','save'].includes(act)&&['PUT','DELETE'].includes(method)){let table=act==='like'?'likes':'bookmarks';await run(db,method==='PUT'?`INSERT OR IGNORE INTO ${table} VALUES(?,?)`:`DELETE FROM ${table} WHERE uid=? AND post=?`,me,id);return json({ok:true})}}
if(path==='/api/chats'&&method==='GET')return json(await all(db,`SELECT ${profileCols},CASE WHEN m.id>COALESCE(cp.cleared_after,0) THEN m.body ELSE '' END body,CASE WHEN m.id>COALESCE(cp.cleared_after,0) THEN m.img ELSE NULL END img,CASE WHEN m.id>COALESCE(cp.cleared_after,0) THEN m.created ELSE COALESCE(cp.cleared_at,m.created) END created,CASE WHEN m.id>COALESCE(cp.cleared_after,0) THEN m.id ELSE 0 END last_id,COALESCE(cp.cleared_after,0) cleared_after,COALESCE(cp.cleared_at,0) cleared_at,COALESCE(cp.pinned_at,0) pinned_at,COALESCE(cp.marked_unread,0) marked_unread,(SELECT count(*) FROM messages z WHERE z.src=u.uid AND z.dst=?1 AND z.read_at IS NULL AND z.id>COALESCE(cp.cleared_after,0)) unread,EXISTS(SELECT 1 FROM friendships f WHERE f.lo=min(?1,u.uid) AND f.hi=max(?1,u.uid) AND f.status='accepted') friend,EXISTS(SELECT 1 FROM mute WHERE src=?1 AND dst=u.uid) muted FROM users u JOIN messages m ON m.id=(SELECT max(id) FROM messages WHERE (src=?1 AND dst=u.uid) OR (dst=?1 AND src=u.uid)) LEFT JOIN puppy_chat_list_preferences cp ON cp.uid=?1 AND cp.kind='dm' AND cp.target=u.uid WHERE NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=?1 AND b.dst=u.uid) OR (b.dst=?1 AND b.src=u.uid)) ORDER BY COALESCE(cp.pinned_at,0) DESC,created DESC,m.id DESC LIMIT 100`,me));
m=path.match(/^\/api\/chats\/(\d+)$/);
if(m){const other=uid(m[1]);await exists(db,me,other);if(method==='GET'){await chatListReadDm(db,me,other);return json({messages:(await all(db,'SELECT m.id,m.src,m.dst,m.body,m.img,m.created,m.read_at,pe.relation_id end_relation_id,pe.version end_version,pe.ending end_cause,rm.proposal_id,rm.revision proposal_revision,rm.event relationship_event,p.status proposal_status,p.version proposal_latest,p.proposer proposal_proposer,p.owner relation_owner,p.dog relation_dog,p.kind proposal_kind,cm.contract_id,cm.relation_id contract_relation_id,cm.revision contract_revision,cm.event contract_event,CASE WHEN cr.active=1 AND c.state NOT IN(\'draft\',\'revoked\') THEN c.state ELSE \'unavailable\' END contract_status,c.revision contract_latest,cr.owner contract_owner,cr.dog contract_dog FROM messages m LEFT JOIN puppy_relationship_end_events pe ON pe.message_id=m.id LEFT JOIN relationship_message rm ON rm.message_id=m.id LEFT JOIN relationship_proposals p ON p.id=rm.proposal_id LEFT JOIN puppy_contract_message cm ON cm.message_id=m.id LEFT JOIN puppy_contracts c ON c.id=cm.contract_id AND c.relation_id=cm.relation_id LEFT JOIN relationships cr ON cr.id=cm.relation_id WHERE ((m.src=?1 AND m.dst=?2) OR (m.dst=?1 AND m.src=?2)) AND m.id>COALESCE((SELECT cleared_after FROM puppy_chat_list_preferences WHERE uid=?1 AND kind=\'dm\' AND target=?2),0) ORDER BY m.id DESC LIMIT 150',me,other)).reverse(),cleared_after:Number((await chatListReadState(db,me,'dm',other))?.cleared_after||0),peer:await profile(db,me,other),greeted:!!await one(db,'SELECT 1 FROM greetings WHERE src=? AND dst=?',me,other)})}
if(method==='POST'){await limited(db,'msg:'+me,120,600000);const o=await body(req),nonce=str(o.nonce,64,8);const old=await one(db,'SELECT id,dst FROM messages WHERE src=? AND nonce=?',me,nonce);if(old){if(old.dst!==other)err('消息编号冲突');return json({id:old.id})}const img=await mediaOwned(db,me,o.img,'dm'),message=str(o.body||'',3000,img?0:1);const otherSetting=await one(db,'SELECT dm_open FROM users WHERE uid=?',other);const mutual=await mutualFriends(db,me,other);if(!mutual&&(!otherSetting.dm_open||img))err('成为好友后可以继续发送消息');const t=now();const guarded=`INSERT INTO messages(src,dst,body,img,nonce,created) SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM blocks WHERE (src=? AND dst=?) OR (src=? AND dst=?)) AND (EXISTS(SELECT 1 FROM friendships f WHERE f.lo=? AND f.hi=? AND f.status='accepted') OR (? IS NULL AND EXISTS(SELECT 1 FROM users WHERE uid=? AND dm_open=1) AND NOT EXISTS(SELECT 1 FROM greetings WHERE src=? AND dst=?))) RETURNING id`;const res=await db.batch([sql(db,guarded,me,other,message,img,nonce,t,me,other,other,me,Math.min(me,other),Math.max(me,other),img,other,me,other),sql(db,'INSERT OR IGNORE INTO greetings SELECT ?,? WHERE EXISTS(SELECT 1 FROM messages WHERE src=? AND nonce=?)',me,other,me,nonce)]);const id=res[0].results[0]?.id;if(!id)err('已发送过招呼，成为好友后可继续聊天',409);if(img)await run(db,'UPDATE media SET entity=? WHERE id=?',id,img);return json({id},201)}}
if(path==='/api/upload'&&method==='POST'){await limited(db,'upload:'+me,30,3600000);if(!req.headers.get('content-type')?.startsWith('multipart/form-data'))err('请选择图片');const f=await req.formData(),file=f.get('file'),purpose=f.get('purpose');if(!['avatar','cover','post','dm','group'].includes(purpose)||!file||typeof file.arrayBuffer!=='function'||file.size>3*1024*1024||file.size<8)err('请选择小于 3MB 的图片');const bytes=new Uint8Array(await file.arrayBuffer());const mime=bytes[0]===255&&bytes[1]===216&&bytes[2]===255?'image/jpeg':bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71?'image/png':String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP'?'image/webp':null;if(!mime)err('仅支持 JPG、PNG、WebP');const id=rand();await env.BUCKET.put('media/'+id,bytes);await run(db,'INSERT INTO media(id,uid,mime,purpose,created) VALUES(?,?,?,?,?)',id,me,mime,purpose,now());return json({id},201)}
m=path.match(/^\/api\/media\/([a-f0-9]{64})$/);
if(m&&method==='GET'){const f=await one(db,'SELECT * FROM media WHERE id=?',m[1]);if(!f)err('图片不存在',404);if(f.purpose==='group'&&f.entity!==null){const groupImage=await one(db,`SELECT m.id FROM puppy_group_messages m JOIN puppy_group_members g ON g.owner=m.owner AND g.uid=? WHERE m.id=? AND m.img=? AND g.active=1 AND ${groupEligible('g')} AND ${groupMessageVisible()}`,me,f.entity,f.id);if(!groupImage)err('图片不可见',404)}if(f.purpose==='dm'&&f.entity!==null){const msg=await one(db,`SELECT m.id FROM messages m WHERE m.id=?1 AND m.img=?2 AND (m.src=?3 OR m.dst=?3) AND ${dmHistoryVisible('m','?3','CASE WHEN m.src=?3 THEN m.dst ELSE m.src END')} AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=m.src AND b.dst=m.dst) OR (b.dst=m.src AND b.src=m.dst))`,f.entity,f.id,me);if(!msg)err('图片不可见',404)}if(f.uid!==me){await profile(db,me,f.uid);let ok=false;if(f.purpose==='avatar'||f.purpose==='cover')ok=!!await one(db,'SELECT 1 FROM users WHERE uid=? AND (avatar=? OR cover=?)',f.uid,f.id,f.id);if(f.purpose==='post')ok=!!await one(db,'SELECT 1 FROM posts WHERE id=? AND img=? AND hidden=0',f.entity,f.id);if(f.purpose==='dm')ok=!!await one(db,'SELECT 1 FROM messages WHERE id=? AND img=? AND (src=? OR dst=?)',f.entity,f.id,me,me);if(!ok)err('图片不可见',404)}const obj=await env.BUCKET.get('media/'+f.id);if(!obj)err('图片不存在',404);return new Response(obj.body,{headers:{'Content-Type':f.mime,'Cache-Control':['dm','group'].includes(f.purpose)?'no-store':'private, max-age=60','X-Content-Type-Options':'nosniff'}})}
if(path==='/api/reports'&&method==='POST'){const o=await body(req),type=str(o.type,10);if(!['user','post'].includes(type))err('请选择举报对象');await limited(db,'report:'+me,10,3600000);await run(db,'INSERT INTO reports(uid,target_type,target,reason,created) VALUES(?,?,?,?,?)',me,type,uid(o.target),str(o.reason,500,1),now());return json({ok:true})}
err('页面不存在',404)
}catch(e){const msg=String(e.message||'');if(msg.includes('FRIEND_BLOCKED'))return json({error:'用户暂不可见'},403);if(msg.includes('REL_FRIEND'))return json({error:'请先确认双方仍是好友'},403);if(msg.includes('REL_CONFLICT'))return json({error:'这份约定与当前已有关系冲突，请调整约定后重试'},409);if(msg.includes('REL_CHANGED')||msg.includes('proposal_pending_direction')||msg.includes('relationship_proposals.owner, relationship_proposals.dog'))return json({error:'关系或邀请已更新，请重新查看'},409);if(!e.status)console.error(e.message);return json({error:e.status?e.message:'暂时无法连接，请稍后重试'},e.status||500)}}};
