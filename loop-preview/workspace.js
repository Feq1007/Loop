let activity={items:{},found:[]},lastSaved=[],pendingWrite=false,importPaths=[]
const rev=()=>localLoop.revision
const labelPath=p=>p.split(/[\\/]/).pop()
const stamp=t=>new Date(t).toLocaleString('zh-CN',{hour12:false})
function errorBox(e){
  if(!dlg.open)return toast(e.message)
  let box=$('#problem')
  if(!box){box=document.createElement('p');box.id='problem';box.className='warn';dlg.prepend(box)}
  box.textContent=e.message;box.setAttribute('role','alert');LoopFX.play(box,'error')
  lock(false)
}
async function run(action){
  try{await action()}catch(e){errorBox(e)}
}
function adopt(state){
  syncCategories(state.categories)
  localLoop.root=state.root
  localLoop.revision=state.revision
  tasks=state.tasks
  for(const x of tasks){x.d+=state.epoch-epoch;if(x.done!=null)x.done+=state.epoch-epoch;migrateTime(x,epoch)}
  lastSaved=structuredClone(tasks)
}
async function persistIdea(name){
  if(pendingWrite)return false
  pendingWrite=true
  const locked=document.querySelectorAll('aside,main > :not(.hero)')
  for(const el of locked)el.inert=true
  let result
  try{
    if(localLoop.capture!==2)throw Error('请关闭旧服务并重新运行 Start-Loop.cmd')
    result=await api('capture',{name,epoch,revision:rev()})
  }catch(e){
    errorBox(Error('未确认保存，输入已保留 · '+e.message))
    return false
  }finally{
    for(const el of locked)el.inert=false
    pendingWrite=false
  }
  if(result.state){
    // A second window wrote first. Reconcile the complete list, keeping the next draft.
    adopt(result.state)
    if(result.state.prefs)toolbox.prefs=result.state.prefs
    render()
  }else{
    localLoop.revision=result.revision
    const item={...result.item,d:0}
    tasks.push(item)
    lastSaved.push(structuredClone(item))
    showSavedIdea(item)
  }
  toast('已保存到灵感箱')
  return true
}
async function persist(msg){
  if(pendingWrite)return false
  pendingWrite=true
  document.body.inert=true
  try{
    for(const x of tasks)if(x.done!=null)x.actual=Math.round(elapsed(x)/minuteMs)
    const result=await api('save',{tasks,epoch,revision:rev()})
    localLoop.revision=result.revision
    lastSaved=structuredClone(tasks)
    dlg.close();render();toast(msg)
    refreshActivity()
    return true
  }catch(e){
    tasks=structuredClone(lastSaved)
    errorBox(Error('未保存 · '+e.message+'。如已建目录，可在文件动态中导入。'))
    return false
  }finally{document.body.inert=false;pendingWrite=false}
}
function workspaceNav(){
  $('aside hr').insertAdjacentHTML('afterend',B('新增一级目录','newCategory()','mut','folder-plus'))
  mountClock();mountReminders();centerNav()
  $('aside hr').insertAdjacentHTML('beforebegin',B('文件动态 <b id="badge"></b>','showFeed()','','activity')+B('导入项目','imports()','','folder-input')+B('暂停与回收站','bin()','','archive'))
  $('header').insertAdjacentHTML('afterend','<div id="updates"></div>')
  $('header').insertAdjacentHTML('beforeend',B('更多','workspaceMenu()','compact-menu','menu'))
  drawBadge()
}
function workspaceMenu(){
  modal('工作空间','<div class="bar">'+B('新增一级目录','newCategory()','outline')+B('动效图谱','LoopFX.lab()','outline')+B('工具中心','toolCenter()','outline')+B('任务模板','templateCenter()','outline')+B('文件动态','showFeed()','outline')+B('导入项目','imports()','outline')+B('暂停与回收站','bin()','outline')+B('设置与备份','settings()','outline')+'</div>')
}
function drawBadge(){
  if(!$('#badge'))return
  const missing=tasks.filter(x=>!x.deleted&&activity.items[x.folder]?.error).length
  const seen=Number(localStorage.getItem('loop-seen')||0)
  const changed=Object.values(activity.items).filter(m=>!m.error&&m.history?.[0]?.seen>seen).length
  const count=missing+activity.found.length+changed
  $('#badge').textContent=count||''
  const warning=activity.warning||(missing?missing+' 个目录需检查':'')
  $('#updates').innerHTML=page===0&&(warning||count)?B([warning,changed?changed+" 个项目有文件变化":"",activity.found.length?activity.found.length+' 个新目录待导入':''].filter(Boolean).map(E).join(' · ')+' →','showFeed()','warn','folder-search'):''
}
async function refreshActivity(){
  try{
    const next=await api('activity',{})
    updateThumbnails(activity,next)
    activity=next
    if(!pendingWrite&&activity.revision>rev()){
      if(dlg.open)activity.warning='其他窗口更新了数据，请先关闭弹窗以同步'
      else{
        const [state,fresh]=await Promise.all([api('state',{}),api('tools',{})])
        if(!pendingWrite&&!dlg.open&&state.revision>rev()){
          const focused=document.activeElement===$('#idea')
          toolbox=fresh;adopt(state);render()
          if(focused)$('#idea')?.focus()
        }
      }
    }
    drawBadge()
    if(dlg.open&&$('#feed')&&$('#feed').dataset.content!==JSON.stringify(activity))feedContent()
    const snap=$('#snapshot');if(dlg.open&&snap){const content=summary(tasks[+snap.dataset.id]);if(content!==snap.dataset.content){snap.dataset.content=content;snap.innerHTML=content}}
  }catch{if($('#badge'))$('#badge').textContent='离线'}
}
function summary(x){
  const m=activity.items[x.folder]
  if(!m||m.pending)return '<small>正在扫描目录…</small>'
  if(m.error)return '<p class="warn">'+E(m.error)+'</p>'
  return '<p>'+m.count+' 个文件 · '+(m.bytes<1024?m.bytes+' B':(m.bytes/1024).toFixed(1)+' KB')+'</p>'+
    (m.history.length?'<label>最近变化 · 检测时间</label>':'<label>最近文件 · 修改时间</label>')+
    (m.history.length?m.history:m.recent).map(a=>'<div class="event"><span class="title" title="'+E(a.file)+'">'+(a.type||'')+' '+E(a.file)+'</span><small>'+stamp(a.seen||a.time)+'</small></div>').join('')
}
function showFeed(){
  modal('文件动态','<div class="bar">'+B('导入目录','imports()','outline','folder-input')+B('立即扫描','rescan()','outline','refresh-cw')+'</div><div id="feed"></div>')
  feedContent();refreshActivity()
}
function rescan(){run(async()=>{await api('rescan',{});$('#feed').innerHTML='正在核对文件…';setTimeout(refreshActivity,600)})}
function feedContent(){
  const expanded=new Set([...document.querySelectorAll('#feed details[open]')].map(el=>el.dataset.id))
  $('#feed').dataset.content=JSON.stringify(activity)
  localStorage.setItem('loop-seen',String(Object.values(activity.items).reduce((max,m)=>Math.max(max,m.history?.[0]?.seen||0),0)))
  drawBadge()
  const list=tasks.filter(x=>x.folder&&!x.deleted)
  const rank=x=>{const m=activity.items[x.folder];return m?.error?Infinity:m?.history?.[0]?.seen||m?.recent?.[0]?.time||0}
  $('#feed').innerHTML=(activity.warning?'<p class="warn">'+E(activity.warning)+'</p>':'')+
    (activity.found.length?B('发现 '+activity.found.length+' 个未关联目录 · 选择导入','imports(true)','current'):'')+
    (list.sort((a,b)=>rank(b)-rank(a)).map(x=>{
      const m=activity.items[x.folder],id=x.id
      const changes=[...new Map([...(m?.history||[]),...(m?.recent||[])].reverse().map(a=>[a.file,a])).values()].sort((a,b)=>(b.seen||b.time)-(a.seen||a.time))
      const top=changes[0]
      const title=m?.error||(top?(top.type||'最近')+' · '+top.file:'暂无变化')
      return '<details class="feedProject" data-id="'+id+'" '+(expanded.has(String(id))?'open':'')+'><summary><span class="title">'+E(x.name)+'<br><small>'+E(title)+'</small></span><small>'+(top?stamp(top.seen||top.time):'')+'</small></summary>'+
        '<div class="bar">'+B('任务详情','detail('+id+')','outline')+(m?.error?B('重新关联','editTask('+id+')','outline'):folderButton(x,true)+B('浏览文件','browse('+id+')','outline')+(x.done==null&&!x.paused?B('完成归档','finish('+id+')','outline'):''))+'</div>'+
        (m?.error?'':changes.map(a=>'<div class="feedFile" data-file="'+E(a.file)+'"><span class="title" title="'+E(a.file)+'">'+E(a.file)+'<br><small>'+(a.type||'最近')+' · '+stamp(a.seen||a.time)+'</small></span>'+
          (a.type==='移除'?'<small>文件已移除</small>':B('预览','feedFile(this,0)','outline')+B(x.feature===a.file?'取消代表作':'设为代表作','feedFile(this,1)',x.feature===a.file?'current':'mut')+B('复用','feedFile(this,2)','mut'))+'</div>').join(''))+'</details>'
    }).join('')||empty)
  lucide.createIcons()
}
function feedFile(button,action){run(async()=>{
  const id=+button.closest('details').dataset.id,x=tasks[id],rel=button.closest('[data-file]').dataset.file
  if(action===0)return browse(id,rel)
  if(action===1&&x.feature===rel)return setFeature(x,null)
  const files=await api('catalog',{folder:x.folder})
  if(!button.isConnected||tasks[id]!==x)return
  if(!files.some(f=>f.rel===rel))throw Error('文件已移除或不可用，请重新扫描')
  if(action===1)return setFeature(x,rel)
  create(id)
  $('#reuseList').dataset.pick=rel
})}
function deleteButton(x){
  return B(x.idea?'删除灵感':'删除项目','trashProject('+x.id+')','mut push','trash-2')
}
async function trashProject(id){
  const x=tasks[id]
  if(!x||x.deleted)return
  if(await LoopFX.confirm('将「'+x.name+'」移入 Loop 回收站？可在「暂停与回收站」恢复。'+(x.folder?'磁盘上的文件夹和文件会保留。':''))){
    if(tasks[id]===x)changeTask(id,2)
    else toast('项目已更新，请重新打开后再试')
  }
}
function taskDetail(x,status=''){
  const id=x.id
  modal(E(x.name),'<div class="flex">'+tag(x)+deleteButton(x)+'</div>'+(x.description?'<small>'+E(x.description)+'</small>':'')+
    (x.folder?'<div class="projectTools">'+folderButton(x,true)+B('用工具打开','toolCenter('+id+')','outline','boxes')+'</div><details class="projectPath"><summary title="'+E(x.folder)+'">'+E(x.folder)+'</summary><div id="snapshot" data-id="'+id+'">'+summary(x)+'</div></details>':'')+
    (x.idea?'':timerPanel(x)+(Schedule.available(x)?scheduleSummary(x):''))+(x.folder?assetActions(x):'')+'<p id="launchStatus">'+E(status)+'</p>'+bottom(B('编辑','editTask('+id+')','outline','pencil')+
    (x.idea?B('转为项目','create('+id+')','primary'):
    (x.done!=null?B('重新打开','changeTask('+id+',0)','outline')+B('复用','create('+id+')','outline'):x.paused?B('恢复任务','changeTask('+id+',0)','outline'):B('暂停','changeTask('+id+',1)','outline')+B('排期','plan('+id+')','outline')+B('完成归档','finish('+id+')','outline')))))
}
function changeTask(id,mode){
  const x=tasks[id]
  if(mode===1||mode===2)stopClock(x,Date.now())
  if(mode===2)x.deleted=true
  if(mode===3)x.deleted=false
  if(mode===1)x.paused=true
  if(mode===0){x.paused=false;if(x.done!=null){x.done=null;x.t=null;x.d=0;x.slots=[];x.due=null;x.lead=null;delete x.ack}}
  save(['已重新激活','已暂停','已移入回收站，原文件未改动','已恢复记录'][mode])
}
function bin(){
  const list=tasks.filter(x=>x.deleted||x.paused)
  modal('暂停与回收站','<small>只管理任务记录，磁盘上的文件始终保留。</small>'+(list.map(x=>'<div class="row"><span class="title">'+E(x.name)+'</span><small>'+(x.deleted?'已删除':'暂停中')+'</small>'+(x.deleted?'':deleteButton(x))+B('恢复','changeTask('+x.id+','+(x.deleted?3:0)+')','outline')+'</div>').join('')||empty))
}
function editTask(id){
  const x=tasks[id]
  modal(x.idea?'编辑灵感':'编辑任务','<label>名称</label>'+input('titleEdit',x.name)+'<label>说明</label>'+input('descEdit',x.description||'')+'<label>标签 · 空格或逗号分隔</label>'+input('tagsEdit',(x.tags||[]).join(' '))+'<label>预计工时（分钟）</label><input type="number" id="estimate" required min="1" max="525600" value="'+(x.estimate??x.len)+'"><label>分类</label><select id="category">'+(x.idea?'<option value="">未分类</option>':'')+options(cats,x.c)+'</select>'+
  (x.folder?'<label>关联路径 · 移动后填写新位置</label>'+input('link',x.folder).replace('maxlength="100"','maxlength="4096"'):'')+
  '<p><small>修改记录不会移动、重命名或重写原文件。</small></p>'+bottom(B('移入回收站','trashProject('+id+')','warn','trash-2')+B('保存修改','updateTask('+id+')','primary')))
}
function updateTask(id){run(async()=>{
  const x=tasks[id],name=$('#titleEdit').value.trim(),desc=$('#descEdit').value,c=x.idea&&!$('#category').value?null:+$('#category').value
  if(!name)throw Error('请输入名称')
  if(!$('#estimate').reportValidity())return
  const folder=$('#link')?.value.trim()
  if(folder!==undefined&&folder!==x.folder)x.folder=(await api('resolve',{folder})).folder
  Object.assign(x,{name,description:desc,c,estimate:+$('#estimate').value,tags:[...new Set($('#tagsEdit').value.split(/[，,\s]+/).filter(Boolean))]})
  await save(x.idea?'灵感已更新':'任务已更新')
})}
function imports(found=false){
  modal('导入历史项目','<small>输入现有项目或其父目录。仅索引，不写入源目录。</small><label>目录绝对路径</label>'+input('base',localLoop.root).replace('maxlength="100"','maxlength="4096"')+
    '<div class="bar">'+B('列出子目录','scanImport(false)','outline')+B('选择此目录','scanImport(true)','outline')+'</div><div id="paths"></div><label>统一分类</label><select id="ic">'+options(cats,0)+'</select>'+bottom(B('导入所选','confirmImport()','primary')))
  importPaths=[]
  if(found)displayPaths(activity.found)
}
function scanImport(single){run(async()=>{
  const folder=$('#base').value.trim()
  displayPaths(single?[(await api('resolve',{folder})).folder]:(await api('list',{folder})).folders)
})}
function displayPaths(list){
  const known=new Set(tasks.map(x=>x.folder?.toLowerCase()))
  importPaths=list.filter(p=>!known.has(p.toLowerCase()))
  $('#paths').innerHTML=importPaths.length?'<label><input style="width:auto" type="checkbox" onchange="document.querySelectorAll(\'.pick\').forEach(el=>el.checked=this.checked)"> 全选</label>'+importPaths.map((p,i)=>'<label title="'+E(p)+'"><input style="width:auto" class="pick" type="checkbox" value="'+i+'" '+(importPaths.length===1?'checked':'')+'> '+E(labelPath(p))+'</label>').join(''):'<small>无可导入目录，已关联或在回收站的目录会跳过。</small>'
}
function confirmImport(){run(async()=>{
  const selected=[...document.querySelectorAll('.pick:checked')].map(el=>importPaths[el.value])
  if(!selected.length)throw Error('请先选择要导入的目录')
  for(const folder of selected)tasks.push({id:tasks.length,name:labelPath(folder),folder,c:+$('#ic').value,idea:false,d:0,t:null,len:60,art:-1,done:null,tool:''})
  await save('已导入 '+selected.length+' 个项目')
})}
function settings(){
  modal('设置与备份',B('目录与全局快捷键','integrationSettings()','outline','keyboard')+B('任务模板','templateCenter()','outline','folders')+'<label>新任务工作根目录</label>'+input('rootPath',localLoop.root).replace('maxlength="100"','maxlength="4096"')+'<p><small>旧项目保持原位置，缺失的根目录会自动创建。</small></p>'+B('保存目录','updateRoot()','outline')+'<hr><h3>本机备份</h3><small>每天首次修改前备份已有记录。包含任务、排期、工时和路径设置，不含项目文件与扫描历史。恢复前自动备份当前数据。</small><pre id="backupPath"></pre><div id="copies"></div>'+bottom(B('立即备份','copies(true)','primary','database')))
  copies(false)
}
function updateRoot(){run(async()=>{
  const result=await api('root',{root:$('#rootPath').value.trim(),revision:rev()})
  Object.assign(localLoop,result);dlg.close();toast('已更新目录');refreshActivity()
})}
let backups=[]
function copies(make){run(async()=>{
  const result=await api(make?'backup':'backups',{})
  backups=result.files
  $('#backupPath').textContent=result.backups
  $('#copies').innerHTML=backups.map((v,i)=>'<div class="row"><span class="title">'+E(v)+'</span>'+B('恢复','restoreCopy('+i+')','outline')+'</div>').join('')||empty
})}
function restoreCopy(i){run(async()=>{
  if(!await LoopFX.confirm('恢复所选备份？当前记录会先另存一份，磁盘文件不受影响。'))return
  adopt(await api('restore',{file:backups[i],revision:rev()}))
  go(0);resumeCheck();refreshActivity();toast('已恢复')
})}
async function boot(){
  const state=await api('state',{})
  if(state.revision===0){
    tasks=JSON.parse(localStorage.getItem(key)||'[]')
    for(const x of tasks){x.d-=shift;if(x.done!=null)x.done-=shift}
  }
  if(state.revision===0&&tasks.length){
    const result=await api('save',{tasks,epoch,revision:0})
    adopt({...state,...result,tasks})
  }else adopt(state)
  toolbox=await api('tools',{})
  render();if(location.hash==='#capture')captureShortcut();else resumeCheck();await refreshActivity()
  setInterval(refreshActivity,4000)
  window.addEventListener('focus',refreshActivity)
}
boot().catch(e=>modal('无法加载本地任务',E(e.message)+bottom(B('重试','location.reload()','primary'))))
