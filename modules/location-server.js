// Location is a explicit, revocable latest-position grant, separate from relationship terms.
const locTTL=120000,locRetainTTL=86400000;
const locGuard='r.active=1 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.src=r.owner AND b.dst=r.dog) OR (b.src=r.dog AND b.dst=r.owner))';
const locRelationSQL='SELECT r.id,r.owner,r.dog,u.nickname dog_name,u.avatar dog_avatar,o.nickname owner_name,o.avatar owner_avatar FROM relationships r JOIN users u ON u.uid=r.dog JOIN users o ON o.uid=r.owner';
const locNumeric=(n,min,max)=>{if(typeof n!=='number'||!Number.isFinite(n)||n<min||n>max)err('位置数据无效');return n};
const locLease=(s)=>{if(typeof s!=='string'||!(/^[a-f0-9]{64}$/).test(s))err('定位会话无效');return s};
async function locRelation(db,me,rid,role){
 const r=await one(db,locRelationSQL+' WHERE r.id=? AND '+locGuard,rid);
 if(!r||!(role==='dog'?r.dog===me:role==='owner'?r.owner===me:r.owner===me||r.dog===me))err('当前关系不可用',404);
 return r;
}
// An explicit logout revokes only the grants belonging to this account and
// listed by this installation. A newer lease on another device is untouched.
async function locationLogout(db,me,req){
 if(!req.headers.get('content-type')?.includes('application/json'))return;
 const o=await body(req),grants=Array.isArray(o?.locationGrants)?o.locationGrants.slice(0,256):[];
 for(const g of grants){if(!Number.isSafeInteger(g?.relation)||g.relation<1||typeof g.lease!=='string'||!/^[a-f0-9]{64}$/.test(g.lease))continue;
  await run(db,`DELETE FROM puppy_live_location WHERE relation_id=? AND lease=? AND
  EXISTS(SELECT 1 FROM relationships r WHERE r.id=puppy_live_location.relation_id AND r.dog=?)`,g.relation,g.lease,me)
 }
}
async function locationApi(db,me,path,method,req,env){
 const url=new URL(req.url);
 const t=now();
 if(path==='/api/tools/location'&&method==='GET'||path==='/api/tools/location/summary'&&method==='GET'){
  // Expired rows are discarded; no collector restart is permitted without a fresh grant.
  await run(db,'DELETE FROM puppy_live_location WHERE persistent=0 AND expires<=?',t);
  await run(db,'UPDATE puppy_live_location SET latitude=NULL,longitude=NULL,accuracy=NULL WHERE persistent=1 AND latitude IS NOT NULL AND fixed_at<=?',t-locRetainTTL);
  const role=url.searchParams.get('role'),rid=url.searchParams.get('relation');
  if(role!=='owner'&&role!=='dog')err('请选择关系');
  if(role==='dog')await locRelation(db,me,uid(rid),'dog');
  const rows=await all(db,locRelationSQL+' WHERE '+locGuard+' AND '+(role==='owner'?'r.owner=?':'r.dog=? AND r.id=?')+' ORDER BY r.id',...(role==='owner'?[me]:[me,uid(rid)]));
  const result=[];
  for(const r of rows){
   const s=await one(db,'SELECT l.* FROM puppy_live_location l JOIN relationships r ON r.id=l.relation_id WHERE l.relation_id=? AND (l.persistent=1 OR l.expires>?) AND '+locGuard,r.id,t);
   if(!await one(db,'SELECT r.id FROM relationships r WHERE r.id=? AND '+locGuard,r.id))continue;
   const hasFix=s&&s.latitude!==null&&s.longitude!==null&&s.fixed_at&&s.fixed_at<=t&&t-s.fixed_at<(s.persistent===1?locRetainTTL:locTTL);const online=!!(s&&s.expires>t&&s.fixed_at&&t-s.fixed_at<locTTL);
   result.push({...r,sharing:!!s,persistent:s?.persistent===1,suspended:s?.persistent===1&&s.expires===0,online,updatedAt:s?.fixed_at||null,...(path.endsWith('/summary')?{}:{lease:s?.lease||null,fix:hasFix?{lat:s.latitude,lon:s.longitude,accuracy:s.accuracy,updatedAt:s.fixed_at}:null})});
  }
  return json({sessions:result});
 }
 if(method==='POST'&&path==='/api/tools/location/start'){
  const o=await body(req),rid=uid(o.relation);
  if(o.consent!==true)err('请先确认位置共享');
  await locRelation(db,me,rid,'dog');await limited(db,'locstart:'+me,15,60000);
  const lease=rand();
  const s=await one(db,`INSERT INTO puppy_live_location(relation_id,lease,expires,persistent)
    SELECT r.id,?,?,? FROM relationships r WHERE r.id=? AND r.dog=? AND ${locGuard}
    ON CONFLICT(relation_id) DO UPDATE SET lease=excluded.lease,expires=excluded.expires,persistent=excluded.persistent,
    latitude=NULL,longitude=NULL,accuracy=NULL,fixed_at=NULL RETURNING lease,expires`,lease,t+locTTL,o.persistent===true?1:0,rid,me);
  if(!s)err('当前关系不可用',404);
  return json({lease:s.lease,expires:s.expires},201);
 }
 if(method==='POST'&&path==='/api/tools/location/fix'){
  const o=await body(req),rid=uid(o.relation),lease=locLease(o.lease),lat=locNumeric(o.lat,-90,90),lon=locNumeric(o.lon,-180,180),accuracy=locNumeric(o.accuracy,0,1000000);
  await locRelation(db,me,rid,'dog');await limited(db,'locfix:'+me,60,60000);
  // The atomic update checks active relationship and current lease again, so revocation wins.
  const s=await one(db,`UPDATE puppy_live_location SET latitude=?,longitude=?,accuracy=?,fixed_at=?,expires=?
    WHERE relation_id=? AND lease=? AND expires<>0 AND (persistent=1 OR expires>?) AND EXISTS(SELECT 1 FROM relationships r WHERE r.id=puppy_live_location.relation_id AND r.dog=? AND ${locGuard})
    RETURNING fixed_at,expires`,lat,lon,accuracy,t,t+locTTL,rid,lease,t,me);
  // Qualify relation_id in subqueries: the table has no alias named r.relation_id.
  if(!s){
   if(await one(db,`SELECT l.lease FROM puppy_live_location l JOIN relationships r ON r.id=l.relation_id WHERE l.relation_id=? AND l.lease=? AND l.persistent=1 AND l.expires=0 AND r.dog=? AND ${locGuard}`,rid,lease,me))err('位置更新已暂停',409);
   err('位置共享已停止，请重新选择是否分享',410);
  }
  return json({updatedAt:s.fixed_at,expires:s.expires});
 }
 // Account switching pauses collection, never withdraws the previously granted access.
 // A zero expiration marks a suspended persistent session. Its last fix remains readable
 // until normal retention expiry; stale uploads cannot resume collection.
 if(method==='POST'&&(path==='/api/tools/location/suspend'||path==='/api/tools/location/resume')){
  const o=await body(req),rid=uid(o.relation),lease=locLease(o.lease);
  await locRelation(db,me,rid,'dog');
  const suspend=path.endsWith('/suspend');
  const s=await one(db,`UPDATE puppy_live_location SET expires=${suspend?'0':'CASE WHEN expires=0 THEN 1 ELSE expires END'}
    WHERE relation_id=? AND lease=? AND persistent=1 AND EXISTS(SELECT 1 FROM relationships r WHERE r.id=puppy_live_location.relation_id AND r.dog=? AND ${locGuard}) RETURNING lease`,rid,lease,me);
  if(!s)err('位置共享已停止',410);
  return json({ok:true});
 }
 if(method==='POST'&&path==='/api/tools/location/stop'){
  const o=await body(req),rid=uid(o.relation),lease=locLease(o.lease);
  await locRelation(db,me,rid,'either');
  await run(db,`DELETE FROM puppy_live_location WHERE relation_id=? AND lease=?
    AND EXISTS(SELECT 1 FROM relationships r WHERE r.id=puppy_live_location.relation_id AND (r.owner=? OR r.dog=?) AND ${locGuard})`,rid,lease,me,me);
  return json({ok:true});
 }
 err('页面不存在',404);
}
