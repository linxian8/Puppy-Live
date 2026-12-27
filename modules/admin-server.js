// The admin credential is provisioned out-of-band through the hosting secret
// PUPPY_ADMIN_KEY_HASH (SHA-256 of a 32-byte random lowercase hex key).
// No default key, user-account escalation, or client-visible config.
const adminHex64=/^[a-f0-9]{64}$/;
const adminTtl=8*60*60*1000;
const adminStates=['pending','resolved','dismissed'];
function adminKeyHash(env){
 const expected=env?.PUPPY_ADMIN_KEY_HASH;
 if(typeof expected!=='string'||!adminHex64.test(expected))err('管理后台尚未配置',503);
 return expected;
}
function adminEqualHash(a,b){
 if(typeof a!=='string'||typeof b!=='string'||a.length!==64||b.length!==64)return false;
 let different=0;for(let i=0;i<64;i++)different|=a.charCodeAt(i)^b.charCodeAt(i);
 return different===0;
}
async function adminSession(db,env,req){
 const expected=adminKeyHash(env);
 const token=req.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
 if(!token)err('请登录管理后台',401);
 const digest=await hash(token),keyTag=await hash('puppy-admin-session:'+expected);
 const session=await one(db,'SELECT token_hash FROM puppy_admin_sessions WHERE token_hash=? AND key_tag=? AND expires>?',digest,keyTag,now());
 if(!session)err('管理后台登录已过期',401);
 return digest;
}
async function adminRequireActiveAccount(db,me){
 const user=await one(db,'SELECT suspended FROM users WHERE uid=?',me);
 if(!user)err('账号不存在',401);
 if(user.suspended)err('账号暂时停用，请联系管理员',403);
}
function adminBool(o,k,defaultValue){
 if(o[k]===undefined)return defaultValue;
 if(typeof o[k]!=='boolean')err('请选择有效的状态');
 return Number(o[k]);
}
function adminText(o,k,max,min,defaultValue){
 if(o[k]===undefined&&defaultValue!==undefined)return defaultValue;
 return str(o[k],max,min);
}
function adminObject(o){if(!o||typeof o!=='object'||Array.isArray(o))err('请求格式错误');return o}
function adminInt(value,min,max,defaultValue){
 if(value===null||value===undefined||value==='')return defaultValue;
 const n=Number(value);
 if(typeof value==='boolean'||!Number.isSafeInteger(n)||n<min||n>max||String(n)!==String(value))err('请输入有效数字');
 return n;
}
function adminVersion(value,defaultValue=null){
 return value===undefined?defaultValue:adminInt(value,1,2147483647,null);
}
function adminStatusFilter(status,allowed){
 if(status&&!allowed.includes(status))err('请选择有效的筛选条件');
}
function adminListSpec(kind){
 switch(kind){
 case 'users':return {select:'u.uid,u.nickname,u.bio,u.created,u.suspended,u.suspension_reason,u.suspended_at',from:'users u',search:'(cast(u.uid as text)=? OR instr(lower(u.nickname),lower(?))>0)',count:2,states:['active','suspended'],statusColumn:'u.suspended',statusValues:{active:0,suspended:1},order:'u.created DESC,u.uid DESC'};
 case 'posts':return {select:'p.id,p.uid,u.nickname,p.title,p.body,p.category,p.created,p.updated,p.hidden,p.moderation_reason,p.moderated_at,p.pinned,p.featured',from:'posts p JOIN users u ON u.uid=p.uid',search:'(cast(p.id as text)=? OR cast(p.uid as text)=? OR instr(lower(u.nickname),lower(?))>0 OR instr(lower(p.title),lower(?))>0 OR instr(lower(p.body),lower(?))>0)',count:5,states:['active','visible','hidden'],statusColumn:'p.hidden',statusValues:{active:0,visible:0,hidden:1},order:'p.created DESC,p.id DESC'};
 case 'reports':return {select:'r.id,r.uid,u.nickname,r.target_type,r.target,r.reason,r.created,r.status,r.note,r.processed_at',from:'reports r LEFT JOIN users u ON u.uid=r.uid',search:'(cast(r.id as text)=? OR cast(r.uid as text)=? OR cast(r.target as text)=? OR instr(lower(coalesce(u.nickname,\'\')),lower(?))>0 OR instr(lower(r.reason),lower(?))>0)',count:5,states:adminStates,statusColumn:'r.status',order:'r.created DESC,r.id DESC'};
 case 'feedback':return {select:'f.id,f.uid,u.nickname,f.body,f.created,f.status,f.note,f.processed_at',from:'puppy_feedback f LEFT JOIN users u ON u.uid=f.uid',search:'(cast(f.id as text)=? OR cast(f.uid as text)=? OR instr(lower(coalesce(u.nickname,\'\')),lower(?))>0 OR instr(lower(f.body),lower(?))>0)',count:4,states:adminStates,statusColumn:'f.status',order:'f.created DESC,f.id DESC'};
 case 'announcements':return {select:'a.id,a.title,a.body,a.active,a.type,a.popup,a.min_version,a.max_version,a.created,a.updated',from:'puppy_announcements a',search:'(cast(a.id as text)=? OR instr(lower(a.title),lower(?))>0 OR instr(lower(a.body),lower(?))>0)',count:3,states:['active','inactive'],statusColumn:'a.active',statusValues:{active:1,inactive:0},order:'a.updated DESC,a.id DESC'};
 default:err('页面不存在',404)
 }
}
async function adminList(db,kind,url){
 const config=adminListSpec(kind),limit=adminInt(url.searchParams.get('limit'),1,100,30),offset=adminInt(url.searchParams.get('offset'),0,1000000,0);
 const q=str(url.searchParams.get('q')||'',80),status=url.searchParams.get('status')||'',conditions=[],args=[];
 adminStatusFilter(status,config.states);
 if(q){conditions.push(config.search);for(let i=0;i<config.count;i++)args.push(q)}
 if(status){conditions.push(config.statusColumn+'=?');args.push(config.statusValues?config.statusValues[status]:status)}
 const where=conditions.length?' WHERE '+conditions.join(' AND '):'';
 const [total,items]=await Promise.all([
  one(db,'SELECT count(*) n FROM '+config.from+where,...args),
  all(db,'SELECT '+config.select+' FROM '+config.from+where+' ORDER BY '+config.order+' LIMIT ? OFFSET ?',...args,limit,offset)
 ]);
 return json({items,total:total.n,limit,offset});
}
async function adminStats(db){
 const row=await one(db,`SELECT
 (SELECT count(*) FROM users) users,
 (SELECT count(*) FROM users WHERE suspended=1) suspended_users,
 (SELECT count(*) FROM posts) posts,
 (SELECT count(*) FROM posts WHERE hidden=1) hidden_posts,
 (SELECT count(*) FROM reports WHERE status='pending') reports_pending,
 (SELECT count(*) FROM puppy_feedback WHERE status='pending') feedback_pending,
 (SELECT count(*) FROM puppy_announcements WHERE active=1) announcements_active`);
 return json(row);
}
async function adminModifyUser(db,id,o){
 if(typeof o.suspended!=='boolean')err('请选择有效的状态');
 const reason=o.suspended?adminText(o,'reason',500,1):'';
 const changed=await one(db,'UPDATE users SET suspended=?,suspension_reason=?,suspended_at=? WHERE uid=? RETURNING uid',Number(o.suspended),reason,o.suspended?now():null,id);
 if(!changed)err('账号不存在',404);
 return json({ok:true});
}
async function adminModifyPost(db,id,o){
 const r=await one(db,'SELECT hidden,moderation_reason,pinned,featured FROM posts WHERE id=?',id);if(!r)err('帖子不存在',404);
 if(o.hidden===undefined&&o.pinned===undefined&&o.featured===undefined)err('请选择有效的操作');
 const hidden=adminBool(o,'hidden',r.hidden),pinned=adminBool(o,'pinned',r.pinned),featured=adminBool(o,'featured',r.featured);
 const reason=hidden?(o.hidden===true?adminText(o,'reason',500,1):r.moderation_reason):'';
 // Conditional update avoids a stale management page undoing a newer edit.
 const changed=await one(db,'UPDATE posts SET hidden=?,moderation_reason=?,pinned=?,featured=?,moderated_at=? WHERE id=? AND hidden=? AND moderation_reason=? AND pinned=? AND featured=? RETURNING id',hidden,reason,pinned,featured,now(),id,r.hidden,r.moderation_reason,r.pinned,r.featured);
 if(!changed)err('帖子状态已更新，请刷新',409);
 return json({ok:true});
}
async function adminModifyInbox(db,kind,id,o){
 const table=kind==='reports'?'reports':'puppy_feedback';
 if(!adminStates.includes(o.status))err('请选择有效的状态');
 const note=adminText(o,'note',500,0,'');
 const changed=await one(db,`UPDATE ${table} SET status=?,note=?,processed_at=? WHERE id=? RETURNING id`,o.status,note,o.status==='pending'?null:now(),id);
 if(!changed)err('记录不存在',404);
 return json({ok:true});
}
function adminAnnouncementFields(o,r){
 const title=adminText(o,'title',100,1,r?.title),message=adminText(o,'body',2000,1,r?.body);
 const active=adminBool(o,'active',r?.active??0),popup=adminBool(o,'popup',r?.popup??1);
 const type=o.type===undefined?(r?.type??'general'):o.type;
 if(!['general','update'].includes(type))err('请选择有效的公告类型');
 const min=adminVersion(o.min_version,r?.min_version??null),max=adminVersion(o.max_version,r?.max_version??null);
 if(min!==null&&max!==null&&min>max)err('最低版本不能大于最高版本');
 return [title,message,active,type,popup,min,max];
}
async function adminModifyAnnouncement(db,id,o){
 if(id===null){
  const vals=adminAnnouncementFields(o),t=now();
  const row=await one(db,'INSERT INTO puppy_announcements(title,body,active,type,popup,min_version,max_version,created,updated) VALUES(?,?,?,?,?,?,?,?,?) RETURNING id',...vals,t,t);
  return json({ok:true,id:row.id},201);
 }
 const old=await one(db,'SELECT * FROM puppy_announcements WHERE id=?',id);if(!old)err('公告不存在',404);
 const vals=adminAnnouncementFields(o,old);
 const row=await one(db,'UPDATE puppy_announcements SET title=?,body=?,active=?,type=?,popup=?,min_version=?,max_version=?,updated=? WHERE id=? AND updated=? RETURNING id',...vals,Math.max(now(),old.updated+1),id,old.updated);
 if(!row)err('公告已更新，请刷新',409);
 return json({ok:true});
}
async function adminApi(db,env,path,method,req){
 if(path==='/api/admin/login'&&method==='POST'){
  const expected=adminKeyHash(env),o=adminObject(await body(req));
  const ip=await hash(req.headers.get('CF-Connecting-IP')||'local');await limited(db,'admin-auth:'+ip,10,10*60000);
  // Hash the submitted high-entropy key, never retain or log plaintext.
  if(typeof o.key!=='string'||!adminHex64.test(o.key)||!adminEqualHash(await hash(o.key),expected))err('管理密钥错误',401);
  const token=rand(),digest=await hash(token),keyTag=await hash('puppy-admin-session:'+expected),created=now(),expires=created+adminTtl;
  await db.batch([sql(db,'DELETE FROM puppy_admin_sessions WHERE expires<=? OR key_tag<>?',created,keyTag),sql(db,'INSERT INTO puppy_admin_sessions VALUES(?,?,?,?)',digest,keyTag,expires,created)]);
  return json({token,expires});
 }
 const digest=await adminSession(db,env,req);
 if(path==='/api/admin/logout'&&method==='POST'){await run(db,'DELETE FROM puppy_admin_sessions WHERE token_hash=?',digest);return json({ok:true})}
 if(path==='/api/admin/stats'&&method==='GET')return adminStats(db);
 const match=path.match(/^\/api\/admin\/(users|posts|reports|feedback|announcements)(?:\/(\d+))?$/);
 if(!match)err('页面不存在',404);
 const kind=match[1],id=match[2]===undefined?null:uid(match[2]);
 if(method==='GET'&&id===null)return adminList(db,kind,new URL(req.url));
 if(method==='POST'&&kind==='announcements'&&id===null)return adminModifyAnnouncement(db,null,adminObject(await body(req)));
 if(method==='PATCH'&&id!==null){
  const o=adminObject(await body(req));
  if(kind==='users')return adminModifyUser(db,id,o);
  if(kind==='posts')return adminModifyPost(db,id,o);
  if(kind==='reports'||kind==='feedback')return adminModifyInbox(db,kind,id,o);
  if(kind==='announcements')return adminModifyAnnouncement(db,id,o);
 }
 err('页面不存在',404);
}
// Regular-account endpoints. These must be invoked only after ordinary
// authentication and the account suspension check.
async function adminPublicApi(db,me,path,method,req){
 if(path==='/api/announcements'&&method==='GET'){
  const v=adminVersion(new URL(req.url).searchParams.get('version'));
  return json(await all(db,`SELECT id,title,body,type,popup,min_version,max_version,created,updated
   FROM puppy_announcements WHERE active=1 AND ((min_version IS NULL AND max_version IS NULL) OR
   (? IS NOT NULL AND (min_version IS NULL OR min_version<=?) AND (max_version IS NULL OR max_version>=?)))
   ORDER BY updated DESC,id DESC LIMIT 20`,v,v,v));
 }
 if(path==='/api/feedback'&&method==='POST'){
  const o=adminObject(await body(req)),message=adminText(o,'body',2000,1);
  await limited(db,'feedback:'+me,10,3600000);
  const row=await one(db,'INSERT INTO puppy_feedback(uid,body,created) VALUES(?,?,?) RETURNING id',me,message,now());
  return json({ok:true,id:row.id},201);
 }
 err('页面不存在',404);
}
