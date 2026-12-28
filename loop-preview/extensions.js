let toolbox,toolQuery='',toolGroup='',toolTask=null
const preferences=()=>structuredClone(toolbox.prefs)
const sceneList=()=>localLoop.scenes||[]
function presets(){
  const basic=localLoop.templates.map((t,c)=>({...t,c}))
  const builtins=sceneList().map(t=>{
    const index=cats.indexOf(t.folder||t.name)
    return {...t,c:index<0?t.fallback:index}
  })
  return [...basic,...builtins,...toolbox.prefs.templates]
}
const templateKey=t=>t.scene||t.id
function presetOptions(selected){
  const items=presets()
  const groups=['常规模板','创作与探索','自定义模板']
  return groups.map((title,n)=>{
    const choices=items.map((t,i)=>{
      if((t.scene?1:t.id?2:0)!==n)return ''
      const duplicate=t.scene&&toolbox.prefs.templates.some(x=>x.name===t.name)
      return '<option value="'+i+'" '+(i===selected?'selected':'')+'>'+E(t.name)+(duplicate?'（内置）':'')+'</option>'
    }).join('')
    return choices?'<optgroup label="'+title+'">'+choices+'</optgroup>':''
  }).join('')
}
const toolById=id=>toolbox.items.find(t=>t.id===id)
const toolModes={folder:'把任务目录作为参数打开',cwd:'在任务目录启动程序',app:'直接启动应用'}
const availableTools=()=>toolbox.items.filter(t=>t.ready).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||a.name.localeCompare(b.name,'zh-CN'))
function toolSelect(id){
  return '<option value="">仅创建，不自动启动</option>'+availableTools().map(t=>'<option value="'+E(t.id)+'" '+(t.id===id?'selected':'')+'>'+E((t.pinned?'★ ':'')+t.name)+'</option>').join('')
}
async function putPreferences(prefs,retry=false,redraw=true){
  if(pendingWrite)throw Error('正在保存另一项更改，请稍后再试')
  const endWrite=beginWrite()
  document.body.inert=true
  try{
    const result=await api('preferences',{prefs,revision:rev(),retry})
    toolbox=result
    localLoop.revision=result.revision
    if(redraw)render()
  }finally{document.body.inert=false;endWrite()}
}
function storeIntegration(){run(async()=>{
  const p=preferences(),key=+$('#mod').value
  p.autoClock=$('#autoClock').checked
  p.hotkey=key?('Ctrl+'+(key===1?'Alt':'Shift')+'+'+$('#letter').value):''
  const center=$('#toolRoot').value.trim()
  p.center=center===toolbox.center?toolbox.prefs.center||'':center
  await putPreferences(p,true)
  settingsDirty=false;toast(toolbox.hotkeyStatus)
})}
function updateToolChoice(){
  const el=$('#tt'),i=+$('#cc').value
  if(el.dataset.template!==String(i)){
    el.innerHTML=toolSelect(presets()[i]?.tool)
    el.dataset.template=String(i)
    const action=$('dialog .actions .primary')
    if(action){
      if(!$('#openHint'))$('#dir').insertAdjacentHTML('beforebegin','<small id="openHint"></small>')
      el.onchange=()=>{
        Array.from(action.childNodes).find(n=>n.nodeType===3).textContent=el.value?'创建并启动工具':'创建目录'
        const tool=toolById(el.value)
        const startClock=tool&&tool.mode!=='app'&&toolbox.prefs.autoClock
        $('#openHint').textContent=tool?toolModes[tool.mode]+(startClock?' · 自动开始计时':'')+' · '+tool.program:''
      }
      el.onchange()
    }
  }
}
function canStartClock(t,x){
  return !!(x?.folder&&t.mode!=='app'&&x.done==null&&!x.paused&&!x.deleted&&!x.idea&&!x.busy&&x.started==null)
}
async function launchAfterCreate(x){
  const t=toolById(x.toolId)
  if(!t?.ready)return '所选工具暂不可用，请重新选择'
  try{return await startConfiguredTool(t,x)}
  catch(e){return '启动失败 · '+e.message}
}
function captureShortcut(){
  if(location.hash!=='#capture')return
  history.replaceState(null,'',location.pathname)
  if(!dlg.open){
    if(page!==0)navigate(0,-1,false)
    $('#idea')?.focus()
  }
}
window.addEventListener('hashchange',captureShortcut)

function syncCategories(names=LoopPaths.categories){
  cats.splice(0,cats.length,...names)
  while(colors.length<cats.length)colors.push('hsl('+Math.round(colors.length*137.5%360)+' 43% 40%)')
}
function taskCategory(t){
  const select=$('#taskCategory')
  if(!select)return t.c
  if(select.dataset.index!==$('#cc').value){
    if(!select.dataset.manual)select.value=t.c
    select.dataset.index=$('#cc').value
  }
  return +select.value
}
function newCategory(){
  const box=document.createElement('dialog')
  box.className='confirmBox'
  box.innerHTML='<h2>新增一级目录</h2><form><label for="groupName">目录名称</label><input id="groupName" required maxlength="48" placeholder="例如 视频制作" autofocus><p><small></small></p><p class="warn" role="alert" hidden></p><div class="actions"><button type="button" class="outline">取消</button><button class="primary">创建一级目录</button></div></form>'
  const field=box.querySelector('input'),submit=box.querySelector('.primary'),error=box.querySelector('.warn')
  field.oninput=()=>{box.querySelector('small').textContent=localLoop.root+String.fromCharCode(92)+field.value.trim();error.hidden=true}
  field.oninput()
  box.querySelector('.outline').onclick=()=>box.close()
  box.onclose=()=>box.remove()
  box.onsubmit=async e=>{
    e.preventDefault()
    if(submit.disabled)return
    submit.disabled=true
    try{
      const result=await api('category',{name:field.value.trim(),revision:rev()})
      localLoop.revision=result.revision
      toolbox.prefs=result.prefs
      syncCategories(result.categories)
      box.close()
      const select=$('#taskCategory'),index=cats.length-1
      if(dlg.open&&select){
        const i=$('#cc').value
        $('#cc').innerHTML=presetOptions(+i)
        select.innerHTML=options(cats.map(E),index)
        select.onchange()
      }else if(dlg.open)dlg.close()
      render()
      toast('已创建一级目录 · '+cats[index])
    }catch(e){error.textContent=e.message;error.hidden=false;submit.disabled=false;LoopFX.play(error,'error')}
  }
  document.body.append(box);box.showModal();LoopFX.play(box,'dialog')
}

let toolEditing=null,toolView='全部',pendingTool=null,toolRemoving=false
function resetToolView(){
  toolQuery='';toolGroup='';toolView='全部';toolEditing=null;pendingTool=null;toolRemoving=false
}
function toolGlyph(t){
  const key=[t.group,t.name,t.id].join(' ').toLowerCase()
  const kinds=[[/claude|codex|agy|人工智能|\bai\b|llm|gpt|agent|模型/,'sparkles'],[/video|media|音频|影视|视频|剪辑/,'clapperboard'],
    [/design|image|图片|设计|photo|figma/,'pen-tool'],[/dev|code|开发|git|cli|终端|powershell/,'terminal'],
    [/web|browser|网络|浏览器/,'globe'],[/office|办公|文档|文稿/,'file-text']]
  const i=kinds.findIndex(([re])=>re.test(key))
  return '<span class="toolGlyph code'+((i<0?4:i)%5)+'">'+I(kinds[i]?.[1]||'box')+'</span>'
}
function groupLabel(t){
  const g=toolbox.groups[t.group]
  return typeof g==='string'?g:g?.name||t.group||'其他'
}
function toolFieldTitle(){
  const x=tasks[toolTask]
  return x?'<div class="toolTarget">'+I('folder-open')+'<span>为 <b>'+E(x.name)+'</b> 选择工具</span>'+
    B('取消选择','toolCenter()','push')+'</div>':''
}
function toolCenter(task=null){go(6,task??-1)}
function toolsPage(){
  if(toolEditing!==null)return toolForm()
  const list=toolbox.items
  const counters=[['全部',list.length],['常用',list.filter(t=>t.pinned).length],['可启动',list.filter(t=>t.ready).length],['待配置',list.filter(t=>!t.ready).length]]
  const groups=[...new Map(list.map(t=>[t.group,groupLabel(t)])).entries()].sort((a,b)=>a[1].localeCompare(b[1],'zh-CN'))
  return '<div class="deskZone toolLibrary">'+toolFieldTitle()+
    '<div class="bar toolFilters">'+counters.map(([label,n])=>B(label+' <small>'+n+'</small>',"filterTools('"+label+"')",toolView===label?'current':'')).join('')+
    B('刷新','reloadTools(this)','outline push','refresh-cw')+B('添加工具','toolEdit()','primary','plus')+'</div>'+
    '<div class="filterLine">'+I('search')+'<input id="toolQuery" type="search" placeholder="搜索工具名称、标签或用途" value="'+E(toolQuery)+'">'+
    '<select id="group" aria-label="分组"><option value="">全部分组</option>'+groups.map(([g,name])=>'<option value="'+E(g)+'" '+(toolGroup===g?'selected':'')+'>'+E(name)+'</option>').join('')+'</select></div>'+
    '<div id="toolCount" class="sectionHead"></div><div id="launchConfirm"></div><div id="toolRows"></div></div>'
}
function mountTools(){
  if(toolEditing!==null){
    $('#toolForm').oninput=()=>{$('#formError').hidden=true;toolRemoving=false}
    return
  }
  $('#toolQuery').oninput=e=>{toolQuery=e.target.value;drawTools()}
  $('#group').onchange=e=>{toolGroup=e.target.value;drawTools()}
  drawTools()
}
function reloadTools(button){run(async()=>{
  button.disabled=true
  try{
    const next=await api('tools',{})
    if(!button.isConnected)return
    toolbox=next;pendingTool=null
    if(!next.items.some(t=>t.group===toolGroup))toolGroup=''
    render();toast('已更新工具列表')
  }finally{button.disabled=false}
})}
function filterTools(label){toolView=label;pendingTool=null;render()}
function drawTools(){
  const list=toolbox.items.map((t,i)=>({...t,i})).filter(t=>
    (toolView==='全部'||(toolView==='常用'?t.pinned:toolView==='可启动'?t.ready:!t.ready))&&
    (!toolGroup||toolGroup===t.group)&&[t.name,t.description,t.id,groupLabel(t),...t.tags].join(' ').toLowerCase().includes(toolQuery.trim().toLowerCase()))
    .sort((a,b)=>Number(b.pinned)-Number(a.pinned)||Number(b.ready)-Number(a.ready)||a.name.localeCompare(b.name,'zh-CN'))
  $('#toolCount').innerHTML='<small>共 '+list.length+' 项</small>'+linkBtn('工具目录设置','integrationSettings()')+
    (toolbox.errors.length?'<small class="toolError">'+E(toolbox.errors.join(' · '))+'</small>':'')
  $('#toolRows').innerHTML=list.map(t=>{
    const desc=t.description||t.program||t.folder||'指定本机程序路径后即可使用'
    const mode=t.mode==='app'?'仅启动应用':t.mode==='folder'?'打开项目目录':'在项目目录运行'
    return '<article class="toolRow" data-tool="'+E(t.id)+'"><div class="toolHead">'+toolGlyph(t)+
      '<div><h3 title="'+E(t.name)+'">'+E(t.name)+'</h3><small>'+E(groupLabel(t))+'</small></div>'+
      iconBtn('star',t.pinned?'取消常用':'设为常用','pinTool('+t.i+',this)','pinTool '+(t.pinned?'pinned':''))+'</div>'+
      '<p title="'+E(desc)+'">'+E(desc)+'</p><div class="toolFoot"><small class="'+(t.ready?'isReady':'')+'">'+(t.ready?mode:'待指定入口')+'</small>'+
      (t.folder?iconBtn('folder-open','打开工具目录','launchTool('+t.i+',true)'):'')+
      (t.ready?iconBtn('settings-2','配置工具','toolEdit('+t.i+')')+B(toolTask!=null&&t.mode!=='app'?'打开项目':'启动','launchTool('+t.i+')','outline','arrow-up-right'):
        B('配置入口','toolEdit('+t.i+')','outline','settings-2'))+'</div></article>'
  }).join('')||softEmpty('boxes',toolView==='常用'?'点击工具卡片上的星标，常用工具就会出现在这里':'没有匹配的工具')
  showLaunchConfirmation()
  lucide.createIcons();LoopFX.mark($('#toolRows'))
}
function pinTool(i,button){run(async()=>{
  const p=preferences(),id=toolbox.items[i].id
  p.pins=p.pins.includes(id)?p.pins.filter(x=>x!==id):[...p.pins,id]
  button.disabled=true
  try{
    await putPreferences(p,false,false)
    if(!button.isConnected)return
    render()
    const row=[...document.querySelectorAll('.toolRow')].find(r=>r.dataset.tool===id)
    row?.querySelector('.pinTool')?.focus({preventScroll:true})
    LoopFX.play(row,'list')
  }finally{button.disabled=false}
})}
function showLaunchConfirmation(){
  const view=$('#launchConfirm')
  if(!view)return
  if(!pendingTool){view.replaceChildren();return}
  const t=pendingTool,x=tasks[toolTask]
  view.innerHTML='<div class="inlineLaunch">'+toolGlyph(t)+'<div><b>启动 '+E(t.name)+'</b><small>'+E(t.program)+'</small>'+
    (x?'<small>'+E(toolModes[t.mode]+(t.mode==='app'?'':' · '+x.folder))+'</small>':'')+
    (canStartClock(t,x)?'<label class="autoClock"><input type="checkbox" id="startClock" '+(toolbox.prefs.autoClock?'checked':'')+'>启动后开始计时，需手动暂停</label>':'')+'</div>'+
    B('取消','cancelLaunch()','outline')+B('确认启动','confirmLaunch(this)','primary','arrow-up-right')+'</div>'
  lucide.createIcons();LoopFX.play(view,'panel')
}
function cancelLaunch(){pendingTool=null;showLaunchConfirmation()}
function launchTool(i,showFolder=false){
  const t=toolbox.items[i]
  if(showFolder)return run(async()=>{await api('tool',{id:t.id,showFolder:true});toast('已请求打开工具目录')})
  pendingTool=t;showLaunchConfirmation()
  $('#launchConfirm .primary').focus({preventScroll:true})
  $('#launchConfirm').scrollIntoView({block:'nearest'})
}
function confirmLaunch(button){run(async()=>{
  const t=pendingTool
  if(!t||button.disabled)return
  button.disabled=true
  try{
    await startConfiguredTool(t,tasks[toolTask],!!$('#startClock')?.checked)
    if(pendingTool===t)cancelLaunch()
  }finally{button.disabled=false}
})}
function quickLaunch(id){run(async()=>{
  const x=tasks[id],t=toolById(x.toolId)
  if(!t?.ready)return toolCenter(id)
  await startConfiguredTool(t,x)
})}
const openingTools=new Set()
async function startConfiguredTool(t,x,autoClock=toolbox.prefs.autoClock){
  const key=t.id+'@'+(x?.id??'')
  if(openingTools.has(key))return
  openingTools.add(key)
  try{
    await api('tool',{id:t.id,folder:x?.folder,program:t.program})
    const at=Date.now()
    while(pendingWrite)await pendingWrite
    let msg='已启动 '+t.name
    if(x&&tasks[x.id]===x&&!x.deleted){
      Object.assign(x,{tool:t.name,toolId:t.id,openedAt:at})
      if(autoClock&&canStartClock(t,x)){
        x.started=at
        msg+=running().length>1?' · 并行计时中':' · 已开始计时'
      }
      if(!await save(msg))return '已启动 '+t.name+'，项目设置和计时未保存'
    }else{
      if(x)msg+=' · 项目已更新，请核对计时'
      toast(msg)
    }
    return msg
  }finally{openingTools.delete(key)}
}
function toolEdit(i=-1){
  toolEditing=i;toolRemoving=false;pendingTool=null
  render();$('#toolName').focus()
}
function closeToolEdit(){toolEditing=null;toolRemoving=false;render()}
function toolForm(){
  const t=toolbox.items[toolEditing]||{}
  const suggested=(t.candidates||[]).map(p=>'<option value="'+E(p)+'"></option>').join('')
  return '<section class="deskZone" id="toolForm">'+B('返回工具中心','closeToolEdit()','backLink','arrow-left')+
    configBlock('square-terminal',toolEditing<0?'添加本机工具':'配置工具入口','仅将本机 .exe 的路径保存到 Loop，工具登记卡会保持原样。',
      '<label for="toolName">显示名称</label>'+input('toolName',t.name||'')+
      '<label for="program">程序路径</label><input id="program" list="programs" value="'+E(t.program||'')+'" placeholder="选择建议路径或粘贴完整的 .exe 路径"><datalist id="programs">'+suggested+'</datalist>'+
      '<label for="launchMode">从项目启动时</label><select id="launchMode">'+Object.entries(toolModes).map(([v,s])=>'<option value="'+v+'" '+(v===(t.mode||'app')?'selected':'')+'>'+s+'</option>').join('')+
      '</select>'+formError+'<div class="actions">'+(t.override?B(t.origin==='自定义'?'移除工具':'恢复原配置','saveTool(true,this)','warn'):'')+
      B('取消','closeToolEdit()','outline')+B('保存工具','saveTool(false,this)','primary','check')+'</div>')+'</section>'
}
function saveTool(remove,button){run(async()=>{
  const p=preferences(),t=toolbox.items[toolEditing],id=t?.id||crypto.randomUUID()
  if(remove&&!toolRemoving){toolRemoving=true;button.textContent='再次点击确认';return}
  p.custom=p.custom.filter(x=>x.id!==id)
  if(!remove)p.custom.push({id,name:$('#toolName').value.trim(),program:$('#program').value.trim().replace(/^"|"$/g,''),mode:$('#launchMode').value})
  else if(t.origin==='自定义'){
    p.pins=p.pins.filter(v=>v!==id)
    for(const a of p.templates)if(a.tool===id)a.tool=''
  }
  button.disabled=true
  try{
    await putPreferences(p,false,false)
    if(!button.isConnected)return
    resetToolView();render()
    if(!remove){
      const row=[...document.querySelectorAll('.toolRow')].find(r=>r.dataset.tool===id)
      row?.scrollIntoView({block:'center'});LoopFX.play(row,'panel')
    }
    toast('已更新工具中心')
  }finally{button.disabled=false}
})}
