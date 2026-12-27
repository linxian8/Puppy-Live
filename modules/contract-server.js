// Contract keepsakes are separate from the relationship agreement. Private, active parties only.
const contractStates={draft:'草稿',invited:'待签署',returned:'待修改',review:'待主人确认',signed:'已签署',revoked:'已解除'};
const contractToday=()=>new Date(now()+8*3600000).toISOString().slice(0,10);
const contractDay=x=>{if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x)||x<'1900-01-01'||x>contractToday()||!Number.isFinite(Date.parse(x))||new Date(Date.parse(x)).toISOString().slice(0,10)!==x)err('请选择有效的纪念日');return x};
const contractWords=x=>{let v=str(x,500,1);if(v.split('\n').length>40)err('誓词最多 40 行');return v};
const contractInk=x=>{
 if(x===undefined||x==='')return '';
 if(!Array.isArray(x)||x.length>80)err('签名格式有误');
 let n=0;
 for(const stroke of x){if(!Array.isArray(stroke)||!stroke.length||stroke.length>1000)err('签名格式有误');for(const p of stroke){if(!Array.isArray(p)||p.length!==2||p.some(v=>!Number.isInteger(v)||v<0||v>1000)||++n>4000)err('签名过长，请重新书写')}}
 return x.length?JSON.stringify(x):'';
};
const contractVoice=x=>{
 if(x===undefined||x==='')return '';
 if(typeof x!=='string'||x.length>400000||!/^data:audio\/(webm|ogg);base64,[A-Za-z0-9+/]+={0,2}$/.test(x))err('录音格式有误或过长');
 try{const mime=x.slice(0,x.indexOf(';'));const bytes=atob(x.slice(x.indexOf(',')+1));if(bytes.length<8||bytes.length>300000)throw Error();if(mime.endsWith('webm')?(bytes.charCodeAt(0)!==26||bytes.charCodeAt(1)!==69||bytes.charCodeAt(2)!==223||bytes.charCodeAt(3)!==163):bytes.slice(0,4)!=='OggS')throw Error()}catch{err('录音格式有误，请重新录制')}
 return x;
};
const contractVisible=(alias='r')=>alias+'.active=1 AND '+pairVisible(alias);
async function contractRelation(db,me,id){const r=await one(db,relationViewSQL+' WHERE r.id=? AND (r.owner=? OR r.dog=?) AND '+contractVisible(),id,me,me);if(!r)err('关系已结束或暂不可见',404);return r}
async function contractDetails(db,me,r){
 const owner=r.owner===me;
 // Fetch both parts concurrently after the active relationship authorization check.
 const [row,history]=await Promise.all([
  one(db,"SELECT * FROM puppy_contracts WHERE relation_id=? AND state<>'revoked' AND (?=1 OR shared=1) ORDER BY id DESC LIMIT 1",r.id,Number(owner)),
  all(db,"SELECT id,day,state,created,updated,signed_at FROM puppy_contracts WHERE relation_id=? AND state='revoked' AND (?=1 OR shared=1) ORDER BY id DESC LIMIT 30",r.id,Number(owner))
 ]);
 // Draft is private even when a previously returned invitation has been edited to a new draft.
 const current=row&&!(row.state==='draft'&&!owner)?row:null;
 return {relation:r,current,history};
}
async function contractApi(db,me,path,method,req,env){
 const url=new URL(req.url);
 if(path==='/api/tools/contract'&&method==='GET'){
  const identity=url.searchParams.get('identity')||'owner';
  if(identity==='owner'){
   // One joined summary query, regardless of the number of members. No document content is selected.
   const rows=await all(db,"SELECT r.*,a.nickname owner_name,a.avatar owner_avatar,b.nickname dog_name,b.avatar dog_avatar,c.id contract_id,c.revision contract_revision,c.state contract_state,c.day contract_day,c.updated contract_updated,c.signed_at contract_signed_at FROM relationships r JOIN users a ON a.uid=r.owner JOIN users b ON b.uid=r.dog LEFT JOIN puppy_contracts c ON c.relation_id=r.id AND c.state<>'revoked' WHERE r.owner=? AND "+contractVisible()+' ORDER BY r.updated DESC',me);
   const items=rows.map(({contract_id,contract_revision,contract_state,contract_day,contract_updated,contract_signed_at,...relation})=>({relation,current:contract_id==null?null:{id:contract_id,relation_id:relation.id,revision:contract_revision,state:contract_state,day:contract_day,updated:contract_updated,signed_at:contract_signed_at}}));
   return json({items});
  }
  const match=identity.match(/^dog:(\d+)$/);if(!match)err('请选择身份');
  const r=await contractRelation(db,me,uid(match[1]));if(r.dog!==me)err('当前身份不可见',403);
  const c=await one(db,"SELECT id,relation_id,revision,state,day,updated,signed_at FROM puppy_contracts WHERE relation_id=? AND state NOT IN('draft','revoked') AND shared=1",r.id);
  return json({items:[{relation:r,current:c}]});
 }
 const match=path.match(/^\/api\/tools\/contract\/(\d+)$/);if(!match)err('页面不存在',404);
 const r=await contractRelation(db,me,uid(match[1]));const owner=r.owner===me;
 if(method==='GET')return json(await contractDetails(db,me,r));
 if(method!=='POST')err('页面不存在',404);
 const o=await body(req);const rev=Number(o.revision);if(!Number.isSafeInteger(rev)||rev<0)err('请重新查看契约',409);
 const c=await one(db,"SELECT * FROM puppy_contracts WHERE relation_id=? AND state<>'revoked'",r.id);
 const action=o.action;const t=now();
 if((c?.revision||0)!==rev||(c&&Number(o.id)!==c.id)||(!c&&o.id))err('契约已更新，请重新查看',409);
 const activeGuard='EXISTS(SELECT 1 FROM relationships r WHERE r.id=? AND '+contractVisible()+')';
 let result;
 if(!c){
  if(!owner||!['draft','invite'].includes(action))err('当前操作不可用',403);
  if(action==='invite'&&o.consent!==true)err('请确认邀请由双方自愿协商');
  const d=contractDay(o.day),w=contractWords(o.words);
  result=await one(db,"INSERT INTO puppy_contracts(relation_id,state,shared,day,words,created,updated) SELECT ?,?,?,?,?,?,? WHERE "+activeGuard+" AND NOT EXISTS(SELECT 1 FROM puppy_contracts WHERE relation_id=? AND state<>'revoked') RETURNING id",r.id,action==='draft'?'draft':'invited',Number(action==='invite'),d,w,t,t,r.id,r.id);
 }else{
  let sets='',args=[];
  if(owner&&['draft','invite'].includes(action)&&['draft','returned'].includes(c.state)){
   if(action==='invite'&&o.consent!==true)err('请确认邀请由双方自愿协商');
   sets="state=?,shared=?,day=?,words=?,signature='',ink='',voice=''";args=[action==='draft'?'draft':'invited',action==='invite'?1:c.shared,contractDay(o.day),contractWords(o.words)];
  }else if(owner&&action==='amend'&&c.state==='signed'){
   if(o.consent!==true)err('请确认新的认主邀请');
   // New text always requires a fresh signature and approval. No reuse of prior signed evidence.
   sets="state='invited',shared=1,day=?,words=?,signature='',ink='',voice='',signed_at=NULL";args=[contractDay(o.day),contractWords(o.words)];
  }else if(owner&&action==='recall'&&c.state==='invited'){
   sets="state='draft'";
  }else if(!owner&&action==='return'&&c.state==='invited'){
   sets="state='returned'";
  }else if(!owner&&action==='submit'&&c.state==='invited'){
   if(o.consent!==true)err('请先确认你自愿签署');
   const sig=o.signature==null?'':str(o.signature,50),ink=contractInk(o.ink),voice=contractVoice(o.voice);
   if(!sig&&!ink)err('请填写名字或手写签名');
   sets="state='review',signature=?,ink=?,voice=?";args=[sig,ink,voice];
  }else if(!owner&&action==='withdraw'&&c.state==='review'||owner&&action==='retry'&&c.state==='review'){
   sets="state='invited',signature='',ink='',voice=''";
  }else if(owner&&action==='approve'&&c.state==='review'){
   if(o.consent!==true)err('请确认双方自愿签署');
   sets="state='signed',signed_at=?";args=[t];
  }else if(action==='revoke'&&(c.state!=='draft'||owner)){
   // Revocation immediately removes words, signature and voice. No access to revoked evidence.
   sets="state='revoked',words='',signature='',ink='',voice=''";
  }else err('当前操作不可用',403);
  result=await one(db,'UPDATE puppy_contracts SET '+sets+',revision=revision+1,updated=? WHERE id=? AND revision=? AND state=? AND '+activeGuard+' RETURNING id',...args,t,c.id,rev,c.state,r.id);
 }
 if(!result)err('契约已更新，请重新查看',409);

 return json(await contractDetails(db,me,await contractRelation(db,me,r.id)));
}
