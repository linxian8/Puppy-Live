// Membership is scoped to the current owner circle. Peer rows contain public profile fields only.
async function membersApi(db,me,path,method,req){
 if(path!=='/api/tools/members'||method!=='GET')err('页面不存在',404);
 const identity=new URL(req.url).searchParams.get('identity')||'';
 let owner=me;
 if(identity.startsWith('dog:')){
  const relation=await one(db,'SELECT r.owner FROM relationships r WHERE r.id=? AND r.dog=? AND r.active=1 AND '+pairVisible('r'),uid(identity.slice(4)),me);
  if(!relation)err('关系已结束',403);owner=relation.owner;
 }else if(identity!=='owner')err('请选择身份');
 const people=await all(db,'SELECT u.uid,u.nickname,u.avatar FROM relationships r JOIN users u ON u.uid=r.dog WHERE r.owner=? AND r.active=1 AND '+pairVisible('r')+' AND '+visible('u.uid')+' ORDER BY r.created,r.id',owner,me,me);
 return json({people});
}
