let period='本周',periodOffset=0,categoryFilter=-1
const running=()=>tasks.find(x=>x.started!=null)
function duration(ms){
  const sec=Math.floor(ms/1000),m=Math.floor(sec/60)
  return m>=60?Math.floor(m/60)+'h '+m%60+'m':m?m+'m '+sec%60+'s':sec+'s'
}
function digital(ms){
  return [Math.floor(ms/3600000),Math.floor(ms/minuteMs)%60,Math.floor(ms/1000)%60].map(n=>String(n).padStart(2,'0')).join(':')
}
function tickClock(){
  const at=Date.now()
  for(const el of document.querySelectorAll('[data-elapsed]')){
    const x=tasks[+el.dataset.elapsed]
    if(x){const value=digital(el.hasAttribute('data-session')?Math.max(0,at-x.started):elapsed(x,at));if(value!==el.textContent){el.textContent=value;if(el.hasAttribute('data-session'))LoopFX.play(el,'clock')}}
  }
  if(page===3&&$('#timeReport')&&(running()||$('#timeReport').dataset.day!==String(dayNumber(at)))){
    const next=document.createElement('template')
    next.innerHTML=reportBody(at)
    syncReport($('#timeReport'),next.content.firstElementChild)
  }
}
const counter=(x,session=false)=>'<b data-elapsed="'+x.id+'" '+(session?'data-session':'')+'>'+digital(session?Math.max(0,Date.now()-x.started):elapsed(x))+'</b>'
function mountClock(){
  const x=running()
  if(x)$('header').insertAdjacentHTML('afterend','<div class="clockbar flex"><span class="dot" style="--c:#ffb476"></span><button class="title" onclick="detail('+x.id+')">'+E(x.name)+'</button>'+counter(x,true)+B('暂停计时','toggleClock('+x.id+')','','pause')+B('完成','finish('+x.id+')','','check')+'</div>')
}
function timeButton(x){
  const on=x.started!=null
  return B('','event.stopPropagation();toggleClock('+x.id+')',on?'current':'mut',on?'pause':'play').replace('<button','<button title="'+(on?'暂停计时':'开始计时')+'" aria-label="'+(on?'暂停计时':'开始计时')+'"')
}
function timerPanel(x){
  const label=x.started!=null?'暂停计时':elapsed(x)?'继续计时':'开始计时'
  return '<div class="taskClock flex"><div><small>累计工时</small><br>'+counter(x)+'</div>'+
    B('工时记录','timeLog('+x.id+')','push','history')+
    (x.done==null&&!x.paused?B(label,'toggleClock('+x.id+')','primary',x.started!=null?'pause':'play'):'')+'</div>'
}
async function toggleClock(id){
  const x=tasks[id],old=running()
  if(!x||x.paused||x.deleted||x.idea||x.done!=null||pendingWrite)return
  if(old&&old!==x&&!await LoopFX.confirm('暂停「'+old.name+'」并开始「'+x.name+'」的计时？'))return
  switchClock(tasks,id,Date.now())
  save(x.started!=null?'开始计时 · 关闭页面后仍会累计':'计时已暂停')
}
function timeLog(id){
  const x=tasks[id]
  modal('工时记录 · '+E(x.name),timerPanel(x)+
    (x.started!=null?'<p class="warn">'+stamp(x.started)+' 开始 · 计时中，暂停后可修改</p>':'')+
    ((x.logs||[]).map((l,i)=>'<div class="row"><div class="title"><small>'+(l.day==null?'计时':l.legacy?'历史记录':'补录')+'</small><br>'+(l.day==null?stamp(l.start)+' — '+stamp(l.end):dateKey(l.day))+'</div><b>'+duration(amount(l))+'</b>'+B('修改','editTime('+id+','+i+')','mut')+'</div>').reverse().join('')||empty)+
    bottom(B('补录工时','editTime('+id+')','primary','plus')))
}
function localDateTime(ms){
  return new Date(ms-new Date(ms).getTimezoneOffset()*minuteMs).toISOString().slice(0,23)
}
function editTime(id,index=-1){
  const x=tasks[id],l=x.logs?.[index],at=Date.now()
  modal(index<0?'补录工时':'修改记录','<p>'+E(x.name)+'</p>'+
    (l?.start!=null?'<label>开始</label><input type="datetime-local" step="0.001" id="ts" value="'+localDateTime(l.start)+'"><label>结束</label><input type="datetime-local" step="0.001" id="te" value="'+localDateTime(l.end)+'">':
    '<label>工作日期</label><input id="workDate" type="date" max="'+dateKey(dayNumber(at))+'" value="'+dateKey(l?.day??dayNumber(at))+'"><label>实记分钟数</label><input id="workMinutes" type="number" min="1" max="1440" required value="'+(l?l.ms/minuteMs:30)+'"><p><small>按当天总量补录，不占用日历时段。请避免重复记录。</small></p>')+
    bottom((index>=0?B('删除记录','writeTime('+id+','+index+',true)','warn'):'')+B('保存工时','writeTime('+id+','+index+')','primary')))
}
async function writeTime(id,i,remove=false){
  const x=tasks[id],at=Date.now()
  const list=x.logs??=[]
  let item
  if(remove){
    if(!await LoopFX.confirm('删除这条工时记录？'))return
  }else if($('#ts')){
    const start=+new Date($('#ts').value),end=+new Date($('#te').value)
    if(!(start<end&&end<=at))return errorBox(Error('时间无效，结束时间须晚于开始且不能在未来'))
    if(tasks.some(y=>!y.deleted&&intervals(y,at).some((l,j)=>l.start!=null&&!(x===y&&j===i)&&start<l.end&&end>l.start)))return errorBox(Error('与其他计时记录重叠'))
    item={start,end}
  }else{
    const day=Date.parse($('#workDate').value)/dayMs
    if(!Number.isInteger(day)||day>dayNumber(at)||!$('#workMinutes').checkValidity())return errorBox(Error('请选择今天或更早的日期，并填写 1 至 1440 分钟'))
    item={day,ms:+$('#workMinutes').value*minuteMs}
  }
  if(remove)list.splice(i,1)
  else if(i<0)list.push(item)
  else list[i]=item
  if(await save('工时已更新'))timeLog(id)
}
function completeDialog(id){
  const x=tasks[id]
  modal('完成并归档','<p>'+E(x.name)+'</p><p>预估 '+dur((x.estimate??x.len))+' · 已记录 '+counter(x)+'</p>'+
    (x.started!=null?'<small>确认归档时结束本次计时。</small>':'')+
    '<label>额外补录今天的工时（分钟，可留空）</label><input type="number" id="minutes" min="0" max="1440" placeholder="未记录的部分才需要填写">'+bottom(B('归档到成果库','finishTimed('+id+')','primary','archive')))
}
function finishTimed(id){
  const x=tasks[id],m=$('#minutes'),at=Date.now()
  if(!m.reportValidity())return
  stopClock(x,at)
  if(+m.value>0)(x.logs??=[]).push({day:dayNumber(at),ms:+m.value*minuteMs})
  x.done=dayNumber(at)-epoch
  save('已归档并更新工时')
}
function reportBounds(at){
  const d=new Date(at),day=dayNumber(at)
  if(period==='今天')return [day+periodOffset,day+periodOffset+1]
  if(period==='本周'){
    const first=day-(d.getDay()+6)%7+7*periodOffset
    return [first,first+7]
  }
  return [0,1].map(i=>Date.UTC(d.getFullYear(),d.getMonth()+periodOffset+i,1)/dayMs)
}
function timeReport(){
  return '<div class="bar">'+['今天','本周','本月'].map(s=>B(s,"period='"+s+"';periodOffset=0;render()",period===s?'current':'outline')).join('')+
    '<select class="push" aria-label="筛选分类" onchange="categoryFilter=+this.value-1;render()">'+options(['所有分类',...cats],categoryFilter+1)+'</select>'+
    B('上一期','periodOffset--;render()','outline','chevron-left')+(periodOffset<0?B('下一期','periodOffset++;render()','outline','chevron-right'):'')+'</div>'+reportBody(Date.now())
}
function reportBody(at){
  const [from,to]=reportBounds(at),daily=arr(to-from).map(()=>0),byCat=cats.map(()=>0)
  let total=0,finished=0,tracked=0,estimate=0,recorded=0
  const details=[]
  for(const x of tasks){
    if(x.idea||x.deleted||categoryFilter>=0&&x.c!==categoryFilter)continue
    const days=splitTime(x,from,to,at),ms=days.reduce((a,b)=>a+b,0)
    const closed=x.done!=null&&x.done+epoch>=from&&x.done+epoch<to
    if(!ms&&!closed&&x.started==null)continue
    if(!ms&&!closed&&!(dayNumber(at)>=from&&dayNumber(at)<to))continue
    const lifetime=elapsed(x,at),diff=lifetime-(x.estimate??x.len)*minuteMs
    if(closed){
      finished++
      if(lifetime){tracked++;recorded+=lifetime;estimate+=(x.estimate??x.len)*minuteMs}
    }
    byCat[x.c]+=ms;total+=ms
    days.forEach((v,i)=>daily[i]+=v)
    details.push({x,ms,lifetime,diff})
  }
  const variance=n=>n===0?'持平':(n>0?'超出 ':'节省 ')+duration(Math.abs(n))
  const max=Math.max(...daily,1)
  const peak=byCat.indexOf(Math.max(...byCat))
  const review=(total?'主要投入在'+cats[peak]+'，占 '+Math.round(100*byCat[peak]/total)+'%。':'')+
    (tracked?'本期完成且有记录的 '+tracked+' 项任务，合计预计 '+duration(estimate)+'，实际 '+duration(recorded)+'。':'')+
    (finished>tracked?'另有 '+(finished-tracked)+' 项已完成但未记录工时。':'')
  return '<div id="timeReport" data-day="'+dayNumber(at)+'"><p class="mut">'+dateKey(from)+(to-from>1?' — '+dateKey(to-1):'')+' · 按本地日期拆分跨天工时</p><div class="metrics">'+
    [['实际投入',duration(total)],['完成任务',finished+' 项'],['完成且有记录',tracked+' 项'],['完成任务偏差',tracked?variance(recorded-estimate):'暂无数据']].map(([s,v])=>'<section class="panel"><small>'+s+'</small><strong>'+v+'</strong></section>').join('')+
    '</div>'+(review?'<p class="reviewNote">'+review+'</p>':'')+'<div class="grid"><section class="panel"><h2>每日投入</h2><div class="daily">'+daily.map((v,i)=>'<div title="'+dateKey(from+i)+' · '+duration(v)+'"><small>'+(daily.length<=7&&v?duration(v):'')+'</small><i style="height:'+Math.max(2,v/max*125)+'px;opacity:'+(v?1:0.18)+'"></i><small>'+(daily.length<=7||i%5===0?dateKey(from+i).slice(-2):'')+'</small></div>').join('')+'</div></section>'+
    '<section class="panel"><h2>分类工时</h2>'+cats.map((s,i)=>'<div class="flex">'+s+'<small class="push">'+duration(byCat[i])+'</small></div><div class="track"><div style="--c:'+colors[i]+';width:'+byCat[i]/(total||1)*100+'%"></div></div>').join('')+'</section></div>'+
    '<section class="panel"><h2>任务明细 <small>点击查看或修正工时</small></h2><small>偏差只比较本期完成且有工时记录的任务，使用完整任务周期。未记录的任务不计入偏差。</small>'+
    (details.sort((a,b)=>b.ms-a.ms).map(({x,ms,lifetime,diff})=>'<button class="row timeRow" onclick="timeLog('+x.id+')"><span class="title">'+E(x.name)+'<br><small>预估 '+dur((x.estimate??x.len))+' · 累计 '+duration(lifetime)+(x.done!=null&&lifetime?' · '+variance(diff):'')+'</small></span>'+tag(x)+'<b>'+(lifetime?duration(ms):'未记录')+'</b></button>').join('')||empty)+'</section></div>'
}
function resumeCheck(){
  const x=running()
  if(!x)return
  modal('检测到未结束的计时','<p>'+E(x.name)+'</p><p>'+stamp(x.started)+' 开始 · '+counter(x,true)+'</p><small>关闭页面和休眠期间也会计入。暂停后可在工时记录中修正结束时间。</small>'+bottom(B('暂停并核对','reviewClock('+x.id+')','outline')+B('继续计时','dlg.close()','primary')))
}
async function reviewClock(id){
  stopClock(tasks[id],Date.now())
  if(await save('计时已暂停'))timeLog(id)
}
setInterval(tickClock,1000)

function syncReport(current,next){
  if(!current.isEqualNode(next)){
    if(current.nodeType===3){current.data=next.data;return}
    if(current.nodeName!==next.nodeName||current.getAttribute('onclick')!==next.getAttribute('onclick')){
      current.replaceWith(next.cloneNode(true));return
    }
    for(const a of next.attributes)if(current.getAttribute(a.name)!==a.value)current.setAttribute(a.name,a.value)
    for(let i=0;i<next.childNodes.length;i++){
      const child=next.childNodes[i]
      if(!current.childNodes[i])current.append(child.cloneNode(true))
      else if(current.childNodes[i].nodeType!==child.nodeType)current.childNodes[i].replaceWith(child.cloneNode(true))
      else syncReport(current.childNodes[i],child)
    }
    while(current.childNodes.length>next.childNodes.length)current.lastChild.remove()
  }
}
