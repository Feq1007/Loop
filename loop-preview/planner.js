let mode='周',focusDay=null,dragSlot=null,draftPlan=null
const wall=ms=>dayNumber(ms)*1440+new Date(ms).getHours()*60+new Date(ms).getMinutes()
const wallInput=v=>dateKey(Math.floor(v/1440))+'T'+clock(v%1440)
const wallLabel=v=>wallInput(v).replace('T',' ')
const parseWall=v=>v?Date.parse(v+'Z')/60000:NaN
const allEvents=()=>Schedule.events(tasks,epoch)
const calendarDay=n=>Schedule.slices(allEvents(),n)
const clashes=(s,list)=>list.filter(y=>(s.id!==y.id||s.index!==y.index)&&Schedule.overlap(s,y))
function newPlan(id,d,t,index=0,append=false){
  if(tasks[id]?.busy)return busyEditor(id,d,t)
  const x=tasks[id],list=Schedule.slots(x,epoch).map(s=>({...s}))
  if(!Schedule.available(x))return toast('请先恢复任务再排期')
  if(append)index=list.length
  const old=list[index]
  const begin=(epoch+(d??dayNumber(Date.now())-epoch))*1440+(t??540)
  if(!old||d!=null){
    const a=begin
    list[index]={a,b:a+(old?old.b-old.a:Math.min(1440,x.estimate??x.len))}
  }
  draftPlan={id,list,index,due:x.due?localDateTime(x.due).slice(0,16):'',lead:x.lead??(x.due?-1:15),desktop:!!x.desktop}
  drawPlan()
}
function drawPlan(){
  const {id,list,index,due,lead,desktop}=draftPlan,s=list[index]
  modal('安排时间 · '+E(tasks[id].name),
    '<div class="bar parts">'+list.map((v,i)=>B('时段 '+(i+1),'choosePart('+i+')',i===index?'current':'outline')).join('')+B('新增时段','choosePart(-1)','outline','plus')+'</div>'+
    (s?'<div class="flex datePair"><div><label>开始</label><input type="datetime-local" id="beginSlot" value="'+wallInput(s.a)+'"></div><div><label>结束</label><input type="datetime-local" id="endSlot" value="'+wallInput(s.b)+'"></div></div><div class="flex quickLength">'+[30,60,90,120].map(m=>B(dur(m),'setLength('+m+')','mut')).join('')+B('移除此段','removePart()','push mut','minus')+'</div>':'<p>未安排时段，可单独保存截止时间。</p>')+
    '<label>任务截止时间 · 可选</label><input type="datetime-local" id="dueAt" value="'+due+'"><div class="flex"><select id="lead" aria-label="提前提醒">'+[-1,0,5,15,30,60,1440].map(m=>'<option value="'+m+'" '+(lead===m?'selected':'')+'>'+(m<0?'不提醒':m===0?'到期时提醒':m===1440?'提前 1 天':'提前 '+m+' 分钟')+'</option>').join('')+'<label class="desktopOpt"><input type="checkbox" id="desktopOpt" '+(desktop?'checked':'')+'> Windows 通知</label></div><div id="checks"></div><div id="planActions" class="actions"></div>')
  for(const el of dlg.querySelectorAll('input,select'))el.onchange=()=>{
    if(el.id==='beginSlot'&&el.value){
      const a=parseWall(el.value)
      if(Number.isFinite(a))$('#endSlot').value=wallInput(a+s.b-s.a)
    }
    checkPlan()
  }
  checkPlan()
}
function readPlan(){
  const p=draftPlan,s=p.list[p.index]
  p.due=$('#dueAt').value;p.lead=+$('#lead').value;p.desktop=$('#desktopOpt').checked
  if(s){
    const a=parseWall($('#beginSlot').value),b=parseWall($('#endSlot').value)
    if(!(a<b&&b-a<=31*1440))return false
    Object.assign(s,{a,b})
  }
  return true
}
function choosePart(i){
  if(!readPlan())return checkPlan()
  const p=draftPlan
  if(i<0){
    const a=p.list[p.index]?.b??dayNumber(Date.now())*1440+540
    i=p.list.length;p.list.push({a,b:a+60})
  }
  p.index=i;drawPlan()
}
function setLength(m){
  const a=parseWall($('#beginSlot').value)
  if(Number.isFinite(a))$('#endSlot').value=wallInput(a+m)
  checkPlan()
}
function removePart(){
  readPlan()
  const p=draftPlan
  p.list.splice(p.index,1);p.index=Math.max(0,p.index-1);drawPlan()
}
function checkPlan(){
  const p=draftPlan
  if(!readPlan()){
    $('#checks').innerHTML='<p class="warn">结束须晚于开始，每段最长 31 天。</p>'
    $('#planActions').innerHTML=''
    return false
  }
  const others=allEvents().filter(y=>y.id!==p.id),warnings=[]
  let internal=false
  const cutoff=p.due?parseWall(p.due):Infinity
  for(const [i,s] of p.list.entries()){
    if(s.b>cutoff)warnings.push('时段 '+(i+1)+' 超过任务截止时间')
    for(const y of others){
      const m=Schedule.overlap(y,s)
      if(m)warnings.push('时段 '+(i+1)+' 与「'+E(y.name)+'」重叠 '+m+' 分钟')
    }
    if(p.list.slice(0,i).some(y=>Schedule.overlap(y,s))){
      internal=true;warnings.push('同一任务的时段不能重叠，请调整时段 '+(i+1))
    }
  }
  const cur=p.list[p.index]
  let hints=''
  if(cur){
    const earliest=Math.max(cur.a,Math.ceil(wall(Date.now())/15)*15)
    p.tips=Schedule.suggest(others.concat(p.list.filter(y=>y!==cur)),earliest,cur.b-cur.a,cutoff)
    const {whole,split}=p.tips
    hints='<p><small>本段 '+dur(cur.b-cur.a)+' · 推荐未来 14 天内 09:00–18:00 的空档</small></p>'
    if(whole&&whole.a!==cur.a)hints+=B('改到 '+wallLabel(whole.a)+' 起','applyTip(false)','outline')
    if(split.length)hints+=B('拆为 '+split.length+' 段 · 从 '+wallLabel(split[0].a)+' 开始','applyTip(true)','outline')
    if(!whole&&!split.length)hints+='<small>截止前或推荐范围内无足够空档</small>'
  }
  $('#checks').innerHTML=warnings.map(w=>'<p class="warn">'+w+'</p>').join('')+hints+
    (p.due&&p.lead>=0?'<p><small>提前提醒后，到期再提醒。桌面通知需要本地服务保持运行。</small></p>':'')
  $('#planActions').innerHTML=(p.list.length?B('全部移回待排','clearSlots()','outline'):'')+
    (internal?'':B(warnings.length?'保留冲突并保存':'保存排期','savePlan()','primary'))
  if(warnings.length)LoopFX.play($('#checks'),'error')
  return !internal
}
function clearSlots(){readPlan();draftPlan.list=[];draftPlan.index=0;drawPlan()}
function applyTip(split){
  const p=draftPlan
  p.list.splice(p.index,1,...(split?p.tips.split:[p.tips.whole]));drawPlan()
}
function savePlan(){
  if(!checkPlan())return
  const {id,list,due,lead,desktop}=draftPlan,x=tasks[id]
  const stamp=due?new Date(due).getTime():null
  if(stamp!==x.due||lead!==x.lead)delete x.ack
  x.estimate??=x.len
  x.slots=list.sort((a,b)=>a.a-b.a)
  x.due=stamp;x.lead=stamp&&lead>=0?lead:null;x.desktop=!!(desktop&&x.lead!=null)
  const first=x.slots[0]
  x.d=first?Math.floor(first.a/1440)-epoch:0
  x.t=first?first.a%1440:null
  save('排期与提醒已保存')
}
function scheduleSummary(x){
  const list=Schedule.slots(x,epoch)
  return '<div class="agenda">'+(x.due?'<p class="'+(x.due<Date.now()&&x.done==null?'warn':'mut')+'">截止 '+E(stamp(x.due))+'</p>':'')+
    list.map((s,i)=>B(wallLabel(s.a)+' → '+wallLabel(s.b).slice(Math.floor(s.a/1440)===Math.floor(s.b/1440)?11:0),'plan('+x.id+',null,null,'+i+')','mut','calendar')).join('')+'</div>'
}
function openDay(n){focusDay=n;mode='日';render()}
function setMode(v){mode=v;render()}
function shiftPeriod(dir){
  if(!dir)focusDay=dayNumber(Date.now())
  else if(mode==='月'){
    const d=new Date(focusDay*dayMs)
    focusDay=Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+dir,1)/dayMs
  }else focusDay+=dir*(mode==='周'?7:1)
  render()
}
function dropEvent(event,n,firstHour){
  event.preventDefault()
  if(!dragSlot)return
  const minute=Math.max(0,Math.min(1425,firstHour*60+Math.floor((event.clientY-event.currentTarget.getBoundingClientRect().top)/15)*15))
  newPlan(dragSlot.id,n-epoch,minute,dragSlot.index)
  dragSlot=null
}
function dragAttrs(id,index=0){return ' draggable="true" ondragstart="dragSlot={id:'+id+',index:'+index+'}" ondragend="dragSlot=null" '}
function planner(){
  const current=dayNumber(Date.now())
  focusDay??=current
  const all=allEvents(),dateObj=new Date(focusDay*dayMs),month=dateObj.getUTCMonth()
  const first=mode==='月'?Date.UTC(dateObj.getUTCFullYear(),month,1)/dayMs:focusDay
  const from=mode==='日'?first:first-((first+3)%7+7)%7
  const count=mode==='月'?42:mode==='周'?7:1
  const label=mode==='月'?dateKey(first).slice(0,7):dateKey(from)+(count===7?' — '+dateKey(from+6):'')
  let head='<div class="bar">'+['日','周','月'].map(v=>B(v,"setMode('"+v+"')",mode===v?'current':'outline')).join('')+B('今天','shiftPeriod(0)','outline')+
    B('','shiftPeriod(-1)','outline','chevron-left')+'<b>'+label+'</b>'+B('','shiftPeriod(1)','outline','chevron-right')+
    B('忙碌时段','busyEditor(null,'+(focusDay-epoch)+')','push outline','calendar')+B('安排任务','pickSchedule('+focusDay+')','primary','calendar-plus')+'</div>'
  head+='<p class="mut">点击空白时段安排任务 · 拖动改期 · 每日超过 8 小时标橙 · 仅检查 Loop 内排期</p>'
  const pending=active().filter(x=>!Schedule.slots(x,epoch).length)
  if(pending.length)head+='<div class="bar pending">待排期 '+pending.map(x=>B(E(x.name),'plan('+x.id+','+(focusDay-epoch)+')','outline','grip-vertical').replace('<button','<button'+dragAttrs(x.id))).join('')+'</div>'
  const days=arr(count).map(i=>from+i)
  const title=n=>week[new Date(n*dayMs).getUTCDay()===0?6:new Date(n*dayMs).getUTCDay()-1]+' '+Number(dateKey(n).slice(-2))
  if(mode==='月')return head+'<div class="monthGrid">'+days.map(n=>{
    const list=Schedule.slices(all,n)
    const due=active().filter(x=>x.due&&dayNumber(x.due)===n)
    return '<div class="monthCell '+(new Date(n*dayMs).getUTCMonth()!==month?'outside':'')+'">'+B(title(n),'openDay('+n+')',n===current?'current':'')+
      (due.length?B(due.length+' 项截止','openDay('+n+')','warn'):'')+
      list.slice(0,3).map(s=>B(clock(s.t)+' '+E(s.name),'plan('+s.id+',null,null,'+s.index+')',clashes(s,all).length?'warn':'mut')).join('')+
      (list.length>3?B('另 '+(list.length-3)+' 项','openDay('+n+')'):'')+'</div>'
  }).join('')+'</div>'
  const daily=days.map(n=>Schedule.layout(Schedule.slices(all,n)))
  const firstHour=0
  const endHour=24
  const hours=endHour-firstHour
  requestAnimationFrame(()=>{
    const cal=$('.liveCal')
    if(cal)cal.scrollTop=Math.min(8,...daily.flat().map(s=>Math.floor(s.t/60)))*60
  })
  return head+'<div class="panel calendar liveCal" style="--days:'+count+'"><div></div>'+days.map((n,i)=>{
    const mins=daily[i].reduce((sum,s)=>sum+s.len,0)
    return '<div class="dayHead">'+B(title(n),'openDay('+n+')',n===current?'current':'')+'<small class="'+(mins>480?'warn':'')+'">'+dur(mins)+'</small>'+
      active().filter(x=>x.due&&dayNumber(x.due)===n).map(x=>B('截止 · '+E(x.name),'detail('+x.id+')','warn')).join('')+'</div>'
  }).join('')+'<div>'+arr(hours).map(i=>'<div class="time" style="height:60px">'+clock((firstHour+i)*60)+'</div>').join('')+'</div>'+
    days.map((n,i)=>'<div class="day" style="height:'+hours*60+'px" ondragover="event.preventDefault()" ondrop="dropEvent(event,'+n+','+firstHour+')" onclick="if(event.target===this)pickSchedule('+n+',Math.floor(event.offsetY/15)*15+'+firstHour*60+')">'+daily[i].map(s=>{
      const conflict=clashes(s,all).length>0
      const range=clock(s.t)+'–'+clock(s.t+s.len),hint=range+' '+s.name+(conflict?' · 冲突':'')
      return '<button '+dragAttrs(s.id,s.index)+'class="slot" style="top:'+(s.t-firstHour*60)+'px;height:'+Math.max(12,s.len)+'px;--c:'+(conflict?'#be4028':colors[s.c])+';left:'+s.lane*100/s.width+'%;width:calc('+100/s.width+'% - 2px)" onclick="plan('+s.id+',null,null,'+s.index+')" title="'+E(hint)+'"><span class="slotClock">'+(s.width>1&&count>1?clock(s.t):range)+'</span><span class="slotName">'+E(s.name)+'</span></button>'
    }).join('')+'</div>').join('')+'</div>'
}
function pickSchedule(n,t=540){
  modal(dateKey(n)+' · '+clock(t),'<small>选择已有任务追加时段</small>'+active().map(x=>B(E(x.name),'newPlan('+x.id+','+(n-epoch)+','+t+',0,true)','event','plus')).join('')+bottom(B('忙碌时段','busyEditor(null,'+(n-epoch)+','+t+')','outline')+B('新建任务','create(null,'+(n-epoch)+')','primary')))
}

function alarmList(){
  return active().filter(x=>x.due).sort((a,b)=>a.due-b.due)
}
function dueText(x){
  const delta=Math.ceil(Math.abs(Date.now()-x.due)/minuteMs)
  return (x.due<=Date.now()?'逾期 ':'还有 ')+(delta>=1440?Math.floor(delta/1440)+' 天':dur(delta))
}
function rollDay(){
  const current=new Date(),delta=dayNumber(current)-epoch
  if(!delta||pendingWrite||dlg.open||!$('#dueBar'))return
  for(const list of [tasks,lastSaved])for(const x of list){
    x.d-=delta
    if(x.done!=null)x.done-=delta
  }
  epoch+=delta
  now.setTime(current.getTime())
  start=-((now.getDay()+6)%7)
  day=0
  if(focusDay===epoch-delta)focusDay=epoch
  render()
}
function updateReminders(){
  if(!$('#dueBar'))return
  const list=alarmList(),fired=list.filter(x=>Schedule.alarm(x,Date.now()))
  $('#bell').textContent=fired.length||''
  const x=fired[0]
  const html=x?B(E(x.name)+' · '+dueText(x)+(fired.length>1?' 等 '+fired.length+' 项':''),'reminderCenter()','warn','bell-ring'):''
  if($('#dueBar').dataset.content!==html){
    $('#dueBar').dataset.content=html;$('#dueBar').innerHTML=html;lucide.createIcons()
  }
}
function reminderCenter(){
  const now=Date.now()
  modal('截止与提醒', '<small>提前提醒和到期提醒可分别确认。已完成、暂停和回收站任务不再提醒。</small>'+
    (alarmList().map(x=>{
      const event=Schedule.alarm(x,now)
      return '<div class="row"><button class="title" onclick="plan('+x.id+')">'+E(x.name)+'<br><small>'+wallLabel(wall(x.due))+'</small></button><span class="'+(event?'warn':'mut')+'">'+dueText(x)+'</span>'+(event?B('知道了','acknowledge('+x.id+','+event.at+')','outline'):'')+'</div>'
    }).join('')||empty))
}
function acknowledge(id,at){tasks[id].ack=at;save('已确认本次提醒')}
function mountReminders(){
  $('header').insertAdjacentHTML('beforeend',B('<b id="bell"></b>','reminderCenter()','mut','bell').replace('<button','<button title="截止与提醒" aria-label="截止与提醒"'))
  $('header').insertAdjacentHTML('afterend','<div id="dueBar"></div>')
  updateReminders()
}
setInterval(()=>{rollDay();updateReminders()},10000)

function localConflicts(x,t,d,len){
  const all=allEvents()
  if(x.index!=null)return clashes(x,all)
  if(x.slots&&x.t===t&&x.d===d&&x.len===len)return all.filter(s=>s.id===x.id).flatMap(s=>clashes(s,all))
  if(t==null)return []
  const a=(epoch+d)*1440+t
  return all.filter(y=>y.id!==x.id&&Schedule.overlap({a,b:a+len},y))
}
function busyEditor(id,d,t){
  const x=tasks[id],old=x?.slots?.[0]
  const a=d==null?old.a:(epoch+d)*1440+(t??540)
  modal('忙碌时段','<label>名称</label>'+input('busyName',x?.name||'会议')+
    '<label>开始</label><input type="datetime-local" id="busyFrom" value="'+wallInput(a)+'"><label>结束</label><input type="datetime-local" id="busyTo" value="'+wallInput(a+(old?old.b-old.a:60))+'">'+
    '<p class="mut">仅占用日历时间，不创建目录，不计入工时。</p><div id="busyActions"></div>')
  const check=()=>{
    const a=parseWall($('#busyFrom').value),b=parseWall($('#busyTo').value)
    const valid=a<b&&b-a<=31*1440
    const overlaps=allEvents().filter(y=>y.id!==id&&Schedule.overlap({a,b},y))
    $('#busyActions').innerHTML=(valid?overlaps.map(y=>'<p class="warn">与「'+E(y.name)+'」重叠 '+Schedule.overlap({a,b},y)+' 分钟</p>').join(''):'<p class="warn">结束须晚于开始，每段最长 31 天</p>')+
      bottom((x?B('取消占用','clearBusy('+id+')','outline'):'')+(valid?B(overlaps.length?'保留冲突并保存':'保存忙碌时段','storeBusy('+id+','+a+','+b+')','primary'):''))
  }
  $('#busyFrom').onchange=check;$('#busyTo').onchange=check;check()
}
function storeBusy(id,a,b){
  const x={id:id??tasks.length,name:$('#busyName').value.trim()||'忙碌',busy:true,c:2,d:Math.floor(a/1440)-epoch,t:a%1440,len:b-a,slots:[{a,b}]}
  tasks[x.id]=x
  save('已保存忙碌时段')
}
function clearBusy(id){
  tasks[id].deleted=true
  save('已取消占用')
}
