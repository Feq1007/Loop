let activity={items:{},found:[]},lastSaved=[],pendingWrite=null,importPaths=[]
// A second successful tool launch must wait for the previous SQLite revision.
function beginWrite(){
  let resolve
  pendingWrite=new Promise(done=>{resolve=done})
  return ()=>{pendingWrite=null;resolve()}
}
const rev=()=>localLoop.revision
const labelPath=p=>p.split(/[\\/]/).pop()
const stamp=t=>new Date(t).toLocaleString('zh-CN',{hour12:false})
function errorBox(e){
  if(!dlg.open){
    const line=$('#formError')
    if(!line)return toast(e.message)
    line.textContent=e.message;line.hidden=false;LoopFX.play(line,'error');line.scrollIntoView({block:'nearest'});return
  }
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
async function persistIdea(name,scene){
  if(pendingWrite)return false
  const endWrite=beginWrite()
  const locked=document.querySelectorAll('aside,main > :not(.hero)')
  for(const el of locked)el.inert=true
  let result
  try{
    if(localLoop.capture!==2)throw Error('请关闭旧服务并重新运行 Start-Loop.cmd')
    result=await api('capture',{name,scene,epoch,revision:rev()})
  }catch(e){
    errorBox(Error('未确认保存，输入已保留 · '+e.message))
    return false
  }finally{
    for(const el of locked)el.inert=false
    endWrite()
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
  const endWrite=beginWrite()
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
  }finally{document.body.inert=false;endWrite()}
}
async function refreshActivity(){
  try{
    const next=await api('activity',{})
    updateThumbnails(activity,next)
    activity=next
    if(!pendingWrite&&activity.revision>rev()){
      if(dlg.open||managingForm())activity.warning='其他窗口更新了数据，请先关闭弹窗以同步'
      else{
        const [state,fresh]=await Promise.all([api('state',{}),api('tools',{})])
        if(!pendingWrite&&!dlg.open&&!managingForm()&&state.revision>rev()){
          const focused=document.activeElement===$('#idea')
          toolbox=fresh;adopt(state);render()
          if(focused)$('#idea')?.focus()
        }
      }
    }
    updateActivityUI()
    const snap=$('#snapshot');if(dlg.open&&snap){const content=summary(tasks[+snap.dataset.id]);if(content!==snap.dataset.content){snap.dataset.content=content;snap.innerHTML=content;lucide.createIcons()}}
  }catch{if($('#badge'))$('#badge').textContent='离线'}
}
function summary(x){
  const m=activity.items[x.folder]
  if(!m||m.pending)return '<small>正在扫描目录…</small>'
  if(m.error)return '<p class="warn">'+E(m.error)+'</p>'+B('重新关联','editTask('+x.id+')','outline')
  const rows=m.recent.slice(0,4)
  const head='<div class="fileCaption"><b>最近文件</b><small>共 '+m.count+' 个文件 · '+sizeLabel(m.bytes)+'</small></div>'
  return head+(rows.map(a=>'<button class="fileTeaser" data-id="'+x.id+'" data-file="'+E(a.file)+'" onclick="openTeaser(this)">'+
    I(fileInfo(a.file)[1])+'<span><strong title="'+E(a.file)+'">'+E(labelPath(a.file))+'</strong></span>'+
    (x.feature===a.file?I('pin'):'')+'<small>'+relativeTime(a.time)+'</small>'+I('chevron-right')+'</button>').join('')||
    softEmpty('files','暂时没有项目文件'))
}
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
  const intro='<div class="flex detailIntro">'+tag(x)+(x.idea?tagBadges(x.tags,3):'')+deleteButton(x)+'</div>'
  const description=x.description?'<p class="taskDescription">'+E(x.description)+'</p>':''
  if(x.idea){
    modal(E(x.name),intro+description+bottom(B('编辑','editTask('+id+')','outline','pencil')+
      B('转为项目','create('+id+')','primary')))
    return
  }
  const path=x.folder?'<div class="detailPath"><details class="projectPath"><summary title="'+E(x.folder)+'">'+E(x.folder)+'</summary></details>'+
    iconBtn('copy','复制项目路径','copyPath('+id+',this)')+'</div>':''
  const tools=x.folder?'<div class="projectTools">'+projectLaunch(x,true)+folderButton(x,true)+'</div>':''
  const files=x.folder?'<div id="snapshot" data-id="'+id+'">'+summary(x)+'</div>'+assetActions(x):''
  const state=x.done!=null?'已归档':x.paused?'已暂停':'项目详情'
  const footer=x.done!=null?B('重新打开','changeTask('+id+',0)','outline')+B('复用','create('+id+')','outline','copy'):
    x.paused?B('恢复任务','changeTask('+id+',0)','outline'):
    B('暂停','changeTask('+id+',1)','outline')+B('排期','plan('+id+')','outline','calendar-days')+B('完成归档','finish('+id+')','outline','check')
  const crumb='<span class="sheetCrumb">'+I('folder')+E(labelCategory(x))+I('chevron-right')+state+'</span>'
  modal(crumb+'<span class="sheetTitle">'+E(x.name)+'</span>',
    '<section class="projectSheet">'+path+tools+'<p id="launchStatus" role="status">'+E(status)+'</p>'+
    description+files+(Schedule.available(x)?scheduleSummary(x):'')+timerPanel(x)+
    '<div class="sheetFooter">'+deleteButton(x)+'</div></section>'+
    bottom(B('编辑','editTask('+id+')','outline','pencil')+footer))
}
function copyPath(id,button){run(async()=>{
  await navigator.clipboard.writeText(tasks[id].folder)
  if(button.isConnected){
    button.innerHTML=I('check');lucide.createIcons()
    setTimeout(()=>{if(button.isConnected){button.innerHTML=I('copy');lucide.createIcons()}},1500)
  }
})}
function changeTask(id,mode){
  const x=tasks[id]
  if(mode===1||mode===2)stopClock(x,Date.now())
  if(mode===2)x.deleted=true
  if(mode===3)x.deleted=false
  if(mode===1)x.paused=true
  if(mode===0){x.paused=false;if(x.done!=null){x.done=null;x.t=null;x.d=0;x.slots=[];x.due=null;x.lead=null;delete x.ack}}
  save(['已重新激活','已暂停','已移入回收站，原文件未改动','已恢复记录'][mode])
}
function editTask(id){
  const x=tasks[id]
  modal(x.idea?'编辑灵感':'编辑任务','<label>名称</label>'+input('titleEdit',x.name)+'<label>说明</label>'+input('descEdit',x.description||'')+''+tagField()+'<label>预计工时（分钟）</label><input type="number" id="estimate" required min="1" max="525600" value="'+(x.estimate??x.len)+'"><label>分类</label><select id="category">'+(x.idea?'<option value="">未分类</option>':'')+options(cats,x.c)+'</select>'+
  (x.folder?'<label>关联路径 · 移动后填写新位置</label>'+input('link',x.folder).replace('maxlength="100"','maxlength="4096"'):'')+
  '<p><small>修改记录不会移动、重命名或重写原文件。</small></p>'+bottom(B('移入回收站','trashProject('+id+')','warn','trash-2')+B('保存修改','updateTask('+id+')','primary')))
  mountTags(x.tags)
}
function updateTask(id){run(async()=>{
  const x=tasks[id],name=$('#titleEdit').value.trim(),desc=$('#descEdit').value,c=x.idea&&!$('#category').value?null:+$('#category').value
  if(!name)throw Error('请输入名称')
  if(!$('#estimate').reportValidity())return
  const folder=$('#link')?.value.trim()
  if(folder!==undefined&&folder!==x.folder)x.folder=(await api('resolve',{folder})).folder
  Object.assign(x,{name,description:desc,c,estimate:+$('#estimate').value,tags:readTags()})
  await save(x.idea?'灵感已更新':'任务已更新')
})}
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
  if(await save('已导入 '+selected.length+' 个项目'))go(5)
})}
function updateRoot(){run(async()=>{
  const result=await api('root',{root:$('#rootPath').value.trim(),revision:rev()})
  Object.assign(localLoop,result);settingsDirty=false;render();toast('已更新工作目录');refreshActivity()
})}
let backups=[]
function copies(make){run(async()=>{
  const result=await api(make?'backup':'backups',{})
  if(!$('#copies'))return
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
  startWorkbench();await refreshActivity()
  setInterval(refreshActivity,4000)
  window.addEventListener('focus',refreshActivity)
}
boot().catch(e=>modal('无法加载本地任务',E(e.message)+bottom(B('重试','location.reload()','primary'))))
