/* Nearby battery readings only, no device identifier beyond a random per-account card ID. */
async function deviceApi(db,me,path,method,req,env){
  const base='/api/tools/device';
  // Capability discovery only. No device control operations or remote hardware transport.
  if(path===base+'/panel'){
    if(method!=='GET')return json({ok:false,code:'NOT_IMPLEMENTED'},501);
    const available=(scope)=>({available:true,scope,reason:null});
    const unavailable=()=>({available:false,scope:'none',reason:'NOT_IMPLEMENTED'});
    return json({schema_version:1,capabilities:{
      local_device:available('local'),shared_device_metadata:available('relation'),battery:available('local'),
      channel_feedback:unavailable(),physical_connection_status:available('local'),intensity_control:unavailable(),
      limit_control:unavailable(),device_waveform:unavailable(),output_start:unavailable(),output_stop:unavailable(),
      output_clear:unavailable(),remote_output:unavailable(),waveform_library:available('local_ui')
    }});
  }

  const removeAll=path.match(/^\/api\/tools\/device\/all\/([a-f0-9-]{36})$/);
  if(removeAll&&method==='DELETE'){
    await run(db,'DELETE FROM puppy_device_shares WHERE device_id=? AND relation_id IN(SELECT id FROM relationships WHERE dog=?)',removeAll[1],me);
    return json({ok:true});
  }
  const m=path.match(/^\/api\/tools\/device\/dog\/(\d+)$/);
  if(path===base+'/owner'&&method==='GET'){
    return json({members:await all(db,`SELECT r.id AS relation_id,r.dog AS uid,u.nickname,u.avatar FROM relationships r JOIN users u ON u.uid=r.dog WHERE r.owner=? AND r.active=1 AND ${pairVisible('r')} ORDER BY r.id`,me),
      shares:await all(db,`SELECT d.relation_id,d.device_id,d.kind,d.label,d.battery,d.measured_at,d.updated FROM puppy_device_shares d JOIN relationships r ON r.id=d.relation_id AND r.version=d.relation_version WHERE r.owner=? AND r.active=1 AND ${pairVisible('r')} ORDER BY d.updated DESC`,me)});
  }
  if(!m)err('页面不存在',404);
  const rid=uid(m[1]),rel=await one(db,`SELECT r.id,r.version FROM relationships r WHERE r.id=? AND r.dog=? AND r.active=1 AND ${pairVisible('r')}`,rid,me);
  if(!rel)err('关系已结束或暂不可用',404);
  const rows=()=>all(db,`SELECT d.device_id,d.kind,d.label,d.battery,d.measured_at,d.updated FROM puppy_device_shares d JOIN relationships r ON r.id=d.relation_id AND r.version=d.relation_version WHERE d.relation_id=? AND r.dog=? AND r.active=1 AND ${pairVisible('r')} ORDER BY d.updated DESC`,rid,me);
  if(method==='GET')return json({shares:await rows()});
  if(method!=='POST')err('请求不支持',405);
  const o=await body(req),id=str(o.device_id,64,36);
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id))err('设备编号无效');
  if(o.action==='revoke'){
    await run(db,`DELETE FROM puppy_device_shares WHERE relation_id=? AND device_id=? AND EXISTS(SELECT 1 FROM relationships r WHERE r.id=? AND r.dog=? AND r.active=1 AND r.version=? AND ${pairVisible('r')})`,rid,id,rid,me,rel.version);
    return json({shares:await rows()});
  }
  if(!['share','reading'].includes(o.action))err('无效的设备操作');
  const kind=str(o.kind,10,1);
  if(!['trapped','dglab'].includes(kind))err('暂不支持此设备');
  // Only user-approved canonical kind and a plain display name. No MAC, commands, or proprietary data.
  const label=kind==='trapped'?'困兽锁盒':'郊狼 3.0';
  const battery=o.battery===null||o.battery===undefined?null:Number(o.battery);
  if(battery!==null&&(!Number.isInteger(battery)||battery<0||battery>100))err('电量无效');
  let measured=null,t=now();
  if(battery!==null){
    measured=Number(o.measured_at);
    if(!Number.isSafeInteger(measured)||measured<=0||measured>t+60000||measured<t-365*86400000)err('读取时间无效');
    measured=Math.min(measured,t);
  }
  if(o.action==='share'){
    if(o.consent!==true)err('请先确认设备共享');
    const res=await run(db,`INSERT INTO puppy_device_shares(relation_id,relation_version,device_id,kind,label,battery,measured_at,updated)
      SELECT r.id,r.version,?,?,?,?,?,? FROM relationships r WHERE r.id=? AND r.dog=? AND r.active=1 AND r.version=? AND ${pairVisible('r')}
      ON CONFLICT(relation_id,device_id) DO UPDATE SET relation_version=excluded.relation_version,kind=excluded.kind,label=excluded.label,battery=excluded.battery,measured_at=excluded.measured_at,updated=excluded.updated`,id,kind,label,battery,measured,t,rid,me,rel.version);
    if(!res.meta.changes)err('关系已更新，请重新确认共享',409);
  }else{
    const res=await run(db,`UPDATE puppy_device_shares SET battery=?,measured_at=?,updated=? WHERE relation_id=? AND device_id=? AND relation_version=? AND kind=? AND EXISTS(SELECT 1 FROM relationships r WHERE r.id=? AND r.dog=? AND r.active=1 AND r.version=? AND ${pairVisible('r')})`,battery,measured,t,rid,id,rel.version,kind,rid,me,rel.version);
    if(!res.meta.changes)err('设备尚未共享或共享已结束',409);
  }
  return json({shares:await rows()});
}
