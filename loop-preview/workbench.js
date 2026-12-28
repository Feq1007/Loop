// Local workspace pages. The original numeric routes still drive the calendar and gallery.
const deskNames=['工作台','日历','成果库','工时统计','灵感箱','项目','工具中心','文件动态','设置']
const deskRoutes=['home','calendar','results','time','ideas','projects','tools','activity','settings']
const deskIcons=['panels-top-left','calendar-days','layers','chart-no-axes-column','inbox','folder-closed','boxes','activity','settings']
const loopLogo='<svg viewBox="0 0 36 36" aria-hidden="true"><path d="M18 18C6 -4 -4 27 10 26C18 26 20 9 27 10C40 11 31 40 18 18Z" stroke="#df582c" stroke-width="5" fill="none" transform="rotate(-24 18 18)"/></svg>'
const iconBtn=(icon,label,action,cls='')=>B('',action,'iconBtn '+cls,icon).replace('<button','<button aria-label="'+E(label)+'"')
const escapeButton=(b,label)=>b.replace('<button','<button aria-label="'+E(label)+'"')
const heading=(name,action='')=>'<h2 class="sectionHead">'+name+action+'</h2>'
const linkBtn=(name,action,icon='chevron-right')=>B(name+I(icon),action,'sectionLink')
const softEmpty=(icon,text)=>'<div class="quietEmpty">'+I(icon)+'<span>'+text+'</span></div>'
let projectQuery='',projectTag='',projectState='全部'
const workProjects=()=>tasks.filter(x=>!x.idea&&!x.busy&&!x.deleted)
const labelCategory=x=>x.c==null?'未分类':cats[x.c]
function readRoute(){
  const [route,arg]=location.hash.slice(1).split('/')
  const i=deskRoutes.indexOf(route)
  return [i<0?0:i,/^\d+$/.test(arg||'')?+arg:-1]
}
function startWorkbench(){
  if(localStorage.getItem('loop-narrow-nav')==='1')document.body.classList.add('narrowNav')
  const quick=location.hash==='#capture'
  navigate(...readRoute(),false)
  if(quick)captureShortcut()
  else resumeCheck()
  window.addEventListener('popstate',()=>{
    if(location.hash!=='#capture')navigate(...readRoute(),false)
  })
}
function navigate(i,f=-1,push=true){
  if(dlg.getAttribute('aria-busy')==='true'&&dlg.open)return
  if(i===8&&(f<0||f>=settingsTabs.length))f=0
  if(i===5||i===2){if(f>=cats.length)f=-1}
  if(i===6){
    if(f<0||!tasks[f]?.folder||tasks[f].deleted)f=-1
    toolTask=f<0?null:f
    resetToolView()
  }
  if(i===5){projectState='全部';projectQuery='';projectTag=''}
  if(i===2)starred=false
  if(i===7)resetFeedFilters()
  if((i!==8||f!==1)&&!templateDraft)resetTemplateView()
  if(i===8&&f===2)importPaths=[]
  const hash='#'+deskRoutes[i]+(f>=0?'/'+f:'')
  if(push&&location.hash!==hash)history.pushState(null,'',hash)
  settingsDirty=!!(i===8&&f===1&&templateDraft)
  page=i;filter=f;q='';offset=0;day=0
  dlg.close()
  render()
  window.scrollTo(0,0)
  $('#idea')?.focus({preventScroll:true})
}
function toggleNav(){
  const narrow=document.body.classList.toggle('narrowNav')
  localStorage.setItem('loop-narrow-nav',narrow?'1':'0')
  $('#toggleNav').setAttribute('aria-expanded',String(!narrow))
  $('#toggleNav').setAttribute('aria-label',narrow?'展开侧栏':'收起侧栏')
}
function navButton(i,cls=''){
  const count=i===4?'<b id="ideaCount">'+(ideas().length||'')+'</b>':i===7?'<b id="badge"></b>':''
  return escapeButton(B('<span>'+deskNames[i]+'</span>'+count,'go('+i+')','navItem '+cls+(page===i&&(i!==5||filter<0)?' current':''),deskIcons[i]),deskNames[i])
}
function renderNav(){
  const narrow=document.body.classList.contains('narrowNav')
  $('aside').innerHTML='<div class="brand">'+loopLogo+'<span>Loop</span>'+
    '<button id="toggleNav" aria-label="'+(narrow?'展开侧栏':'收起侧栏')+'" aria-expanded="'+!narrow+'" onclick="toggleNav()">'+I('panel-left')+'</button></div>'+
    B('<span>搜索</span><kbd>Ctrl K</kbd>','search()','sideSearch','search')+
    '<nav aria-label="主导航">'+[0,4,5,1,2].map(i=>navButton(i,'mainTab')).join('')+
    '<div class="sideExtra">'+navButton(7)+navButton(6)+'</div></nav>'+
    '<section class="navFolders"><div>项目目录'+iconBtn('plus','新增一级目录','newCategory()')+'</div>'+
    cats.map((s,i)=>B('<span>'+E(s)+'</span>','go(5,'+i+')','folderNav'+(page===5&&filter===i?' current':''),'folder')).join('')+'</section>'+
    '<div class="sideBottom">'+navButton(3)+navButton(8)+'</div>'
}
function menuToggle(){
  const menu=$('#moreNav')
  menu.hidden=!menu.hidden
  $('#moreBtn').setAttribute('aria-expanded',String(!menu.hidden))
  if(!menu.hidden)LoopFX.play(menu,'panel')
}
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&$('#moreNav')&&!$('#moreNav').hidden){menuToggle();$('#moreBtn').focus()}
})
function openRoot(){run(async()=>{await api('explore-root',{});toast('已请求打开工作根目录')})}
function renderWorkbench(focusIdea){
  renderNav()
  const main=$('main')
  main.dataset.screen=deskRoutes[page]
  const fresh=page===0&&!workProjects().length&&!tasks.some(x=>x.busy&&!x.deleted)
  main.classList.toggle('fresh',fresh)
  const title=page===5&&filter>=0?E(cats[filter]):deskNames[page]
  const extra=page===0&&!fresh?fmt(0)+'　星期'+week[-start]:''
  const rootLabel=page===0||page===5?B('<span>'+E(localLoop.root.length>30?labelPath(localLoop.root):localLoop.root)+'</span>','openRoot()','rootLabel','folder-open').replace('<button','<button title="'+E(localLoop.root)+'"'):''
  const more='<nav hidden id="moreNav" aria-label="更多功能">'+[7,6,3,8].map(i=>B(deskNames[i],'go('+i+')',page===i?'current':'',deskIcons[i])).join('')+'</nav>'
  const head='<header><h1>'+title+'</h1><span class="headerDate">'+extra+'</span><span class="push"></span>'+
    rootLabel+iconBtn('search','搜索','search()','phoneSearch')+
    '<button aria-label="更多功能" id="moreBtn" aria-expanded="false" aria-controls="moreNav" onclick="menuToggle()">'+I('menu')+'</button></header>'+more
  const screens=[workbenchHome,calendar,library,stats,inbox,projectPage,toolsPage,activityPage,settingsPage]
  main.innerHTML=head+screens[page](fresh)
  mountCapture(focusIdea)
  mountClock()
  mountReminders()
  if(page===5)drawProjects()
  if(page===6)mountTools()
  if(page===8)mountSettings()
  updateActivityUI()
  lucide.createIcons()
  LoopFX.painted()
}
function relativeTime(value){
  if(!value)return ''
  const m=Math.floor((Date.now()-value)/60000)
  if(m<1)return '刚刚'
  if(m<60)return m+' 分钟前'
  if(m<1440)return Math.floor(m/60)+' 小时前'
  const d=new Date(value)
  return (d.getMonth()+1)+' 月 '+d.getDate()+' 日'
}
function projectImage(x){
  const icons=['code-xml','pen-tool','clapperboard','book-open-text']
  const index=/视频|剪辑|影视/.test(cats[x.c])?2:x.c
  return '<span class="projectIcon code'+(index%5)+'">'+I(icons[index]||'folder-open')+'</span>'
}
function recentChange(x){
  const info=activity.items[x.folder]
  return Math.max(info?.history?.[0]?.seen||0,info?.recent?.[0]?.time||0,x.openedAt||0,x.createdAt||0)
}
function sortProjects(a,b){
  return Number(b.started!=null)-Number(a.started!=null)||recentChange(b)-recentChange(a)||b.id-a.id
}
function projectLaunch(x,detail=false){
  const tool=toolById(x.toolId),missing=activity.items[x.folder]?.error
  const toolLabel=tool?.name.replace(/^Visual Studio Code$/i,'VS Code')
  return x.folder&&!missing?'<div class="launchPair">'+(tool?.ready?
    B((tool.mode==='app'?'启动 ':'用 ')+E(toolLabel)+(tool.mode==='app'?'':' 打开'),'event.stopPropagation();quickLaunch('+x.id+')','launchMain').replace('<button','<button title="'+E(tool.name)+'"')+
    iconBtn('chevron-down','更换工具','event.stopPropagation();toolCenter('+x.id+')'):
    B((detail?'用工具打开':'选择工具')+I('chevron-down'),'event.stopPropagation();toolCenter('+x.id+')','chooseTool'))+'</div>':''
}
function projectRow(x,full=false){
  const missing=activity.items[x.folder]?.error
  const status=missing?'目录失联':x.paused?'已暂停':x.done!=null?'已归档':x.started!=null?'计时中':relativeTime(recentChange(x))||'进行中'
  const tags=tagBadges(x.tags,full?3:1)
  const info='<div class="projectText"><strong>'+E(x.name)+'</strong><div class="projectMeta">'+
    '<span>'+E(labelCategory(x))+'</span><i>·</i><span class="'+(missing?'lost':x.started!=null?'onAir':'')+'">'+status+'</span>'+tags+'</div></div>'
  const launch=projectLaunch(x)
  const live=x.done==null&&!x.paused
  const planBtn=full&&live?B((x.t==null?'待排期':fmt(x.d)+' '+clock(x.t)),'event.stopPropagation();plan('+x.id+')','time',conf(x,x.t).length?'triangle-alert':'calendar-days'):''
  return '<div class="row projectRow" data-project="'+x.id+'" onclick="detail('+x.id+')">'+projectImage(x)+info+
    '<div class="projectActions">'+planBtn+(missing?B('重新关联','event.stopPropagation();editTask('+x.id+')','outline'):launch+folderButton(x))+
    (live?timeButton(x):'')+iconBtn('ellipsis','项目详情','event.stopPropagation();detail('+x.id+')')+'</div></div>'
}
function projectPage(){
  const tags=allTags(workProjects().filter(x=>filter<0||x.c===filter))
  return '<div class="deskZone"><div class="bar projectFilters">'+
    ['进行中','计时中','已归档','已暂停','全部'].map(s=>B(s,"projectState='"+s+"';render()",s===projectState?'current':'')).join('')+
    B('新建项目','newInFolder()','primary push','plus')+'</div>'+
    '<div class="filterLine">'+I('search')+'<input id="projectQuery" placeholder="搜索项目名称、目录或标签" value="'+E(projectQuery)+'" oninput="projectQuery=this.value;drawProjects()">'+
    '<select aria-label="按目录筛选" onchange="go(5,+this.value-1)">'+options(['全部目录',...cats.map(E)],filter+1)+'</select>'+
    '<select aria-label="按标签筛选" onchange="projectTag=this.value;drawProjects()"><option value="">全部标签</option>'+
    tags.map(t=>'<option '+(t===projectTag?'selected ':'')+'value="'+E(t)+'">'+E(t)+'</option>').join('')+'</select></div>'+
    '<div class="projectList" id="projects"></div></div>'
}
function newInFolder(){
  create()
  if(filter<0)return
  const idx=presets().findIndex(t=>t.c===filter)
  if(idx>=0)$('#cc').value=idx
  $('#taskCategory').value=filter
  $('#taskCategory').onchange()
}
function drawProjects(){
  const list=workProjects().filter(x=>(filter<0||x.c===filter)&&(!projectTag||(x.tags||[]).includes(projectTag))&&match(x,projectQuery)&&
    (projectState==='全部'||(projectState==='计时中'?x.started!=null:projectState==='进行中'?x.done==null&&!x.paused:projectState==='已暂停'?x.paused:x.done!=null)))
    .sort(sortProjects)
  $('#projects').innerHTML=list.map(x=>projectRow(x,true)).join('')||softEmpty('folder-search',projectQuery||projectTag?'没有匹配的项目':'此处还没有项目')
  lucide.createIcons();LoopFX.mark($('#projects'))
}

function agendaToday(){
  const events=calendarDay(epoch),all=allEvents()
  const pair=events.find(s=>clashes(s,all).length)
  const collision=pair?Schedule.overlap(pair,clashes(pair,all)[0]):0
  return heading('今日日程',linkBtn('日历','go(1)'))+
    (events.slice(0,4).map(ev=>'<button class="agendaItem" onclick="plan('+ev.id+',null,null,'+ev.index+')">'+
      '<time>'+clock(ev.t)+'</time><span style="--c:'+colors[ev.c]+'"><b>'+E(ev.name)+'</b><small>至 '+clock(ev.t+ev.len)+'</small></span></button>').join('')||
      B('今天还没有安排'+I('arrow-up-right'),'go(1)','quietLink'))+
    (collision?B('<b>'+I('triangle-alert')+' 两项安排重叠 '+collision+' 分钟</b><span>查看可用时间 →</span>',
      'plan('+pair.id+',null,null,'+pair.index+')','conflictBox'):'')
}
function homeRows(){
  const list=active().sort(sortProjects)
  return list.length?list.slice(0,5).map(x=>projectRow(x)).join(''):softEmpty('check-check','进行中的项目会显示在这里')
}
function workbenchHome(fresh){
  if(fresh)return '<div class="intro"><div class="smallbrand">灵感箱</div><h2>有什么新想法？</h2>'+
    '<p>写完按回车，就存进灵感箱。</p>'+folderArt()+'</div>'+ideaComposer()+recentIdea()+
    '<div class="under">'+I('folder-closed')+'记录灵感不会创建文件夹'+(sceneList().length?linkBtn('找点灵感','showScenes()','sparkles'):'')+'</div><div id="homeNotice"></div>'
  const latest=resultsList().slice(0,3)
  return ideaComposer()+recentIdea()+'<div class="deskZone deskColumns"><div class="workspaceColumn">'+
    heading('继续工作',iconBtn('plus','新建项目','newTaskFromDraft()','newProject')+linkBtn('全部项目','go(5)'))+
    '<div id="continueWork">'+homeRows()+'</div>'+
    (latest.length?'<div class="recentGallery">'+heading('最近成果',linkBtn('成果库','go(2)'))+realCards(latest)+'</div>':'')+
    '</div><div class="dayColumn"><section>'+agendaToday()+'</section><section class="dailyFiles">'+
    heading('文件动态',linkBtn('全部','showFeed()'))+'<div id="homeFiles"></div></section></div></div>'
}

function folderArt(){return `<div class="still" aria-hidden="true">
<div class="folderback"></div>
<div class="note"><div class="bar"><b>目标.md</b>${I('file-text')}</div><div class="written"></div><div class="written"></div><div class="written"></div></div>
<div class="postcard"><svg viewBox="0 0 202 140"><defs><linearGradient id="sky" x1="0" x2=".3" y1=".2" y2="1"><stop stop-color="#f6dcc0"/><stop offset="1" stop-color="#ffa97d"/></linearGradient></defs><rect width="202" height="140" fill="url(#sky)"/><circle cx="131" cy="45" r="23" fill="#fc652b"/>
<path d="M0 85L24 80 69 60 85 64 105 57 117 61 145 51 153 57 168 46 182 50 203 39 V141H0Z" fill="#de8757"/>
<path d="M0 82L31 68 53 75 70 70 87 74 112 69 132 72 145 67 154 70 179 63 204 54 V141H0Z" fill="#bf633c"/>
<path d="M0 98 L38 82 66 87 101 100 131 90 174 73 203 65V142H0Z" fill="#486454"/>
<path d="M0 81Q53 104 92 106T206 77V141H0Z" fill="#1f4439"/>
<g fill="#213e32">${Array.from({length:39},(_,j)=>{let x=126+j*2,y=104-j*.64;return `<path d="M${x} ${y}l2 -${4+(j*7%13)} 2 ${6+(j*7%13)}Z"/>`}).join('')}</g>
<path d="M53 35q5-2 9 3 2-6 8-7M74 23q3-1 6 2 2-4 6-4M87 37q2-2 5 0 1-3 4-3" fill="none" stroke="#78573e" stroke-width="1.35"/></svg></div>
<div class="folderface"><span>${loopLogo}</span><i>LOOP　/　01</i></div>
</div>`}
