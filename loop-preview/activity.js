let feedKind='全部',feedProject=-1,feedQuery='',feedFormat='',feedLimit=40
let readMarks={}
try{readMarks=JSON.parse(localStorage.getItem('loop-file-read-v1'))||{}}catch{}
const readBefore=Number(localStorage.getItem('loop-seen')||0)
function resetFeedFilters(){
  feedKind='全部';feedProject=-1;feedFormat='';feedQuery='';feedLimit=40
}
function showFeed(){go(7)}
function fileInfo(path){
  if(/\.(jpg|gif|png|svg|avif|webp|jpe?g)$/i.test(path))return ['图片','image']
  if(/\.(mp4|mov|webm|mkv|avi|m4v|wav|mp3|flac)$/i.test(path))return ['音视频','film']
  if(/\.(md|pdf|docx?|xlsx?|txt|markdown|pptx?|csv)$/i.test(path))return ['文档','file-text']
  if(/\.(ts|tsx|html?|css|js|mjs|jsx|py|json|vue|rs|go|c|cpp|java|xml)$/i.test(path))return ['代码','file-code-2']
  return ['其他','file']
}
const fileKey=(x,file)=>x.folder+'\n'+file
function activityRows(){
  const list=[]
  for(const x of workProjects()){
    const m=activity.items[x.folder]
    if(!m||m.error)continue
    const seen=new Set()
    for(const entry of [...(m.history||[]),...(m.recent||[])]){
      if(seen.has(entry.file))continue
      seen.add(entry.file)
      const [format,icon]=fileInfo(entry.file),key=fileKey(x,entry.file)
      list.push({...entry,x,icon,format,key,when:entry.seen||entry.time,
        type:entry.type||'最近',unread:entry.seen>Math.max(readBefore,readMarks[key]||0)})
    }
  }
  return list.sort((a,b)=>b.when-a.when)
}
function markRead(items){
  for(const r of items)if(r.unread)readMarks[r.key]=r.seen
  try{localStorage.setItem('loop-file-read-v1',JSON.stringify(readMarks))}catch{toast('已读状态仅在本次打开期间生效')}
  updateActivityUI(true)
}
function markAllRead(){markRead(activityRows());toast('已标记所有动态为已读')}
function activityPage(){
  const projects=workProjects().filter(x=>x.folder)
  return '<div class="deskZone"><div class="bar feedTabs">'+['全部','未读','新增','修改','移除'].map((s,i)=>
    B(s+(i===1?'<small id="unreadFiles"></small>':''),"feedKind='"+s+"';feedLimit=40;render()",feedKind===s?'current':'')).join('')+
    B('全部已读','markAllRead()','push outline','check-check')+B('立即扫描','rescan(this)','outline','refresh-cw')+'</div>'+
    '<div class="filterLine">'+I('search')+'<input type="search" placeholder="搜索项目、文件名或路径" id="feedQuery" value="'+E(feedQuery)+'" oninput="feedQuery=this.value;feedLimit=40;feedContent()">'+
    '<select id="feedProject" aria-label="按项目筛选" onchange="feedProject=+this.value;feedLimit=40;feedContent()"><option value="-1">全部项目</option>'+
    projects.map(x=>'<option value="'+x.id+'" '+(feedProject===x.id?'selected':'')+'>'+E(x.name)+'</option>').join('')+'</select>'+
    '<select id="feedFormat" aria-label="按文件类型筛选" onchange="feedFormat=this.value;feedLimit=40;feedContent()"><option value="">全部类型</option>'+
    ['图片','音视频','文档','代码','其他'].map(s=>'<option '+(feedFormat===s?'selected':'')+'>'+s+'</option>').join('')+'</select></div>'+
    '<div id="activityNotice"></div><div id="feed"></div></div>'
}
function rescan(button){run(async()=>{
  button.disabled=true
  try{
    await api('rescan',{})
    await refreshActivity()
    toast('已请求扫描，文件变化会自动显示')
    setTimeout(refreshActivity,700)
  }finally{button.disabled=false}
})}
function issues(){
  let html=activity.warning?'<p class="warn">'+E(activity.warning)+'</p>':''
  if(activity.found.length)html+='<div class="fileIssue">'+I('folder-plus')+'<span>发现 '+activity.found.length+' 个未关联目录</span>'+B('选择导入','imports(true)','push outline')+'</div>'
  for(const x of workProjects()){
    if(activity.items[x.folder]?.error)html+='<div class="fileIssue">'+I('folder-x')+'<span>'+E(x.name)+' · 目录已失联</span>'+B('重新关联','editTask('+x.id+')','push outline')+'</div>'
  }
  return html
}
function homeFileList(list,alerts){
  const note=alerts?B(I('folder-search')+'有目录需要处理'+I('chevron-right'),'showFeed()','folderNotice'):''
  return note+(list.slice(0,4).map(r=>'<button class="fileTeaser" data-id="'+r.x.id+'" data-file="'+E(r.file)+'" onclick="openTeaser(this)">'+
    I(r.icon)+'<span><strong>'+E(labelPath(r.file))+'</strong><small>'+E(r.x.name)+' · '+relativeTime(r.when)+'</small></span>'+
    (r.unread?'<i class="readDot" aria-label="未读"></i>':'')+(r.type==='移除'?'<small>已移除</small>':'')+'</button>').join('')||
    softEmpty('files','文件有变化时会显示在这里'))
}
function openTeaser(button){
  const row=activityRows().find(r=>r.x.id===+button.dataset.id&&r.file===button.dataset.file)
  if(!row)return
  markRead([row])
  if(row.type==='移除')return showFeed()
  browse(row.x.id,row.file)
}
function sizeLabel(size){
  if(size==null)return ''
  return size<1024?size+' B':size<1048576?Math.round(size/1024)+' KB':(size/1048576).toFixed(1)+' MB'
}
function fileRow(r){
  const {x,file,type,unread,icon,when}=r
  const featured=x.feature===file,removed=type==='移除'
  const badge='<span class="changeType type'+['新增','修改','移除'].indexOf(type)+'">'+type+'</span>'
  return '<article class="feedFile" data-id="'+x.id+'" data-file="'+E(file)+'">'+
    '<span class="fileSymbol">'+I(icon)+'</span><div class="feedName"><div class="flex">'+
    '<b title="'+E(file)+'">'+E(labelPath(file))+'</b>'+badge+(unread?'<i class="readDot" aria-label="未读"></i>':'')+'</div>'+
    '<div class="fileMeta">'+B(E(x.name),'detail('+x.id+')','projectName')+
    (file!==labelPath(file)?'<span title="'+E(file)+'">'+E(file.slice(0,-labelPath(file).length-1))+'</span>':'')+
    '<time title="'+E(stamp(when))+'">'+relativeTime(when)+'</time><span>'+sizeLabel(r.size)+'</span></div></div>'+
    '<div class="fileActions">'+(removed?'<small>文件已移除</small>'+folderButton(x):
      B('预览',"fileAction(this,'preview')",'outline','eye')+B(featured?'取消代表作':'设为代表作',"fileAction(this,'feature')",featured?'current':'','pin')+
      B('复用',"fileAction(this,'reuse')",'','copy')+iconBtn('folder-open','在文件夹中定位',"fileAction(this,'reveal')"))+
    (unread?iconBtn('check','标记已读',"fileAction(this,'read')"):'')+'</div></article>'
}
function feedContent(rows=activityRows()){
  if(!$('#feed'))return
  $('#unreadFiles').textContent=rows.filter(r=>r.unread).length||''
  const matches=rows.filter(r=>(feedKind==='全部'||(feedKind==='未读'?r.unread:r.type===feedKind))&&
    (feedProject<0||feedProject===r.x.id)&&(!feedFormat||feedFormat===r.format)&&
    (r.x.name+' '+r.file).toLowerCase().includes(feedQuery.trim().toLowerCase()))
  $('#activityNotice').innerHTML=issues()
  const sections=[]
  let last=null
  for(const row of matches.slice(0,feedLimit)){
    const day=dayNumber(row.when)
    if(day!==last){
      const label=day===epoch?'今天':day===epoch-1?'昨天':dateKey(day)
      sections.push('<h2 class="feedDay">'+label+'</h2>');last=day
    }
    sections.push(fileRow(row))
  }
  $('#feed').innerHTML=sections.join('')+(matches.length>feedLimit?B('显示更多','feedLimit+=40;feedContent()','outline moreFiles'):'')||
    softEmpty('folder-check',feedKind==='未读'?'动态已全部读完':'暂时没有匹配的文件')
  lucide.createIcons();LoopFX.mark($('#feed'))
}
let priorFeed='',lastHomeMinute=0
function updateActivityUI(force=false){
  const badge=$('#badge')
  if(!badge)return
  const list=activityRows(),missing=workProjects().filter(x=>activity.items[x.folder]?.error).length
  const alerts=activity.found.length+missing
  const unread=list.filter(r=>r.unread).length+alerts
  badge.textContent=unread>99?'99+':unread||''
  const minute=Math.floor(Date.now()/60000)
  const signature=JSON.stringify([activity.revision,activity.found,activity.warning,missing,list.map(r=>[r.key,r.when,r.unread,r.type])])
  const changed=force||priorFeed!==signature||minute!==lastHomeMinute
  if($('#homeFiles')&&(changed||!$('#homeFiles').hasChildNodes())){
    $('#homeFiles').innerHTML=homeFileList(list,alerts||activity.warning)
    if(changed&&$('#continueWork')&&!$('#continueWork').contains(document.activeElement))$('#continueWork').innerHTML=homeRows()
    lucide.createIcons();LoopFX.mark($('#continueWork'))
  }
  if($('#homeNotice')){
    $('#homeNotice').innerHTML=alerts?B('有 '+alerts+' 个目录需要处理','showFeed()','folderNotice','folder-search'):''
    lucide.createIcons()
  }
  if($('#feed')&&(changed||!$('#feed').hasChildNodes()))feedContent(list)
  priorFeed=signature;lastHomeMinute=minute
}
function fileAction(button,action){run(async()=>{
  const el=button.closest('[data-file]')
  const row=activityRows().find(r=>r.x.id===+el.dataset.id&&r.file===el.dataset.file)
  if(!row)return
  const {x,file}=row
  if(action==='read')return markRead([row])
  if(action==='preview'){markRead([row]);return browse(x.id,file)}
  if(action==='reveal'){
    await api('reveal',{folder:x.folder,rel:file})
    markRead([row]);return toast('已请求在文件资源管理器中定位')
  }
  if(action==='feature'&&x.feature===file)return setFeature(x,null)
  const files=await api('catalog',{folder:x.folder})
  if(tasks[x.id]!==x)return
  if(!files.some(f=>f.rel===file))throw Error('文件已移除或不可用，请重新扫描')
  markRead([row])
  if(action==='feature')return setFeature(x,file)
  create(x.id)
  $('#reuseList').dataset.pick=file
})}
