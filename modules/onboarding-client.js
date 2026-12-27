// Registration and first-use guide. Account card intentionally contains the public UID only.
function registrationPasswordsMatch(form,focus=false){
 const first=form.elements.password,again=form.elements.passwordConfirm;
 if(!first||!again)return true;
 const valid=first.value===again.value&&again.value.length>0;
 const message=again.value&&!valid?'两次输入的密码不一致':'';
 again.setCustomValidity(message);
 again.setAttribute('aria-invalid',message?'true':'false');
 const status=form.querySelector('#authPasswordStatus');
 if(status){status.textContent=message;status.classList.toggle('is-error',!!message)}
 if(focus&&!valid){again.reportValidity();again.focus()}
 return valid;
}
function bindRegistrationConfirmation(form){
 const sync=()=>registrationPasswordsMatch(form);
 form.elements.password.addEventListener('input',sync);
 form.elements.passwordConfirm.addEventListener('input',sync);
 sync();
}
function registrationWelcome(){
 tab='home';screen='account-card';param='new';stack=[];profileTab='posts';scrollTo(0,0);return render();
}
function accountCardPage(){
 const uid=String(me.uid);
 shell(sub(param==='new'?'注册成功':'账号卡片')+'<div class="pagepad account-card-page"><div class="account-card-title"><span class="account-card-chip">'+icon('check')+'</span><h1>'+(param==='new'?'账号已创建':'我的登录账号')+'</h1><p>登录时使用你的 UID 和密码。</p></div><section class="account-card-art" aria-label="账号卡片"><div class="account-card-brand">'+brandMark()+'<strong>Puppy Live</strong></div><span class="account-card-label">我的 UID</span><strong class="account-card-number">'+e(uid)+'</strong><div class="account-card-caption"><span>账号卡片</span><span>专属于你</span></div></section><div class="account-card-actions">'+button(icon('photo')+'<span>保存账号卡</span>','account-card-save','','primary')+button('复制 UID','copy',uid,'secondary')+'</div><p class="account-card-note">请妥善保管密码，账号卡片仅记录 UID。</p>'+(param==='new'?button('开始使用'+icon('chevron'),'onboarding-start','','primary fullbutton'):'')+'</div>',true);
}
function drawAccountCard(canvas,uid){
 // Accept only the public numeric identifier, never the user object, token or password.
 if(!/^\d{1,16}$/.test(String(uid)))throw Error('账号暂不可用');
 canvas.width=1080;canvas.height=650;const c=canvas.getContext('2d');
 const bg=c.createLinearGradient(0,0,1080,650);bg.addColorStop(0,'#FFD6B7');bg.addColorStop(.52,'#FFF7F1');bg.addColorStop(1,'#E4DDF2');c.fillStyle=bg;c.fillRect(0,0,1080,650);
 c.fillStyle='#FFFFFF88';rounded(45,45,990,560,58);c.fill();c.strokeStyle='#FFFFFF';c.lineWidth=3;c.stroke();
 const orb=c.createRadialGradient(890,120,6,890,120,320);orb.addColorStop(0,'#FFFFFFD9');orb.addColorStop(1,'#FFFFFF00');c.fillStyle=orb;c.fillRect(510,45,500,420);
 const logo=c.createLinearGradient(100,90,220,215);logo.addColorStop(0,'#FFAA70');logo.addColorStop(1,'#E67A35');c.fillStyle=logo;rounded(96,94,120,120,30);c.fill();
 c.fillStyle='#fff';c.beginPath();c.ellipse(156,151,42,34,0,0,Math.PI*2);c.fill();c.beginPath();c.moveTo(130,170);c.lineTo(120,194);c.lineTo(150,180);c.closePath();c.fill();
 c.fillStyle='#E88955';for (const [x,y] of [[138,146],[150,136],[163,136],[175,146]]){c.beginPath();c.ellipse(x,y,5,7,0,0,Math.PI*2);c.fill()}c.beginPath();c.ellipse(156,158,16,10,0,0,Math.PI*2);c.fill();
 c.fillStyle='#4B322F';c.font='bold 48px sans-serif';c.fillText('Puppy Live',245,174);c.font='36px sans-serif';c.fillStyle='#785D55';c.fillText('我的 UID',98,314);
 c.font='bold 94px sans-serif';c.fillStyle='#3E302E';c.fillText(String(uid),98,436,880);
 c.strokeStyle='#FFFFFFB0';c.lineWidth=2;c.beginPath();c.moveTo(98,484);c.lineTo(982,484);c.stroke();
 c.font='30px sans-serif';c.fillStyle='#775A52';c.fillText('账号卡片',98,550);c.textAlign='right';c.fillText('专属于你',982,550);c.textAlign='left';
 function rounded(x,y,w,h,r){c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath()}
 return canvas;
}
async function accountCardSave(){
 if(screen!=='account-card'||!me)return;
 const uid=String(me.uid),canvas=drawAccountCard(document.createElement('canvas'),uid);
 if(typeof window.PuppyNative?.saveAccountCard==='function'){
  if(!window.PuppyNative.saveAccountCard(canvas.toDataURL('image/png')))throw Error('暂时无法保存，请重试');
  return;
 }
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('暂时无法生成图片');
 if(screen!=='account-card'||String(me?.uid)!==uid)return;
 const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download='Puppy-Live-UID-'+uid+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);toast('已发起保存');
}
const onboardingSteps=[
 {icon:'home',title:'找到自己的身份',desc:'在首页切换个人、主人或小狗身份，和对方约定属于你们的日常。',rows:[['home','首页','身份 · 任务 · 关系'],['friends','建立关系','先成为好友，双方再确认约定']]},
 {icon:'chat',title:'保持联系',desc:'在聊天里找到好友，也可以通过 UID 添加认识的人。',rows:[['chat','聊天','私信与群聊'],['personPlus','添加好友','搜索对方 UID']]},
 {icon:'social',title:'发现同好',desc:'分享你的日常，阅读大家的帖子；在个人主页随时管理账号和隐私。',rows:[['social','社区','发帖 · 关注 · 收藏'],['me','我的','资料 · 账号卡片 · 设置']]}
];
let onboardingIndex=0;
function onboardingOpen(fresh=false){
 onboardingIndex=0;
 if(fresh){screen='onboarding';param='new';stack=[];scrollTo(0,0);return render()}
 return go('onboarding','settings')
}
function onboardingPage(){
 const info=onboardingSteps[onboardingIndex]||onboardingSteps[0],last=onboardingIndex===onboardingSteps.length-1;
 shell(sub('新手引导',button('跳过','onboarding-done','','iconbutton guide-skip'))+'<div class="pagepad onboarding-page"><div class="guide-progress" aria-label="第 '+(onboardingIndex+1)+' 步，共 '+onboardingSteps.length+' 步">'+onboardingSteps.map((_,i)=>'<i class="'+(i<=onboardingIndex?'done':'')+'"></i>').join('')+'</div><section class="guide-intro"><span class="guide-emblem">'+icon(info.icon)+'</span><h1>'+e(info.title)+'</h1><p>'+e(info.desc)+'</p></section><div class="guide-illustration" aria-label="功能示意">'+info.rows.map(([kind,title,desc],i)=>'<div class="guide-feature"><span class="guide-feature-icon '+(i===1?'alt':'')+'">'+icon(kind)+'</span><span><strong>'+e(title)+'</strong><small>'+e(desc)+'</small></span>'+icon('chevron')+'</div>').join('')+'</div><div class="guide-actions">'+(onboardingIndex>0?button('上一步','onboarding-prev','','secondary'):'')+button(last?'完成':'下一步'+icon('chevron'),last?'onboarding-done':'onboarding-next','','primary')+'</div></div>',true);
}
roleModuleActions['account-card']=()=>go('account-card','settings');
roleModuleActions['account-card-save']=accountCardSave;
roleModuleActions['onboarding']=()=>onboardingOpen(false);
roleModuleActions['onboarding-start']=()=>{if(screen==='account-card'&&param==='new')return onboardingOpen(true)};
roleModuleActions['onboarding-prev']=()=>{if(screen==='onboarding'){onboardingIndex=Math.max(0,onboardingIndex-1);return onboardingPage()}};
roleModuleActions['onboarding-next']=()=>{if(screen==='onboarding'){onboardingIndex=Math.min(onboardingSteps.length-1,onboardingIndex+1);return onboardingPage()}};
roleModuleActions['onboarding-done']=()=>{if(screen==='onboarding')return back()};
