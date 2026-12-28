const box=require('./toolbox.cjs')
const assets=require('./assets.cjs')
const fs = require('node:fs')
const path = require('node:path')
const {spawnSync} = require('node:child_process')
const root = path.resolve(process.env.LOOP_ROOT || path.join(require('node:os').homedir(), 'Loop'))
const templates = [
  ['开发',['src','tests','docs','成果'],'AGENTS.md','先阅读目标.md，确认需求边界和运行环境。代码放入 src，自动化测试放入 tests，在 docs 记录启动步骤。提交前运行测试并记录结果。',['用户场景','技术约束','验收用例','运行与测试命令']],
  ['设计',['参考','源文件','导出','成果'],'设计简报.md','整理参考图并注明来源。在源文件中保留可编辑版本，导出目录按尺寸存放预览，确认后将最终版本放入成果。',['受众与使用场景','尺寸与平台','配色与字体','交付格式']],
  ['内容',['选题','脚本','素材','剪辑','成果'],'创作大纲.md','明确读者与发布平台，在脚本目录写初稿，核对素材授权和事实。将审核通过的成稿放入成果。',['核心观点','开场与结构','素材清单与授权','发布前检查']],
  ['调研',['来源','原始数据','分析','成果'],'调研计划.md','在来源中记录链接、作者和访问日期。保留原始数据，分析时区分事实和推断，在成果报告中注明证据与局限。',['关键问题','样本与方法','证据与反例','结论和不确定性']]
].map(([name,dirs,doc,guide,sections])=>({name,dirs,doc,guide,sections}))
const LoopPaths=require('./paths.js')
const {templateDocuments}=require('./template.js')
const {scenes,sceneById,sceneCategories}=require('./scenes.cjs')
function create(name,c,base=root,t=templates[c]){
  const groups=store?.groups()||sceneCategories(LoopPaths.categories)
  if(typeof name!=='string'||!name.trim()||name.length>100||!Number.isInteger(c)||!groups[c]||!t)throw Error('目标或模板无效')
  fs.mkdirSync(base,{recursive:true})
  const group=path.join(base,groups[c])
  try{fs.mkdirSync(group)}catch(e){if(e.code!=='EEXIST')throw e}
  if(!fs.lstatSync(group).isDirectory()||fs.existsSync(path.join(group,'目标.md'))||store?.config().root===base&&store.isProject(group))throw Error('分类目录已被项目或链接占用，请检查 '+group)
  const stem=LoopPaths.folder(name)
  let folder
  for(let n=1;n<=1000;n++){
    folder=path.join(group,stem+(n===1?'':' ('+n+')'))
    try {fs.mkdirSync(folder);break} catch(e){if(e.code!=='EEXIST'||n===1000)throw e}
  }
  try {
    for(const d of t.dirs)fs.mkdirSync(path.join(folder,d),{recursive:true})
    for(const {file,text} of templateDocuments(t,name))fs.writeFileSync(path.join(folder,file),text,{flag:'wx'})
    return folder
  }catch(e){throw Error('初始化未完成，请检查 '+folder+' '+e.message)}
}
let store
function validate(folder){
  if(store)return store.linked(folder)
  if(typeof folder!=='string'||path.resolve(folder)!==folder||(path.dirname(folder)!==root&&!(path.dirname(path.dirname(folder))===root&&LoopPaths.categories.includes(path.basename(path.dirname(folder)))))||!fs.existsSync(folder)||fs.lstatSync(folder).isSymbolicLink()||!fs.statSync(folder).isDirectory()||!fs.existsSync(path.join(folder,'目标.md')))throw Error('找不到 Loop 任务目录')
}

function explore(folder,workspace=false,rel=null){
  if(!workspace)validate(folder)
  else if(!fs.existsSync(folder)||!fs.statSync(folder).isDirectory())throw Error('工作根目录还不存在，可在设置中更改或创建项目后再打开')
  const args=rel==null?[folder]:['/select,',assets.locate(folder,rel)]
  return new Promise((resolve,reject)=>{
    const child=require('node:child_process').spawn(path.join(process.env.SystemRoot,'explorer.exe'),args,{stdio:'ignore'})
    child.once('error',()=>reject(Error('无法启动文件资源管理器')))
    child.once('spawn',()=>{ child.unref(); resolve({opened:true}) })
  })
}
function launch(folder){
  validate(folder)
  const r=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
    "$ErrorActionPreference='Stop'; $exe=(Get-Command agy.exe -CommandType Application).Source; $p=Start-Process -FilePath $exe -WorkingDirectory $env:LOOP_TASK_DIR -PassThru; if($p.WaitForExit(850)){throw 'agy exited'}; $p.Id"],
    {env:{...process.env,LOOP_TASK_DIR:folder},windowsHide:true,encoding:'utf8',timeout:12000})
  if(r.status!==0)throw Error('agy 启动失败，请检查安装、PATH 和终端设置。可在任务详情中重试。')
  return Number(r.stdout.trim())
}
module.exports={create,launch,templates}
if(require.main===module){
  const host='127.0.0.1',port=Number(process.env.LOOP_PORT||47832),origin='http://'+host+':'+port
  const shortcut=require('./shortcut.cjs').shortcuts(()=>{
    spawnSync('cmd.exe',['/d','/c','start','',origin+'/#capture'],{windowsHide:true})
  })
  const settings=()=>store.config().prefs||{custom:[],pins:[],templates:[],hotkey:process.env.LOOP_PORT?'':'Ctrl+Alt+L'}
  const toolsState=()=>({prefs:settings(),hotkeyStatus:shortcut.status(),...box.inventory(settings())})
  function ready(){
    console.log('Loop '+origin+' · '+root)
    if(process.argv.includes('--open')){
      const result=spawnSync('cmd.exe',['/d','/c','start','',origin+'/'],{windowsHide:true})
      if(result.status!==0){console.error('请手动打开 '+origin);process.exitCode=1}
    }
  }
  const desktopScripts=['time.js','timer.js','assets.js','schedule.js','planner.js','extensions.js','template.js','manage.js','activity.js','workbench.js','workspace.js']
  const desktopStyles=['workbench.css','manage.css']
  const clientConfig='window.localLoop='+JSON.stringify({templates,scenes,explorer:true,sqlite:1,assets:1,timer:2,planner:1,extensions:2,motion:1,paths:2,capture:2,desk:1})+';'
  const server=require('node:http').createServer(async(req,res)=>{
    res.setHeader('Content-Security-Policy',"frame-ancestors 'none'; img-src 'self' blob: data:; media-src 'self' blob:; frame-src 'self' blob:; default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'")
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    if(req.headers.host!==host+':'+port)return res.writeHead(403).end()
    const file=req.url==='/'?'index.html':req.url.slice(1)
    if(req.method==='GET'&&file==='favicon.ico')return res.writeHead(204).end()
    if(req.method==='GET'&&['index.html','paths.js','motion.css','motion.js','app.js','icons.js','style.css',...desktopScripts,...desktopStyles].includes(file)){
      let body=fs.readFileSync(path.join(__dirname,file),'utf8')
      if(file==='index.html')body=body
        .replace('<body>',desktopStyles.map(src=>'<link rel="stylesheet" href="'+src+'">').join('')+'<body class="workbench">')
        .replace('</body>',desktopScripts.map(src=>'<script src="'+src+'"></script>').join('')+'</body>')
        .replace('<script','<script>'+clientConfig+'</script><script')
      return res.writeHead(200,{'Content-Type':({'html':'text/html','js':'text/javascript','css':'text/css'})[file.split('.').pop()]+'; charset=utf-8'}).end(body)
    }
    if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return res.writeHead(403).end()
    try{
      let data=''
      req.setEncoding('utf8')
      for await(const chunk of req){data+=chunk;if(data.length>8388608)throw Error('请求过长')}
      const b=JSON.parse(data),{name,c,folder}=b
      res.setHeader('Content-Type','application/json')
      if(file==='reveal')return res.end(JSON.stringify(await explore(folder,false,b.rel)))
      if(file==='explore-root')return res.end(JSON.stringify(await explore(store.config().root,true)))
      if(file==='tools')return res.end(JSON.stringify(toolsState()))
      if(file==='category'){
        const {categories,revision}=store.addCategory(name,b.revision,settings())
        return res.end(JSON.stringify({categories,revision,prefs:settings()}))
      }
      if(file==='preferences'){
        store.check(b.revision)
        const previous=settings(),prefs=box.checkPrefs(b.prefs,store.groups().length)
        if(previous.hotkey!==prefs.hotkey||b.retry)await shortcut.set(prefs.hotkey)
        try{
          const result=store.preferences(prefs,b.revision)
          return res.end(JSON.stringify({...toolsState(),revision:result.revision}))
        }catch(e){await shortcut.set(previous.hotkey);throw e}
      }
      if(file==='tool'){
        const tool=box.inventory(settings()).items.find(t=>t.id===b.id)
        if(folder)store.linked(folder)
        if(!b.showFolder&&tool?.program!==b.program)throw Error('程序入口已更改，请刷新确认')
        return res.end(JSON.stringify(await box.startTool(tool,folder,b.showFolder)))
      }
      const make=()=>{
        const template=b.templateId?(sceneById.get(b.templateId)||settings().templates.find(t=>t.id===b.templateId)):templates[b.builtin??c]
        if(!template||(!b.templateId&&!Number.isInteger(b.builtin??c)))throw Error('模板已改变，请刷新')
        return create(name,c,store.config().root,template)
      }
      if(file==='catalog'||file==='preview'){
        store.linked(folder)
        if(file==='preview')return assets.preview(folder,b.rel,res)
        return res.end(JSON.stringify(await assets.catalog(folder)))
      }
      if(file==='create'&&b.files?.length){
        store.check(b.revision)
        store.linked(b.source)
        const dest=assets.copySelected(b.source,b.files,make)
        return res.end(JSON.stringify({folder:dest}))
      }
      if(!['explore','create','open'].includes(file))return res.end(JSON.stringify(store.handle(file,b)))
      if(file==='create')store.check(b.revision)
      res.end(JSON.stringify(file==='explore'?await explore(folder):file==='create'?{folder:make()}:{pid:launch(folder)}))
    }catch(e){res.writeHead(400).end(JSON.stringify({error:e.message}))}
  })
  server.once('error',async err=>{
    if(err.code!=='EADDRINUSE')throw err
    try{
      const response=await fetch(origin+'/',{redirect:'error',signal:AbortSignal.timeout(3000)})
      const html=await response.text()
      if(response.ok && html.includes(clientConfig)){
        console.log('Loop 已在运行，复用本地服务。')
        return ready()
      }
    }catch{}
    console.error('端口 47832 已被占用，无法确认是当前工作目录的 Loop 服务。请关闭旧服务后重试。')
    process.exitCode=1
  })
  server.listen(port,host,()=>{store=require('./store.cjs').openStore(root)
    shortcut.set(settings().hotkey).catch(shortcut.failed)
    const checkDue=()=>store.notify().catch(e=>console.warn(e.message))
    checkDue()
    setInterval(checkDue,15000)
    ready()})
}
