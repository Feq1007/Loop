let toolbox,toolQuery='',toolGroup='',toolTask=null,toolPinned=false
const preferences=()=>structuredClone(toolbox.prefs)
const presets=()=>[...localLoop.templates.map((t,c)=>({...t,c})),...toolbox.prefs.templates]
const presetOptions=i=>options(presets().map(t=>E(t.name)),i)
const toolById=id=>toolbox.items.find(t=>t.id===id)
const toolModes={folder:'把任务目录作为参数打开',cwd:'在任务目录启动程序',app:'直接启动应用'}
const availableTools=()=>toolbox.items.filter(t=>t.ready).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||a.name.localeCompare(b.name,'zh-CN'))
function toolSelect(id){
  return '<option value="">仅创建，不自动启动</option>'+availableTools().map(t=>'<option value="'+E(t.id)+'" '+(t.id===id?'selected':'')+'>'+E((t.pinned?'★ ':'')+t.name)+'</option>').join('')
}
async function putPreferences(prefs,retry=false){
  const result=await api('preferences',{prefs,revision:rev(),retry})
  toolbox=result
  localLoop.revision=result.revision
  render()
}
function centerNav(){
  $('aside hr').insertAdjacentHTML('beforebegin',B('工具中心','toolCenter()','','boxes')+B('任务模板','templateCenter()','','folders'))
}
function toolCenter(task=null){
  toolTask=task;toolQuery='';toolGroup='';toolPinned=false
  modal(task===null?'工具中心':'选择工具 · '+E(tasks[task].name),
    '<div class="bar"><input id="toolQuery" placeholder="搜索名称、标签、用途…" oninput="toolQuery=this.value;drawTools()">'+
    '<select id="group" onchange="toolGroup=this.value;drawTools()"><option value="">全部分组</option>'+
    [...new Set(toolbox.items.map(t=>t.group))].map(g=>'<option value="'+E(g)+'">'+E(toolbox.groups[g]||g)+'</option>').join('')+'</select>'+
    B('常用','toolPinned=!toolPinned;this.classList.toggle(&quot;current&quot;);drawTools()','outline','star')+B('刷新','reloadTools()','outline','refresh-cw')+B('添加工具','toolEdit()','primary','plus')+'</div>'+
    '<div id="toolCount"></div><div id="toolRows"></div>'+bottom(B('目录与快捷键','integrationSettings()','outline','settings')))
  dlg.classList.add('wide');drawTools();$('#toolQuery').focus()
}
function reloadTools(){run(async()=>{
  toolbox=await api('tools',{})
  toolCenter(toolTask)
})}
function drawTools(){
  const list=toolbox.items.map((t,i)=>({...t,i})).filter(t=>
    (!toolPinned||t.pinned)&&(!toolGroup||toolGroup===t.group)&&[t.name,t.description,t.id,...t.tags].join(' ').toLowerCase().includes(toolQuery.trim().toLowerCase()))
    .sort((a,b)=>Number(b.pinned)-Number(a.pinned)||Number(b.ready)-Number(a.ready)||a.name.localeCompare(b.name,'zh-CN'))
  $('#toolCount').innerHTML='<small>'+list.length+' 项 · '+list.filter(t=>t.ready).length+' 项可启动 · '+E(toolbox.center)+'</small><div class="mut">'+E(toolbox.errors.join(' · '))+'</div>'
  $('#toolRows').innerHTML=list.map(t=>'<div class="toolRow">'+B('','pinTool('+t.i+')',t.pinned?'current':'mut','star').replace('<button','<button title="切换常用"')+
    '<div class="toolText"><b>'+E(t.name)+'</b> <small>'+E(t.origin)+' · '+E(t.ready?toolModes[t.mode]:'待指定入口')+'</small><div title="'+E(t.description||'')+'">'+E(t.description||t.program||t.folder)+'</div></div>'+
    (t.folder?B('目录','launchTool('+t.i+',true)','mut','folder-open'):'')+B('配置','toolEdit('+t.i+')','outline')+
    (t.ready?B('启动','launchTool('+t.i+')','primary','play'):'')+'</div>').join('')||empty
  lucide.createIcons();LoopFX.mark($('#toolRows'))
}
function pinTool(i){run(async()=>{
  const p=preferences(),id=toolbox.items[i].id
  p.pins=p.pins.includes(id)?p.pins.filter(x=>x!==id):[...p.pins,id]
  await putPreferences(p);drawTools()
})}
function launchTool(i,showFolder=false){run(async()=>{
  const t=toolbox.items[i]
  const folder=tasks[toolTask]?.folder
  if(!showFolder&&!await LoopFX.confirm('启动 '+t.name+'？\n'+t.program+(folder&&t.mode!=='app'?'\n'+toolModes[t.mode]+' · '+folder:'')))return
  await api('tool',{id:t.id,folder,showFolder,program:t.program})
  dlg.close();toast(showFolder?'已请求打开目录':'已启动 '+t.name)
})}
function toolEdit(i=-1){
  const t=toolbox.items[i]||{}
  modal(i===-1?'添加本机工具':'配置工具入口',
    '<label>显示名称</label>'+input('toolName',t.name||'')+
    '<label>程序路径 · 仅支持本地 .exe</label><input id="program" list="programs" value="'+E(t.program||'')+'" placeholder="选择建议路径或粘贴完整路径"><datalist id="programs">'+
    (t.candidates||[]).map(p=>'<option value="'+E(p)+'"></option>').join('')+'</datalist>'+
    '<label>从任务启动时</label><select id="launchMode">'+Object.entries(toolModes).map(([v,s])=>'<option value="'+v+'" '+(v===(t.mode||'app')?'selected':'')+'>'+s+'</option>').join('')+
    '</select><p><small>只保存到 Loop，原工具中心保持不变。不会执行登记卡中的脚本或命令行。</small></p>'+
    bottom((t.override?B(t.origin==='自定义'?'移除工具':'恢复原配置','saveTool('+i+',true)','warn'):'')+B('返回','toolCenter(toolTask)','outline')+B('保存工具','saveTool('+i+')','primary')))
}
function saveTool(i,remove=false){run(async()=>{
  const p=preferences(),t=toolbox.items[i],id=t?.id||crypto.randomUUID()
  p.custom=p.custom.filter(x=>x.id!==id)
  if(!remove)p.custom.push({id,name:$('#toolName').value.trim(),program:$('#program').value.trim().replace(/^"|"$/g,''),mode:$('#launchMode').value})
  else if(t.origin==='自定义'){
    p.pins=p.pins.filter(v=>v!==id)
    for(const a of p.templates)if(a.tool===id)a.tool=''
  }
  await putPreferences(p);toolCenter(toolTask)
})}
function integrationSettings(){run(async()=>{
  toolbox=await api('tools',{})
  const binding=toolbox.prefs.hotkey
  modal('目录与快捷键','<label>WorkPlatform 工具目录</label><input id="toolRoot" value="'+E(toolbox.center)+'"><label>全局记录灵感 · '+E(toolbox.hotkeyStatus)+'</label><div class="flex">'+
    '<select id="mod">'+options(['关闭','Ctrl + Alt','Ctrl + Shift'],!binding?0:binding.includes('Alt')?1:2)+'</select>'+
    '<select id="letter">'+[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'].map(v=>'<option '+(v===(binding?.at(-1)||'L')?'selected':'')+'>'+v+'</option>').join('')+'</select></div>'+
    '<p><small>本地服务运行时有效。按键后在默认浏览器打开快速记录，Enter 保存灵感，Ctrl + Enter 建目录。若组合键被占用，请更换。</small></p>'+
    bottom(B('工具中心','toolCenter()','outline')+B('保存设置','storeIntegration()','primary')))
})}
function storeIntegration(){run(async()=>{
  const p=preferences(),key=+$('#mod').value
  p.hotkey=key?('Ctrl+'+(key===1?'Alt':'Shift')+'+'+$('#letter').value):''
  const center=$('#toolRoot').value.trim()
  p.center=center===toolbox.center?toolbox.prefs.center||'':center
  await putPreferences(p,true)
  dlg.close();toast(toolbox.hotkeyStatus)
})}
function templateCenter(){
  modal('任务模板','<small>复制内置模板开始，也可以从空白模板创建。已创建的目录不会随模板修改。</small>'+
    presets().map((t,i)=>'<div class="row"><div class="title">'+E(t.name)+'<br><small>'+t.dirs.length+' 个目录 · '+E(t.doc)+'</small></div>'+
    (i>=4?B('编辑','templateEdit('+i+')','outline'):'')+B('复制','templateEdit('+i+',true)','mut','copy')+B('使用','useTemplate('+i+')','outline')+'</div>').join('')+
    bottom(B('新建模板','templateEdit()','primary','plus')))
}
function useTemplate(i){create();$('#cc').value=i;preview();$('#name').focus()}
function templateEdit(i=-1,copy=false){
  const t=presets()[i]||{name:'',c:0,dirs:['参考资料','工作区','成果'],doc:'工作说明.md',guide:'目标：{{目标}}\n创建于 {{日期}}',sections:['完成条件']}
  modal(i<0||copy?'新建模板':'编辑模板',
    '<label>模板名称与统计分类</label><div class="flex">'+input('tplName',t.name+(copy?' · 副本':''))+'<select id="tplCat">'+options(cats,t.c)+'</select></div>'+
    '<label>初始化目录 · 每行一个，支持 素材/图片</label><textarea rows="4" id="tplDirs">'+E(t.dirs.join('\n'))+'</textarea>'+
    '<label>说明文档 · 另生成目标.md</label>'+input('tplDoc',t.doc)+
    '<label>文档正文 · 可用 {{目标}} 和 {{日期}}</label><textarea rows="4" id="tplGuide">'+E(t.guide)+'</textarea>'+
    '<label>章节标题 · 每行一个</label><textarea rows="2" id="tplSections">'+E(t.sections.join('\n'))+'</textarea>'+
    '<label>默认打开工具 · 创建前可改</label><select id="tplTool">'+toolSelect(t.tool)+'</select>'+
    bottom((i>=4&&!copy?B('删除模板','deleteTemplate('+i+')','warn'):'')+B('返回','templateCenter()','outline')+B('保存模板','saveTemplate('+(copy?-1:i)+')','primary')))
}
function saveTemplate(i){run(async()=>{
  const p=preferences(),lines=id=>[...new Set($(id).value.split('\n').map(v=>v.trim()).filter(Boolean))]
  const t={id:p.templates[i-4]?.id||crypto.randomUUID(),name:$('#tplName').value.trim(),c:+$('#tplCat').value,dirs:lines('#tplDirs'),doc:$('#tplDoc').value.trim(),guide:$('#tplGuide').value,sections:lines('#tplSections'),tool:$('#tplTool').value}
  if(presets().some((a,j)=>j!==i&&t.name===a.name))throw Error('模板名称已存在')
  if(i<0)p.templates.push(t);else p.templates[i-4]=t
  await putPreferences(p);templateCenter()
})}
function deleteTemplate(i){run(async()=>{
  if(!await LoopFX.confirm('删除此模板？已有任务和文件保持不变。'))return
  const p=preferences();p.templates.splice(i-4,1)
  await putPreferences(p);templateCenter()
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
        $('#openHint').textContent=tool?toolModes[tool.mode]+' · '+tool.program:''
      }
      el.onchange()
    }
  }
}
async function launchAfterCreate(x){
  const t=toolById(x.toolId)
  if(!t?.ready)return
  try{
    await api('tool',{id:t.id,folder:x.folder,program:t.program})
    toast('目录已创建，已启动 '+t.name)
  }catch(e){errorBox(Error('目录已保存，启动失败 · '+e.message))}
}
function captureShortcut(){
  if(location.hash!=='#capture')return
  history.replaceState(null,'',location.pathname)
  if(!dlg.open){
    if(page!==0)go(0)
    $('#idea')?.focus()
  }
}
window.addEventListener('hashchange',captureShortcut)
