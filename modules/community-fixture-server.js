// Internal community fixture. Separate tables prevent a previous release from exposing samples.
// No production fixture records are included in this self-hosted source distribution. Any test fixture must be explicitly inserted into a local test database.
const fixtureUserIds=new Set([99999991]);
const fixtureAvatarIds=new Set(["0000000000000000000000000000000000000000000000000000000000000000"]);
async function communityFixtureViewer(db,me){
  try{return !!await one(db,'SELECT 1 FROM community_fixture_viewers f JOIN users u ON u.uid=f.uid AND u.created=f.account_created WHERE f.uid=?',me)}catch(e){if(/no such table: community_fixture_viewers/i.test(String(e.message)))return false;throw e}
}
const fixtureProfileSQL="SELECT f.uid,f.nickname,f.bio,f.avatar,NULL cover,f.created,0 following_count,0 followers_count,0 likes_count,0 following,0 follows_me,0 muted,0 friend,NULL friend_request FROM community_fixture_users f WHERE NOT EXISTS(SELECT 1 FROM users u WHERE u.uid=f.uid)";
const fixturePostSQL="SELECT p.id,p.uid,p.title,p.body,p.category,NULL img,p.created,p.updated,0 featured,0 pinned,f.nickname,f.avatar,0 replies,0 likes,0 liked,0 saved,'discussion' kind,1 fixture FROM community_fixture_posts p JOIN community_fixture_users f ON f.uid=p.uid WHERE NOT EXISTS(SELECT 1 FROM users u WHERE u.uid=f.uid) AND NOT EXISTS(SELECT 1 FROM posts r WHERE r.id=p.id)";
async function communityFixturePeople(db,me,q,exact){
  if(!q||!await communityFixtureViewer(db,me))return [];
  return await all(db,fixtureProfileSQL+(exact?' AND f.uid=?':' AND (CAST(f.uid AS TEXT)=? OR f.nickname LIKE ?)')+' ORDER BY f.created DESC LIMIT 30',...(exact?[Number(q)]:[q,'%'+q+'%']));
}
async function communityFixtureFeed(db,me,url,rows){
  if(!await communityFixtureViewer(db,me))return rows;
  const scope=url.searchParams.get('scope');
  if(['following','featured','saved'].includes(scope))return rows;
  const q=url.searchParams.get('q'),cat=url.searchParams.get('category');
  let query=fixturePostSQL,args=[];
  if(q){query+=' AND (p.title LIKE ? OR p.body LIKE ?)';args.push('%'+q+'%','%'+q+'%')}
  if(categories.includes(cat)){query+=' AND p.category=?';args.push(cat)}
  if(url.searchParams.has('uid')){query+=' AND p.uid=?';args.push(uid(url.searchParams.get('uid')))}
  const sample=await all(db,query+' ORDER BY p.updated DESC LIMIT 100',...args);
  return [...rows,...sample].sort((a,b)=>(b.pinned-a.pinned)||(scope==='hot'?(b.replies-a.replies||b.likes-a.likes):0)||b.updated-a.updated).slice(0,100);
}
// Direct URLs are checked again against the closed-test audience; no actions or accounts are fabricated.
async function communityFixtureRoute(db,me,path,method){
  let m=path.match(/^\/api\/users\/(\d+)(?:\/(follow|block|mute|following|followers|friends|friend))?$/);
  let kind='user';
  if(!m){m=path.match(/^\/api\/posts\/(\d+)(?:\/(comments|like|save|view|vote))?$/);kind='post'}
  if(!m){m=path.match(/^\/api\/tree\/(\d+)$/);kind='tree'}
  if(!m){m=path.match(/^\/api\/media\/([a-f0-9]{64})$/);kind='media'}
  if(!m)return null;
  const id=kind==='media'?m[1]:Number(m[1]),act=m[2];
  if((kind==='user'||kind==='tree')&&!fixtureUserIds.has(id))return null;
  if(kind==='post'&&(id<800000000001||id>800000000032))return null;
  if(kind==='media'&&!fixtureAvatarIds.has(id))return null;
  // Real records always take precedence even if a future migration collides.
  let row;
  try{if(kind==='user'||kind==='tree')row=await one(db,fixtureProfileSQL+' AND f.uid=?',id);
  if(kind==='post')row=await one(db,fixturePostSQL+' AND p.id=?',id);
  if(kind==='media')row=await one(db,'SELECT avatar_b64 FROM community_fixture_users f WHERE f.avatar=? AND NOT EXISTS(SELECT 1 FROM users u WHERE u.uid=f.uid) AND NOT EXISTS(SELECT 1 FROM media m WHERE m.id=f.avatar)',id);
  }catch(e){if(/no such table: community_fixture_/i.test(String(e.message)))return null;throw e}
  if(!row)return null;
  if(!await communityFixtureViewer(db,me))err(kind==='post'?'帖子已不存在':'暂不可见',404);
  if(method!=='GET')err('当前内容仅供预览',403);
  if(kind==='media')return new Response(Uint8Array.from(atob(row.avatar_b64),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/png','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  if(kind==='tree')return json({trees:[]});
  if(!act)return json(row);
  if(['following','followers','friends','comments'].includes(act))return json([]);
  return null;
}
