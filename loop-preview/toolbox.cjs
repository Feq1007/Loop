const fs=require('node:fs')
const path=require('node:path')
const {spawn}=require('node:child_process')
const center=process.env.LOOP_TOOLS||'D:/1.workplatform/10_工具目录'
const read=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''))
const exists=(p,dir=false)=>{try{return dir?fs.statSync(p).isDirectory():fs.statSync(p).isFile()}catch{return false}}
const exe=p=>typeof p==='string'&&/^[a-z]:[\\/].+\.exe$/i.test(p)&&exists(p)
const norm=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'')
const editors=new Set(['inst-vscode','inst-antigravity','inst-trae','inst-qoder','inst-pycharm'])
function programs(folder){
  try{return fs.readdirSync(folder,{withFileTypes:true}).filter(f=>f.isFile()&&/\.exe$/i.test(f.name)&&!/^(unins|update|setup|repair)/i.test(f.name)).map(f=>path.join(folder,f.name))}catch{return []}
}
function inventory(prefs={}){
  const dir=prefs.center||center,items=[],errors=[],seen=new Set()
  let catalog={}
  try{catalog=read(path.join(dir,'software-catalog.json'))}catch{errors.push('未读取到已安装软件索引')}
  function register(meta,local=''){
    const id=meta.id
    if(!id||seen.has(id))return
    seen.add(id)
    const external=meta.externalPath||''
    const base=exists(external,true)?external:local||external
    const entry=meta.entry?path.resolve(base,meta.entry):''
    const folder=exists(base,true)?path.resolve(base):exe(external)?path.dirname(external):''
    const candidates=programs(folder)
    const alias={'inst-vscode':'code','inst-potplayer':'potplayermini64','inst-pycharm':'pycharm64','inst-idm':'idman','inst-wechat-devtool':'wechatdevtools','inst-powershell7':'pwsh','inst-epic':'epicgameslauncher'}
    const names=[norm(id.replace(/^inst-/,'')),norm(meta.name),alias[id]].filter(Boolean)
    const match=candidates.find(p=>names.includes(norm(path.basename(p,'.exe'))))
    const program=[entry,external,match].find(exe)||''
    const terminal=/cli|mcp/i.test(meta.type||'')
    items.push({id,name:meta.name||id,group:meta.group||'other',description:meta.description||'',tags:Array.isArray(meta.tags)?meta.tags:[],folder,program,candidates,mode:editors.has(id)?'folder':terminal?'cwd':'app',origin:local?'工具目录':'软件索引'})
  }
  let dirs=[]
  try{dirs=fs.readdirSync(dir,{withFileTypes:true})}catch{errors.push('无法访问工具目录')}
  for(const d of dirs){
    if(!d.isDirectory()||d.name.startsWith('.'))continue
    const base=path.join(dir,d.name),card=path.join(base,'tool.json')
    try{register(exists(card)?read(card):{id:d.name,name:d.name},base)}catch{errors.push(d.name+' 登记信息无效')}
  }
  for(const x of catalog.items||[])register(x)
  const agy=path.join(process.env.LOCALAPPDATA||'','agy','bin','agy.exe')
  if(exe(agy)&&!seen.has('agy'))register({id:'agy',name:'agy CLI',type:'cli',group:'ai',externalPath:agy})
  for(const x of prefs.custom||[]){
    const prev=items.find(t=>t.id===x.id)
    const tool={id:x.id,name:x.name,program:x.program,mode:x.mode,folder:path.dirname(x.program)}
    if(prev)Object.assign(prev,tool,{override:true})
    else items.push({...tool,origin:'自定义',group:'custom',tags:[],candidates:[],override:true})
  }
  for(const x of items){
    x.ready=exe(x.program)
    x.pinned=(prefs.pins||[]).includes(x.id)
  }
  return {center:dir,items,groups:{...catalog.groups,custom:'自定义',other:'其他'},errors}
}
function checkPrefs(p,count=4){
  if(!p||!Array.isArray(p.custom)||!Array.isArray(p.templates)||!Array.isArray(p.pins))throw Error('无效配置')
  if(p.center&&(!/^[a-z]:[\\/]/i.test(p.center)||!exists(p.center,true)))throw Error('工具中心路径不可用')
  for(const x of p.custom){
    if(!x.name?.trim()||!['folder','cwd','app'].includes(x.mode)||!exe(x.program))throw Error('请填写有效的本机 .exe 程序路径')
  }
  for(const t of p.templates){
    if(!t.name?.trim()||!Number.isInteger(t.c)||t.c<0||t.c>=count||!Array.isArray(t.dirs)||!t.dirs.length||!Array.isArray(t.sections)||typeof t.guide!=='string')throw Error('模板缺少名称、分类或目录')
    if(!/\.md$/i.test(t.doc)||/[\\/]/.test(t.doc)||t.doc.toLowerCase()==='目标.md')throw Error('请使用独立的 Markdown 文件名')
    for(const s of [...t.dirs,t.doc]){
      if(s.length>180||s.split(/[\\/]/).some(v=>!v||/[<>:"|?*\x00-\x1f]|[. ]$/.test(v)||/^(con|prn|nul|aux|com\d|lpt\d)(\.|$)/i.test(v)))throw Error('无效目录或文件名：'+s)
    }
    if(t.dirs.some(s=>[t.doc.toLowerCase(),'目标.md'].includes(s.split(/[\\/]/)[0].toLowerCase())))throw Error('目录名与文档冲突')
  }
  if(p.hotkey&&!/^Ctrl\+(Alt|Shift)\+[A-Z0-9]$/.test(p.hotkey))throw Error('快捷键无效')
  return p
}
function startTool(tool,folder,showFolder=false){
  if(!tool)throw Error('工具不存在，请刷新')
  const cwd=tool.mode==='cwd'||tool.mode==='folder'?folder:undefined
  if(showFolder&&!exists(tool.folder,true))throw Error('找不到工具目录')
  if(!showFolder&&!exe(tool.program))throw Error('程序入口失效，请重新配置')
  if(!showFolder&&tool.mode==='cwd'){
    const r=require('node:child_process').spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
      "$ErrorActionPreference='Stop'; $p=Start-Process -FilePath $env:LOOP_EXE -WorkingDirectory $env:LOOP_CWD -PassThru; $p.Id"
    ],{env:{...process.env,LOOP_EXE:tool.program,LOOP_CWD:cwd||tool.folder},windowsHide:true,timeout:10000,encoding:'utf8'})
    if(r.status!==0)throw Error('启动失败，请检查程序路径与工作目录')
    return {pid:Number(r.stdout.trim())}
  }
  const file=showFolder?path.join(process.env.SystemRoot,'explorer.exe'):tool.program
  const args=showFolder?[tool.folder]:tool.mode==='folder'&&folder?[folder]:[]
  return new Promise((resolve,reject)=>{
    const p=spawn(file,args,{cwd:showFolder?undefined:cwd,detached:true,stdio:'ignore',shell:false})
    p.once('error',reject)
    p.once('spawn',()=>{p.unref();resolve({pid:p.pid})})
  })
}
module.exports={inventory,checkPrefs,startTool}
