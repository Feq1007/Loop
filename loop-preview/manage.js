const settingsTabs=['工作空间','任务模板','导入项目','暂停与回收站','工具与快捷键','备份恢复']
const formError='<p id="formError" class="warn" hidden role="alert"></p>'
let settingsDirty=false
function managingForm(){return (page===8&&settingsDirty)||(page===6&&toolEditing!==null)}
function settings(){go(8,0)}
function templateCenter(){go(8,1)}
function imports(found=false){
  go(8,2)
  if(found)displayPaths(activity.found)
}
function bin(){go(8,3)}
function integrationSettings(){go(8,4)}
function settingsPage(){
  const views=[rootSettings,templatesView,importView,binView,integrationView,backupView]
  return '<div class="deskZone"><div class="bar settingsTabs">'+settingsTabs.map((s,i)=>B(s,'go(8,'+i+')',filter===i?'current':'')).join('')+
    '</div><section id="settingsSpace">'+views[filter]()+formError+'</section></div>'
}
function mountSettings(){
  $('#settingsSpace').oninput=e=>{
    if(!e.target.matches('#exampleGoal,#tplFind'))settingsDirty=true
    $('#formError').hidden=true
  }
  if(filter===1)mountTemplate()
  if(filter===5)copies(false)
}
const configBlock=(icon,title,help,html)=>'<section class="configBlock"><div class="configIntro"><span>'+I(icon)+'</span><h2>'+title+'</h2><p>'+help+'</p></div><div class="configFields">'+html+'</div></section>'
const longInput=(id,v)=>input(id,v).replace('maxlength="100"','maxlength="4096"')
function rootSettings(){
  return configBlock('hard-drive','工作根目录','新项目按一级目录和本地创建日期存放。更改后，已有项目保留在原位置。',
    '<label for="rootPath">新项目存放位置</label>'+longInput('rootPath',localLoop.root)+
    '<div class="examplePath">'+I('folder-open')+'<span>'+E(cats[0])+' ／ '+LoopPaths.folder('项目名称')+'</span></div>'+
    '<div class="actions">'+B('打开目录','openRoot()','outline','folder-open')+B('保存目录','updateRoot()','primary')+'</div>')+
    configBlock('folders','项目目录','一级目录用于整理项目，也可以在新建项目时单独选择文件夹模板。',
    '<div class="folderChips">'+cats.map((name,i)=>B(E(name)+'<small>'+workProjects().filter(x=>x.c===i).length+'</small>','go(5,'+i+')','outline','folder')).join('')+
    B('新增一级目录','newCategory()','outline','plus')+'</div>')+
    configBlock('settings-2','常用设置','管理打开项目的方式，或找回过去的工作。','<div class="settingLinks">'+
      B('任务模板'+I('chevron-right'),'templateCenter()','','files')+B('导入项目'+I('chevron-right'),'imports()','','folder-input')+
      B('暂停与回收站'+I('chevron-right'),'bin()','','archive')+B('工具与快捷键'+I('chevron-right'),'integrationSettings()','','keyboard')+'</div>')
}
function integrationView(){
  const key=toolbox.prefs.hotkey
  return configBlock('boxes','工具目录','Loop 从这里读取本机的工具登记卡。原工具目录中的配置保持不变。',
    '<label for="toolRoot">WorkPlatform 工具目录</label>'+longInput('toolRoot',toolbox.center)+'<div class="actions">'+B('工具中心','toolCenter()','outline','arrow-up-right')+'</div>')+
    configBlock('timer','项目计时','只在工具通过参数或工作目录打开项目后开始。已在计时的项目保持原来的开始时间，关闭工具后需在 Loop 暂停计时。',
    '<label class="autoClock"><input type="checkbox" id="autoClock" '+(toolbox.prefs.autoClock?'checked':'')+'>用工具打开项目时自动开始计时</label>')+
    configBlock('keyboard','全局快捷键','本地服务运行时，按组合键直接记灵感。回车保存，Ctrl + Enter 可预览项目目录。',
    '<label>快速记录灵感</label><div class="flex"><select id="mod" aria-label="修饰键">'+
    options(['关闭','Ctrl + Alt','Ctrl + Shift'],!key?0:key.includes('Alt')?1:2)+'</select><select id="letter" aria-label="快捷键">'+
    [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'].map(v=>'<option '+(v===key?.at(-1)?'selected':'')+'>'+v+'</option>').join('')+
    '</select></div><p class="mut">'+E(toolbox.hotkeyStatus||'')+'</p><div class="actions">'+B('保存设置','storeIntegration()','primary')+'</div>')
}
function importView(){
  return configBlock('folder-input','导入已有项目','选择一个已有文件夹，或列出它的子目录再批量导入。Loop 只关联原位置。',
    '<label for="base">项目或父目录的完整路径</label>'+longInput('base',localLoop.root)+
    '<div class="actions">'+B('列出子目录','scanImport(false)','outline','list')+B('选择此目录','scanImport(true)','outline','folder')+'</div>'+
    '<div id="paths"></div><label for="ic">统一分类</label><select id="ic">'+options(cats.map(E),0)+'</select>'+
    '<div class="actions">'+B('导入所选','confirmImport()','primary','folder-input')+'</div>')
}
function binView(){
  return ['已暂停','回收站'].map((name,i)=>{
    const list=tasks.filter(x=>i?x.deleted:!x.deleted&&x.paused)
    return configBlock(i?'trash-2':'pause',name+' · '+list.length,i?'这里保留已移除的记录，磁盘文件始终保留。':'恢复后可以继续安排时间和记录工时。',
      list.map(x=>'<div class="row binRow"><span class="title">'+E(x.name)+'</span>'+tag(x)+
        (i?'':deleteButton(x))+B('恢复','changeTask('+x.id+','+(i?3:0)+')','outline','undo-2')+'</div>').join('')||
      softEmpty(i?'trash-2':'coffee',i?'回收站是空的':'没有暂停中的项目'))
  }).join('')
}
function backupView(){
  return configBlock('database-backup','本机备份','每天首次修改前备份已有记录。备份包含任务、排期、工时和路径设置。项目文件与扫描历史独立保存。',
    '<label>备份目录</label><pre id="backupPath"></pre><div class="actions">'+B('立即备份','copies(true)','primary','database')+'</div>')+
    configBlock('history','恢复记录','恢复前会自动备份当前记录，磁盘上的项目文件不受影响。','<div id="copies"></div>')
}

let templateIndex=0,templateDraft=null,templateTab=0,exampleName='',templateQuery=''
const templateExamples=['个人作品集网站','山野徒步 App 首页','拍一条年末旅行短片','独立开发者访谈']
function resetTemplateView(){templateDraft=null;templateIndex=0;templateTab=0;exampleName='';templateQuery=''}
function templateIcon(t){
  return t.icon?'<span class="projectIcon code'+(t.c%5)+'">'+I(t.icon)+'</span>':projectImage({c:t.c})
}
function templateList(){
  return presets().map((t,i)=>({t,i})).filter(({t})=>[t.name,t.doc,cats[t.c],...t.dirs,...(t.ideas||[])].join(' ').toLowerCase().includes(templateQuery.trim().toLowerCase()))
    .map(({t,i})=>'<button class="tplChoice '+(i===templateIndex?'selected':'')+'" aria-pressed="'+(i===templateIndex)+'" onclick="selectTemplate('+i+')">'+templateIcon(t)+
      '<span><strong>'+E(t.name)+'</strong><small>'+t.dirs.length+' 个目录 · '+(t.id?'自定义':t.scene?'场景':'内置')+'</small></span>'+I('chevron-right')+'</button>').join('')||softEmpty('search','没有匹配的模板')
}
function selectTemplate(i){
  templateIndex=i;templateTab=0;templateDraft=null
  $('#templateList').innerHTML=templateList()
  drawTemplatePreview()
  $('#tplPreview').scrollIntoView({block:'nearest'})
}
function templatesView(){
  const t=presets()[templateIndex]||presets()[0]
  if(!presets()[templateIndex])templateIndex=0
  const editing=!!templateDraft
  const tools=editing?B('取消','cancelTemplate()','outline')+B('保存模板','saveTemplate()','primary','check'):
    B('新建模板','templateEdit()','primary','plus')
  return '<div class="templateBar">'+(editing?heading(templateDraft.id?'编辑模板':'新建模板'):heading('模板库 <small>'+presets().length+'</small>'))+
    '<div class="flex">'+tools+'</div></div><div class="templateLayout '+(editing?'editing':'')+'">'+
    (editing?templateForm(templateDraft):
      '<div class="tplPicker"><div class="filterLine">'+I('search')+'<input id="tplFind" placeholder="搜索模板" value="'+E(templateQuery)+'"></div>'+
      '<div id="templateList">'+templateList()+'</div></div>')+
    '<section class="tplPreview" id="tplPreview"></section></div>'
}
function templateForm(t){
  return '<div id="tplForm"><div class="pairFields"><div><label for="tplName">模板名称</label><input id="tplName" maxlength="60" placeholder="例如 视频剪辑" value="'+E(t.name)+'"></div>'+
    '<div><label for="tplCat">默认项目目录</label><select id="tplCat">'+options(cats.map(E),t.c)+'</select></div></div>'+
    '<div class="dirBar"><b>初始目录</b><small>用 / 表示层级</small>'+B('批量编辑','switchDirMode()','push','list')+'</div>'+
    '<div id="dirEditor"><div id="dirLines"></div>'+B('添加目录','addDirLine()','addLine','plus')+'</div>'+
    '<textarea rows="5" hidden id="tplDirs" aria-label="批量编辑目录" placeholder="每行一个目录，如 素材/视频">'+E(t.dirs.join('\n'))+'</textarea>'+
    '<label for="tplDoc">说明文件名 <small>另会生成目标.md</small></label>'+input('tplDoc',t.doc)+
    '<label for="tplGuide">说明正文 <span class="varBtns">'+B('+ 目标',"insertVariable('目标')")+B('+ 日期',"insertVariable('日期')")+'</span></label>'+
    '<textarea rows="4" id="tplGuide" placeholder="描述这类项目的工作要求">'+E(t.guide)+'</textarea>'+
    '<label for="tplSections">章节标题 <small>每行一个，可留空</small></label><textarea rows="'+Math.max(t.sections.length,2)+'" id="tplSections">'+E(t.sections.join('\n'))+'</textarea>'+
    '<label for="tplTool">创建后打开</label><select id="tplTool">'+toolSelect(t.tool)+'</select>'+
    '<div class="actions">'+(t.id?B('删除模板','deleteTemplate()','warn','trash-2'):'')+B('保存模板','saveTemplate()','primary push','check')+'</div></div>'
}
function dirLine(value){
  return '<div class="dirLine">'+I('folder')+'<input aria-label="目录名称" placeholder="例如 素材/配音" value="'+E(value)+'" maxlength="180">'+
    iconBtn('x','移除目录','removeDirLine(this)')+'</div>'
}
function fillDirLines(){
  const list=$('#tplDirs').value.split('\n')
  $('#dirLines').innerHTML=list.map(dirLine).join('')
  lucide.createIcons()
}
function syncDirLines(){
  $('#tplDirs').value=[...document.querySelectorAll('#dirLines input')].map(field=>field.value).join('\n')
}
function addDirLine(){
  const list=$('#dirLines')
  list.insertAdjacentHTML('beforeend',dirLine(''))
  lucide.createIcons()
  list.lastElementChild.querySelector('input').focus()
  LoopFX.play(list.lastElementChild,'list')
}
function removeDirLine(button){
  button.closest('.dirLine').remove()
  syncDirLines()
  $('#tplDirs').dispatchEvent(new Event('input',{bubbles:true}))
}
function switchDirMode(){
  const raw=$('#tplDirs'),editor=$('#dirEditor')
  raw.hidden=!raw.hidden;editor.hidden=!raw.hidden
  $('.dirBar button').innerHTML=raw.hidden?I('list')+'批量编辑':I('folder')+'逐行编辑'
  if(raw.hidden)fillDirLines()
  else{raw.rows=Math.max(5,raw.value.split('\n').length);raw.focus()}
  lucide.createIcons()
}
function insertVariable(key){
  const field=$('#tplGuide')
  field.setRangeText('{{'+key+'}}',field.selectionStart,field.selectionEnd,'end')
  field.focus()
  field.dispatchEvent(new Event('input',{bubbles:true}))
}
function readTemplateForm(){
  const lines=id=>[...new Set($(id).value.split('\n').map(v=>v.trim()).filter(Boolean))]
  return {id:templateDraft.id,base:templateDraft.base,name:$('#tplName').value.trim(),c:+$('#tplCat').value,dirs:lines('#tplDirs'),
    doc:$('#tplDoc').value.trim(),guide:$('#tplGuide').value,sections:lines('#tplSections'),tool:$('#tplTool').value}
}
function mountTemplate(){
  if($('#tplFind'))$('#tplFind').oninput=e=>{
    templateQuery=e.target.value;$('#templateList').innerHTML=templateList();lucide.createIcons()
  }
  if($('#tplForm')){
    fillDirLines()
    $('#dirLines').onkeydown=e=>{
      if(e.target.tagName==='INPUT'&&e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){
        e.preventDefault()
        if(e.target.value.trim())addDirLine()
      }
    }
    $('#dirLines').onpaste=e=>{
      const text=e.clipboardData.getData('text/plain')
      if(!text.includes('\n'))return
      e.preventDefault()
      const lines=text.trim().split(/\r?\n/).map(v=>v.trim()).filter(Boolean)
      if(!lines.length)return
      e.target.value=lines.shift()
      e.target.closest('.dirLine').insertAdjacentHTML('afterend',lines.map(dirLine).join(''))
      e.target.dispatchEvent(new Event('input',{bubbles:true}))
    }
    $('#tplForm').oninput=e=>{
      const directory=e.target.closest('#dirLines')
      if(directory)syncDirLines()
      templateDraft=readTemplateForm()
      if(['tplGuide','tplDoc','tplSections'].includes(e.target.id))templateTab=2
      if(e.target.id==='tplDirs'||directory)templateTab=0
      drawTemplatePreview(false)
    }
  }
  drawTemplatePreview(false)
}
function templateTree(t,folder){
  const root=new Map()
  for(const path of t.dirs){
    let branch=root
    for(const label of path.slice(0,181).split(/[\\/]/).filter(Boolean)){
      if(!branch.has(label))branch.set(label,new Map())
      branch=branch.get(label)
    }
  }
  const branch=node=>[...node].map(([label,children])=>'<li><div>'+I('folder')+E(label)+'</div>'+
      (children.size?'<ul>'+branch(children)+'</ul>':'')+'</li>').join('')
  return '<div class="folderRoot">'+I('folder-open')+E(folder)+'</div><ul class="previewTree">'+branch(root)+
    ['目标.md',t.doc||'说明文档.md'].map((doc,i)=>'<li>'+B(E(doc),'pickTemplateTab('+(i+1)+')','treeFile','file-text')+'</li>').join('')+'</ul>'
}
let showSource=false
function toggleSource(button){
  showSource=!showSource
  const paper=button.closest('.docPaper')
  paper.querySelector('.mdSource').hidden=!showSource
  paper.querySelector('.mdFormatted').hidden=showSource
  button.textContent=showSource?'查看排版':'查看源码'
  LoopFX.play(paper,'preview')
}
function formattedDoc(text){
  return text.split('\n').map(line=>{
    if(!line.trim())return ''
    const title=/^(#{1,6})\s+(.+)$/.exec(line)
    if(title)return title[1].length===1?'<h3>'+E(title[2])+'</h3>':'<h4>'+E(title[2])+'</h4>'
    if(/^- \[ \] /.test(line))return '<div class="mdCheck">'+I('square')+E(line.slice(6))+'</div>'
    if(/^[-*] /.test(line))return '<div>• '+E(line.slice(2))+'</div>'
    return '<p>'+E(line)+'</p>'
  }).join('')
}
function previewMarkup(t,name,tab){
  const tabs=['目录结构','目标.md',t.doc||'说明文档.md']
  const nav='<div class="bar docTabs">'+tabs.map((title,i)=>B(E(title),'pickTemplateTab('+i+')',i===tab?'current':'',i===0?'folder-tree':'file-text')).join('')+'</div>'
  if(!tab)return nav+templateTree(t,LoopPaths.folder(name))
  const doc=templateDocuments(t,name)[tab-1]
  return nav+'<div class="previewDoc"><div class="docPaper"><div class="docTitle">'+I('file-text')+E(doc.file)+
    B(showSource?'查看排版':'查看源码','toggleSource(this)','mut push')+'</div>'+
    '<div class="mdFormatted" '+(showSource?'hidden':'')+'>'+formattedDoc(doc.text)+'</div>'+
    '<pre class="mdSource" '+(showSource?'':'hidden')+'>'+E(doc.text)+'</pre></div></div>'
}
function pickTemplateTab(i){
  if(dlg.open&&$('#projectPreview')){
    projectTab=i
    previewProject()
    LoopFX.play($('#projectPreview'),'preview')
    return
  }
  templateTab=i
  drawTemplatePreview()
}
function drawTemplatePreview(animate=true){
  const t=templateDraft||presets()[templateIndex]
  if(!t||!$('#tplPreview'))return
  const sample=exampleName.trim()||t.ideas?.[0]||templateExamples[t.c]||'我的新项目'
  const tool=toolById(t.tool)
  const actions=templateDraft?'<span class="livePreview">'+I('eye')+'实时预览</span>':
    '<div class="tplActions">'+(t.id?B('编辑','templateEdit('+templateIndex+')','outline','pencil'):'')+
    B('复制','templateEdit('+templateIndex+',true)','outline','copy')+B('使用模板','useTemplate('+templateIndex+')','primary','arrow-up-right')+'</div>'
  const top='<div class="tplPreviewHead">'+templateIcon(t)+'<div><h2>'+E(t.name||'未命名模板')+'</h2><small>'+E(cats[t.c])+' · '+t.dirs.length+' 个目录 · 2 份文档</small></div>'+actions+'</div>'+
    (t.scene&&!templateDraft?'<div class="sceneBrief">'+I('flag')+E(t.finish)+B('换个选题','nextExample()','push','shuffle')+'</div>':'')
  const path=[localLoop.root,cats[t.c],LoopPaths.folder(sample)].join('\\')
  const shortPath=localLoop.root.length<=32?path:'…\\'+labelPath(localLoop.root)+path.slice(localLoop.root.length)
  const preview='<div class="tplPath">'+I('folder-closed')+'<span title="'+E(path)+'">'+E(shortPath)+'</span></div>'+
    previewMarkup(t,sample,templateTab)+'<div class="tplFoot">'+I(tool?'square-terminal':'info')+E(tool?'创建后启动 '+tool.name:'仅预览，未在磁盘创建文件')+'</div>'
  const box=$('#tplPreview')
  if(!$('#exampleGoal')){
    box.innerHTML='<div id="previewHead"></div><div class="exampleField"><label for="exampleGoal">示例目标</label>'+
      '<input id="exampleGoal" maxlength="100" value="'+E(exampleName)+'" placeholder="'+E(sample)+'"></div><div id="previewBody"></div>'
    $('#exampleGoal').oninput=e=>{exampleName=e.target.value;drawTemplatePreview(false)}
  }
  $('#exampleGoal').placeholder=t.ideas?.[0]||templateExamples[t.c]||'我的新项目'
  $('#previewHead').innerHTML=top
  $('#previewBody').innerHTML=preview
  lucide.createIcons();LoopFX.mark(box)
  if(animate)LoopFX.play($('#previewBody'),'preview')
}
function useTemplate(i){
  const picked=presets()[i]
  create(null,null,exampleName.trim()||picked.ideas?.[0]||'')
  $('#cc').value=i
  preview();$('#name').focus()
}
function templateEdit(i=-1,copy=false){
  const t=presets()[i]||{name:'',c:0,dirs:['参考资料','工作区','成果'],doc:'工作说明.md',guide:'目标：{{目标}}\n创建于 {{日期}}',sections:['完成条件']}
  templateDraft=structuredClone(t)
  templateDraft.base=copy?'':JSON.stringify(t)
  if(copy||!t.id)delete templateDraft.id
  if(copy)templateDraft.name+=' · 副本'
  templateTab=0;settingsDirty=true
  render();$('#tplName').focus();$('#tplName').select()
}
function cancelTemplate(){
  templateDraft=null;settingsDirty=false;templateTab=0
  render()
}
function saveTemplate(){run(async()=>{
  if(pendingWrite)return
  const p=preferences(),t=readTemplateForm()
  if(!t.name)throw Error('请填写模板名称')
  if(presets().some(v=>(!t.id||v.id!==t.id)&&t.name===v.name))throw Error('模板名称已存在，请换一个名称')
  if(t.id){
    const j=p.templates.findIndex(v=>v.id===t.id)
    if(j<0)throw Error('模板已移除，请重新打开模板库')
    if(JSON.stringify(p.templates[j])!==t.base)throw Error('这个模板已在其他页面更改，请取消编辑后重新打开')
    p.templates[j]=t
  }else{t.id=crypto.randomUUID();p.templates.push(t)}
  delete t.base
  await putPreferences(p,false,false)
  templateIndex=presets().findIndex(v=>v.id===t.id)
  templateQuery=''
  cancelTemplate();toast('已保存模板')
})}
function deleteTemplate(){run(async()=>{
  if(!templateDraft?.id||!await LoopFX.confirm('删除这个模板？已有项目和文件会保留。'))return
  const p=preferences()
  p.templates=p.templates.filter(v=>v.id!==templateDraft.id)
  await putPreferences(p,false,false)
  resetTemplateView();settingsDirty=false;render();toast('已删除模板')
})}

let projectTab=0
function projectDialog(id,d,n){
  projectTab=0
  const x=tasks[id],reuse=x&&!x.idea
  const selected=x?Math.max(0,presets().findIndex(v=>x.templateId?templateKey(v)===x.templateId:v.c===x.c)):0
  const title=x?.idea?'转为项目':reuse?'基于成果新建':'新建项目'
  const value=x?x.name+(reuse?' · 副本':''):n
  modal(title,'<section id="projectSetup"><label for="name">项目目标</label>'+input('name',value).replace('<input','<input placeholder="给这个项目起个名字"')+
    '<div class="projectFields"><div><label for="taskCategory">保存到</label><div class="flex"><select aria-label="一级目录" id="taskCategory">'+
    options(cats.map(E),x?.c??presets()[selected].c)+'</select>'+iconBtn('plus','新增一级目录','newCategory()','outline')+'</div></div>'+
    '<div><label for="cc">文件夹模板</label><select id="cc">'+presetOptions(selected)+'</select></div>'+
    '<div><label for="tt">创建后打开</label><select id="tt" aria-label="创建后打开工具"></select></div></div>'+
    '<div id="dir"><details><summary><span class="targetPath">'+I('folder-tree')+'<span><b id="projectPath"></b><small id="projectFiles"></small></span></span>'+
    '<span class="moreStructure">查看预览</span></summary><div id="projectPreview"></div></details></div>'+
    '<small id="openHint"></small><details class="newTags"><summary>'+I('tag')+'添加标签'+(x?.idea?tagBadges(x.tags,3):'')+'</summary>'+tagField()+'</details></section>'+
    bottom(B('创建并排期','submitTask('+id+','+(d??0)+')','outline','calendar')+
    B('创建目录','submitTask('+id+',null)','primary','folder-plus')))
  const select=$('#taskCategory')
  mountTags(x?.idea?x.tags:[])
  select.dataset.index=selected
  select.onchange=()=>{select.dataset.manual='1';preview()}
  $('#cc').onchange=()=>{projectTab=0;preview()}
  $('#name').oninput=()=>{$('#name').setCustomValidity('');preview()}
  preview()
  $('#name').focus()
  if(x?.folder)reuseOptions(x)
}
function previewProject(){
  const t=presets()[+$('#cc').value],name=$('#name').value.trim()
  updateToolChoice()
  const dir=cats[taskCategory(t)]
  $('#projectPath').textContent=name?[localLoop.root,dir,LoopPaths.folder(name)].join('\\'):[localLoop.root,dir].join('\\')
  $('#projectFiles').textContent=t.dirs.length+' 个目录，目标.md 和 '+t.doc+' · 同名自动编号'
  $('#projectPreview').innerHTML=previewMarkup(t,name||'项目名称',projectTab)
  lucide.createIcons()
}

const tagTones=['coral','green','iris','blue','ochre']
function tagTone(text){
  let hash=0
  for(const ch of text)hash=(hash*31+ch.codePointAt(0))%997
  return tagTones[hash%tagTones.length]
}
function allTags(list){
  const counts=new Map()
  for(const x of list)for(const t of x.tags||[])counts.set(t,(counts.get(t)||0)+1)
  return [...counts.keys()].sort((a,b)=>counts.get(b)-counts.get(a)||a.localeCompare(b,'zh-CN'))
}
function tagBadges(tags=[],limit=10){
  return tags.slice(0,limit).map(t=>'<span class="tagPill '+tagTone(t)+'" title="'+E(t)+'">'+E(t)+'</span>').join('')+
    (tags.length>limit?'<small class="tagOverflow">+'+(tags.length-limit)+'</small>':'')
}
function tagField(){
  return '<div class="tagField"><label for="tagsEdit">标签</label><div class="tagInput" onclick="document.getElementById(&quot;tagsEdit&quot;).focus()">'+
    '<span id="chosenTags"></span><input id="tagsEdit" aria-describedby="tagHelp" autocomplete="off" placeholder="输入标签，按回车添加"></div>'+
    '<small id="tagHelp">支持回车、空格或逗号分隔</small><div id="suggestTags"></div></div>'
}
function mountTags(tags=[]){
  const field=$('#tagsEdit')
  field.chosen=[...new Set(tags||[])]
  let composing=false
  field.addEventListener('compositionstart',()=>{composing=true})
  field.addEventListener('compositionend',()=>{composing=false;tagInputChanged()})
  field.oninput=()=>{if(!composing)tagInputChanged()}
  field.onkeydown=e=>{
    if(composing||e.isComposing||e.keyCode===229)return
    if(e.key==='Enter'||e.key===','||e.key==='，'||e.key===' '){
      e.preventDefault();addTags()
    }else if(e.key==='Backspace'&&!field.value&&field.chosen.length){e.preventDefault();removeTag(field.chosen.length-1)}
  }
  drawTags()
}
const parseTags=text=>text.split(/[，,\s]+/).map(s=>s.replace(/^#+/,'').trim()).filter(Boolean)
function readTags(){
  const field=$('#tagsEdit')
  return [...new Set([...field.chosen,...parseTags(field.value)])]
}
function tagInputChanged(){
  const field=$('#tagsEdit')
  if(/[，,\s]/.test(field.value)){
    const parts=field.value.split(/[，,\s]+/),last=parts.pop()
    field.chosen=[...new Set([...field.chosen,...parseTags(parts.join(','))])]
    field.value=last
  }
  drawTags()
}
function addTags(s){
  const field=$('#tagsEdit')
  if(s)field.value=s
  field.chosen=readTags();field.value='';field.focus()
  drawTags()
  LoopFX.play($('#chosenTags').lastElementChild,'tag')
}
function removeTag(i){
  const field=$('#tagsEdit')
  field.chosen.splice(i,1)
  drawTags();field.focus()
}
function drawTags(){
  const field=$('#tagsEdit')
  $('#chosenTags').innerHTML=field.chosen.map((t,i)=>'<button type="button" class="tagPill '+tagTone(t)+'" aria-label="移除标签 '+E(t)+'" onclick="removeTag('+i+')">'+E(t)+I('x')+'</button>').join('')
  field.placeholder=field.chosen.length?'继续添加':'输入标签，按回车添加'
  const known=allTags(tasks.filter(x=>!x.deleted))
  const choices=[...new Set([...known,'待确认','高优先级','可复用','个人','工作','AI'])].filter(t=>
    !field.chosen.includes(t)&&t.toLowerCase().includes(field.value.trim().replace(/^#/,'').toLowerCase())).slice(0,7)
  $('#suggestTags').innerHTML=choices.length?'<small>'+(field.value?'匹配标签':'推荐标签')+'</small>'+choices.map(t=>
    '<button type="button" class="suggestion" data-tag="'+E(t)+'" onclick="addTags(this.dataset.tag)">'+I('plus')+E(t)+'</button>').join(''):''
  lucide.createIcons()
}
function editTags(id){
  const x=tasks[id]
  modal('编辑标签','<div class="editContext">'+projectImage(x)+'<strong>'+E(x.name)+'</strong></div>'+tagField()+
    bottom(B('取消','detail('+id+')','outline')+B('保存标签','saveTags('+id+')','primary','check')))
  mountTags(x.tags)
  $('#tagsEdit').focus()
}
async function saveTags(id){
  tasks[id].tags=readTags()
  if(await save('已保存标签'))detail(id)
}

let sceneIndex=0,topicIndex=0,exploring=false
function showScenes(){
  exploring=true
  go(4)
  $('#sceneDeck')?.scrollIntoView({block:'nearest'})
}
function ideaExplorer(){
  if(!sceneList().length)return ''
  return '<details id="sceneDeck" '+(exploring?'open':'')+' ontoggle="exploring=this.open"><summary>找点灵感 · '+sceneList().length+' 个场景</summary>'+
    '<div class="sceneChoices">'+sceneList().map((s,i)=>B(E(s.name),'pickScene('+i+')',i===sceneIndex?'current':'',s.icon)).join('')+'</div>'+
    '<section id="sceneSample">'+sceneCard()+'</section></details>'
}
function sceneCard(){
  const s=sceneList()[sceneIndex],name=s.ideas[topicIndex]
  const saved=ideas().some(x=>x.templateId===s.scene&&x.name===name)
  return '<div class="flex"><small>'+E(s.name)+'　·　'+(s.scene==='scene:experiment'?'每天 ':'')+s.minutes+' 分钟</small>'+
    B('换个选题','pickScene(sceneIndex,true)','push','shuffle')+'</div><h2>'+E(name)+'</h2><p>'+E(s.first)+'</p><p class="mut">交付　'+E(s.finish)+'</p><div class="sceneActions">'+
    (saved?'<span>已记下</span>':B('记下灵感','saveTopic(this)','outline','bookmark'))+
    B('用这个选题','startTopic()','primary','arrow-up-right')+'</div>'
}
function pickScene(i,next=false){
  sceneIndex=i
  topicIndex=next?(topicIndex+1)%sceneList()[i].ideas.length:0
  document.querySelectorAll('.sceneChoices button').forEach((b,j)=>b.classList.toggle('current',i===j))
  const card=$('#sceneSample')
  card.innerHTML=sceneCard()
  lucide.createIcons();LoopFX.play(card,'preview')
}
async function saveTopic(button){
  const s=sceneList()[sceneIndex]
  button.disabled=true
  try{
    if(await persistIdea(s.ideas[topicIndex],s.scene)){
      const card=$('#sceneSample')
      if(card){card.innerHTML=sceneCard();lucide.createIcons()}
    }
  }finally{button.disabled=false}
}
function startTopic(){
  const s=sceneList()[sceneIndex]
  const saved=ideas().find(x=>x.templateId===s.scene&&x.name===s.ideas[topicIndex])
  if(saved)return create(saved.id)
  create(null,null,s.ideas[topicIndex])
  $('#cc').value=presets().findIndex(t=>t.scene===s.scene)
  preview()
  $('#name').select()
}
function nextExample(){
  const t=presets()[templateIndex]
  exampleName=t.ideas[(t.ideas.indexOf(exampleName.trim()||t.ideas[0])+1)%t.ideas.length]
  $('#exampleGoal').value=exampleName
  drawTemplatePreview()
}
