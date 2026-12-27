// Month view is bounded and independently cached by active identity + month.
let taskCalMonth='',taskCalDate='',taskCalData=null,taskCalLoading=false,taskCalError='',taskCalGeneration=0;
const taskCalendarDayMs=86400000;
const taskCalendarPath=(ctx,month)=>'/tools/task/calendar?scope='+encodeURIComponent(ctx.identity)+'&month='+encodeURIComponent(month);
const taskCalendarRange=month=>{const first=new Date(month+'-01T00:00Z'),last=new Date(first);last.setUTCMonth(last.getUTCMonth()+1);return {first,days:(last-first)/taskCalendarDayMs,offset:(first.getUTCDay()+6)%7}};
function taskCalendarReset(){taskCalGeneration++;taskCalMonth=taskLocalDay(Date.now()).slice(0,7);taskCalDate=taskLocalDay(Date.now());taskCalData=null;taskCalLoading=false;taskCalError=''}
function taskCalendarForDay(items,day){const start=Date.parse(day+'T00:00+08:00');return items.filter(x=>x.start<start+taskCalendarDayMs&&x.end>start)}
function taskCalendarMove(shift){
 const d=new Date(taskCalMonth+'-01T00:00Z');d.setUTCMonth(d.getUTCMonth()+shift);const month=d.toISOString().slice(0,7);
 if(!/^20\d\d-/.test(month))return;
 const today=taskLocalDay(Date.now());taskCalMonth=month;taskCalDate=today.startsWith(month)?today:month+'-01';return taskCalendarLoad();
}
function taskCalendarState(x){
 if(x.restSkipped)return '休息 · 已跳过';
 if(x.publish>Date.now()&&x.state==='upcoming')return '待发布';
 return taskLabels[x.state]||'待打卡'
}
function taskCalendarRender(){
 if(!taskLive()||taskFilter!=='calendar')return;
 const d=$('#taskList');if(!d)return;
 const {first,days,offset}=taskCalendarRange(taskCalMonth),today=taskLocalDay(Date.now()),list=(taskCalData?.items||[]).filter(x=>!taskDogFilter||String(x.relation)===taskDogFilter).filter(x=>!taskReviewOnly||x.state==='submitted');
 const cells=Array.from({length:offset},()=>'<span class="task-cal-blank"></span>');
 for(let i=1;i<=days;i++){
  const key=taskCalMonth+'-'+String(i).padStart(2,'0'),items=taskCalendarForDay(list,key),done=items.filter(x=>x.state==='done').length;
  const selected=key===taskCalDate,todayFlag=key===today;
  const mark=items.length?'<span class="task-cal-dot '+(done===items.length?'complete':'')+'"></span>':'';
  cells.push('<button type="button" data-act="task-calendar-day" data-id="'+key+'" aria-label="'+e(key+'，'+items.length+' 项任务')+'" aria-pressed="'+selected+'"'+(todayFlag?' aria-current="date"':'')+' class="task-cal-day'+(selected?' selected':'')+(todayFlag?' is-today':'')+'"><span>'+i+'</span>'+mark+'</button>')
 }
 const selected=taskCalendarForDay(list,taskCalDate);
 const rows=selected.map(x=>'<article class="task-card task-cal-row"><header class="task-card-head"><span class="task-tag">'+e(taskCtx.owner?x.nickname:x.kind==='followup'?'惩罚':'任务')+'</span><span class="task-status status-'+e(x.state)+'">'+e(taskCalendarState(x))+'</span></header><h3>'+e(x.title)+'</h3><div class="task-metadata">'+e(taskFormat(x.start)+' 至 '+taskFormat(x.end))+'</div>'+(x.reviewed||x.submitted?'<div class="task-cal-stamp">'+e((x.state==='done'?'完成于 ':'打卡于 ')+taskFormat(x.state==='done'?(x.reviewed||x.submitted):(x.submitted||x.reviewed)))+'</div>':'')+'</article>').join('');
 const dateLabel=taskCalDate.slice(5).replace('-','月')+'日';
 d.innerHTML='<section class="task-calendar-glass"><div class="task-cal-nav">'+button('‹','task-calendar-shift','-1','secondary')+'<strong>'+first.getUTCFullYear()+' 年 '+(first.getUTCMonth()+1)+' 月</strong>'+button('›','task-calendar-shift','1','secondary')+'</div><div class="task-cal-grid" aria-label="任务日历">'+['一','二','三','四','五','六','日'].map(x=>'<span class="task-cal-week">'+x+'</span>').join('')+cells.join('')+'</div><div class="task-cal-foot"><span><i class="task-cal-dot complete"></i> 全部完成　<i class="task-cal-dot"></i> 有任务</span>'+button('回到今天','task-calendar-today','','secondary')+'</div></section><div class="task-cal-date-heading"><h2>'+e(dateLabel)+'</h2>'+(taskCalData?'<small>'+selected.length+' 项任务</small>':'')+'</div>'+(taskCalLoading&&!taskCalData?'<p class="muted">正在更新日历…</p>':taskCalError&&!taskCalData?'<div class="empty">'+e(taskCalError)+button('重试','task-calendar-reload','','secondary')+'</div>':rows||'<div class="empty"><h3>这一天没有任务</h3></div>')+(taskCalError&&taskCalData?'<p class="muted">更新暂不可用 · 显示上次记录</p>':'');
}
async function taskCalendarLoad(){
 if(!taskLive()||taskFilter!=='calendar')return;
 const ctx=taskCtx,month=taskCalMonth,seq=++taskCalGeneration,path=taskCalendarPath(ctx,month);
 taskCalData=typeof modulePeek==='function'?modulePeek(path):null;taskCalLoading=true;taskCalError='';taskCalendarRender();
 try{const data=await api(path);if(!taskLive()||ctx!==taskCtx||taskFilter!=='calendar'||seq!==taskCalGeneration||month!==taskCalMonth)return;taskCalData=data;taskCalLoading=false;taskCalendarRender()}
 catch(ex){if(!taskLive()||ctx!==taskCtx||taskFilter!=='calendar'||seq!==taskCalGeneration)return;taskCalLoading=false;taskCalError=ex.message;if([401,403,404,410].includes(ex.status))taskCalData=null;taskCalendarRender()}
}
Object.assign(roleModuleActions,{
 'task-calendar-shift':id=>taskCalendarMove(id==='-1'?-1:1),
 'task-calendar-today':()=>{taskCalDate=taskLocalDay(Date.now());taskCalMonth=taskCalDate.slice(0,7);return taskCalendarLoad()},
 'task-calendar-day':id=>{if(taskLive()&&taskFilter==='calendar'&&id.startsWith(taskCalMonth+'-')){taskCalDate=id;taskCalendarRender()}},
 'task-calendar-reload':()=>taskCalendarLoad()
});
