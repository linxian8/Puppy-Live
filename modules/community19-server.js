const communityKinds=['discussion','question','poll','checkin'];
function communityLabels(input,maxNumber,maxLength){
 if(!Array.isArray(input)||input.length>maxNumber)err('请检查标签或选项数量');
 const a=input.map(v=>str(v,maxLength,1)),unique=new Set(a.map(v=>v.toLocaleLowerCase()));
 if(unique.size!==a.length)err('请勿填写重复内容');
 return a;
}
function communityPostInput(o){
 const kind=o.kind??'discussion';
 if(!communityKinds.includes(kind))err('请选择发帖类型');
 let options=[];
 if(kind==='poll'){
  options=communityLabels(o.options,6,60);
  if(options.length<2)err('请填写至少两个选项');
 }
 return {kind,options};
}
function communityParseLabels(s){try{const a=JSON.parse(s);return Array.isArray(a)?a.filter(v=>typeof v==='string'):[]}catch{return []}}
async function communityPostData(db,me,posts){
 // No voter identities are exposed. Aggregate in bounded batches (D1 bind limits).
 const rows=posts.map(p=>{
  const {poll_options,...row}=p;
  if(row.kind==='poll'){const labels=communityParseLabels(poll_options);row.poll={options:labels.map((label,index)=>({index,label,votes:0})),choice:null,total:0}}
  return row;
 });
 const polls=rows.filter(p=>p.poll);
 for(let i=0;i<polls.length;i+=80){
  const batch=polls.slice(i,i+80),lookup=new Map(batch.map(p=>[p.id,p.poll]));
  const votes=await all(db,`SELECT post,choice,count(*) votes,max(CASE WHEN uid=? THEN 1 ELSE 0 END) mine FROM puppy_post_votes WHERE post IN(${batch.map(()=>'?').join(',')}) GROUP BY post,choice`,me,...batch.map(p=>p.id));
  for(const v of votes){const p=lookup.get(v.post),option=p?.options[v.choice];if(option){option.votes=v.votes;p.total+=v.votes;if(v.mine)p.choice=v.choice}}
 }
 return rows;
}
async function communityRecordView(db,me,id){
 const t=now();
 await db.batch([
  sql(db,`INSERT INTO puppy_post_history(uid,post,viewed) SELECT ?,p.id,? FROM posts p WHERE p.id=? AND p.hidden=0 AND ${visible('p.uid')} ON CONFLICT(uid,post) DO UPDATE SET viewed=excluded.viewed`,me,t,id,me,me),
  sql(db,'DELETE FROM puppy_post_history WHERE uid=? AND post NOT IN (SELECT post FROM puppy_post_history WHERE uid=? ORDER BY viewed DESC,post DESC LIMIT 100)',me,me)
 ]);
 return json({ok:true})
}
async function communityVote(db,me,p,req){
 if(p.kind!=='poll')err('此帖没有投票');
 const o=await body(req),choice=o.choice;
 const labels=communityParseLabels(p.poll_options);
 if(!Number.isInteger(choice)||choice<0||choice>=labels.length)err('请选择有效选项');
 const saved=await one(db,`INSERT INTO puppy_post_votes(post,uid,choice,updated) SELECT p.id,?,?,? FROM posts p WHERE p.id=? AND p.hidden=0 AND ${visible('p.uid')} ON CONFLICT(post,uid) DO UPDATE SET choice=excluded.choice,updated=excluded.updated RETURNING post`,me,choice,now(),p.id,me,me);
 if(!saved)err('帖子已不存在',404);
 return json((await communityPostData(db,me,[p]))[0].poll)
}
function communityTagsStatement(db,me,o){
 if(!o||typeof o!=='object'||Array.isArray(o))err('请检查标签');
 const role=str(o.role??'',24),interests=communityLabels(o.interests??[],5,20);
 if(typeof o.is_public!=='boolean')err('请选择标签可见范围');
 return sql(db,'INSERT INTO puppy_profile_tags(uid,role,interests,is_public) VALUES(?,?,?,?) ON CONFLICT(uid) DO UPDATE SET role=excluded.role,interests=excluded.interests,is_public=excluded.is_public',me,role,JSON.stringify(interests),Number(o.is_public))
}
async function communityTagsApi(db,me,path,method,req){
 const m=path.match(/^\/api\/profile-tags(?:\/(\d+))?$/);
 if(!m)err('页面不存在',404);
 const id=m[1]?uid(m[1]):me;
 if(method==='GET'){
  await profile(db,me,id);
  const p=await one(db,'SELECT role,interests,is_public FROM puppy_profile_tags WHERE uid=?',id);
  if(!p||(!p.is_public&&id!==me))return json({role:'',interests:[],is_public:false});
  return json({role:p.role,interests:communityParseLabels(p.interests),is_public:!!p.is_public});
 }
 if(method==='PUT'&&id===me){
  await communityTagsStatement(db,me,await body(req)).run();
  return json({ok:true});
 }
 err('没有权限',403);
}
