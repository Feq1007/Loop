const fs=require('node:fs')
const path=require('node:path')
const {DatabaseSync}=require('node:sqlite')
const {randomUUID}=require('node:crypto')
const {homedir}=require('node:os')
const {monitor}=require('./watch.cjs')

function directory(p){
  if(typeof p!=='string'||!path.isAbsolute(p)||p.startsWith('\\\\')||p.includes('\0'))throw Error('请输入本机绝对路径')
  return path.resolve(p)
}
function existing(p){
  const full=directory(p)
  if(!fs.lstatSync(full).isDirectory())throw Error('请选择真实目录，不能使用链接')
  return fs.realpathSync.native(full)
}
const {categories}=require('./paths.js')
const {sceneById,sceneCategories}=require('./scenes.cjs')
function projects(root,known,groups){
  return children(root).flatMap(p=>{
    if(!groups.includes(path.basename(p))||known.has(p.toLowerCase())||fs.existsSync(path.join(p,'目标.md')))return [p]
    return children(p)
  })
}
function children(p){
  return fs.readdirSync(existing(p),{withFileTypes:true}).filter(d=>d.isDirectory()&&!d.name.startsWith('.')&&d.name!=='node_modules').map(d=>path.join(p,d.name))
}
function openStore(initial){
  const home=process.env.LOOP_DATA|| (process.env.LOOP_ROOT?initial+'.loop-data':path.join(homedir(),'.loop-workspace'))
  const backups=path.join(home,'backups')
  fs.mkdirSync(backups,{recursive:true})
  const db=new DatabaseSync(path.join(home,'loop.sqlite'))
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS config(id INTEGER PRIMARY KEY, body TEXT NOT NULL)')
  db.prepare('INSERT OR IGNORE INTO config VALUES(1,?)').run(JSON.stringify({root:initial,revision:0,epoch:0}))
  const config=()=>JSON.parse(db.prepare('SELECT body FROM config').get().body)
  const read=()=>({...config(),categories:groups(),tasks:db.prepare('SELECT body FROM tasks ORDER BY id').all().map(r=>JSON.parse(r.body))})
  const watch=monitor(db)
  function sync(){
    const state=read()
    watch.follow(state.tasks.filter(x=>x.folder&&!x.deleted).map(x=>x.folder))
  }
  function check(rev){
    if(config().revision!==rev)throw Error('其他页面已更新，请刷新后重试')
  }
  const groups=()=>sceneCategories(config().categories||categories)
  function addCategory(raw,revision,prefs){
    check(revision)
    const name=typeof raw==='string'?raw.trim():''
    if(!name||name.length>48||/^[.]|[.]$|[<>:"/\\|?*&\x00-\x1f]|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)|^node_modules$/i.test(name))throw Error('请输入有效的一级目录名，最多 48 个字符，不能包含路径或特殊符号')
    const names=groups()
    if(names.some(n=>n.toLowerCase()===name.toLowerCase()))throw Error('一级目录已存在')
    const base=config().root,folder=path.join(base,name)
    if(read().tasks.some(x=>x.folder?.toLowerCase()===folder.toLowerCase()))throw Error('已有项目使用该目录，请换一个名称')
    fs.mkdirSync(base,{recursive:true})
    try{fs.mkdirSync(folder)}catch(e){
      if(e.code!=='EEXIST')throw e
      if(!fs.lstatSync(folder).isDirectory()||fs.readdirSync(folder).length)throw Error('同名文件或非空目录已存在，请换一个名称')
    }
    const next={...config(),categories:[...names,name],revision:revision+1}
    let templateName=name
    for(let n=2;prefs.templates.some(t=>t.name===templateName);n++)templateName=name+' ('+n+')'
    prefs.templates.push({name:templateName,id:randomUUID(),c:names.length,dirs:['参考资料','工作区','成果'],doc:'工作说明.md',guide:'目标：{{目标}}\n创建于 {{日期}}',sections:['完成条件'],tool:''})
    next.prefs=prefs
    db.prepare('UPDATE config SET body=? WHERE id=1').run(JSON.stringify(next))
    return next
  }
  function preferences(prefs,revision){
    check(revision)
    const next={...config(),prefs,revision:revision+1}
    db.prepare('UPDATE config SET body=? WHERE id=1').run(JSON.stringify(next))
    return next
  }
  function dailyBackup(previous){
    if(!previous.revision)return null
    const day=new Date().toISOString().slice(0,10)
    if(previous.backupDay!==day)backup()
    return day
  }
  function capture({name,epoch,revision,scene}){
    if(typeof name!=='string'||!name.trim()||name.trim().length>90||
      !Number.isSafeInteger(epoch)||!Number.isSafeInteger(revision))throw Error('灵感内容或日期无效')
    // Allocate the id against the latest state, including writes from other capture windows.
    db.exec('BEGIN IMMEDIATE')
    try{
      const next=config(),stale=next.revision!==revision
      const {id}=db.prepare('SELECT COALESCE(MAX(id),-1)+1 AS id FROM tasks').get()
      next.backupDay=dailyBackup(next)
      next.revision++
      if(!id)next.epoch=epoch
      const item={id,name:name.trim(),idea:true,c:null,tool:'',t:null,d:epoch-next.epoch,len:60,done:null}
      if(sceneById.has(scene))item.templateId=scene
      db.prepare('INSERT INTO tasks VALUES(?,?)').run(id,JSON.stringify(item))
      db.prepare('UPDATE config SET body=? WHERE id=1').run(JSON.stringify(next))
      const result=stale?{state:read()}:{item,revision:next.revision}
      db.exec('COMMIT')
      return result
    }catch(e){db.exec('ROLLBACK');throw e}
  }
  function write(state,rev){
    check(rev)
    const {tasks,epoch}=state, root=directory(state.root)
    if(!Array.isArray(tasks)||!Number.isInteger(epoch))throw Error('无效数据')
    const paths=new Set(),names=groups()
    for(const [i,x] of tasks.entries()){
      const uncategorized=x.idea===true&&x.c===null&&!x.folder&&x.done==null
      const hasCategory=Number.isInteger(x.c)&&x.c>=0&&x.c<names.length
      if(x.id!==i||typeof x.name!=='string'||(!uncategorized&&!hasCategory)||!Number.isInteger(x.len)||!Number.isInteger(x.d)||[x.done,x.t,x.actual].some(v=>v!=null&&!Number.isSafeInteger(v)))throw Error('任务格式有误')
      if(x.due!=null&&(!Number.isSafeInteger(x.due)||Math.abs(x.due)>8640000000000000))throw Error('截止时间无效')
      if(x.lead!=null&&![0,5,15,30,60,1440].includes(x.lead))throw Error('提醒时间无效')
      if(x.slots!=null&&(!Array.isArray(x.slots)||x.slots.some((s,i)=>!Number.isSafeInteger(s.a)||!Number.isSafeInteger(s.b)||s.a>=s.b||s.b-s.a>44640||(i&&s.a<x.slots[i-1].b))))throw Error('无效或重叠的任务时段')
      if(x.estimate!=null&&(!Number.isSafeInteger(x.estimate)||x.estimate<=0))throw Error('预估时长无效')
      if(x.started!=null){
        if(x.paused||x.deleted||x.idea||x.busy||x.done!=null||!Number.isSafeInteger(x.started)||x.started<=0)throw Error('只有进行中的项目可以计时')
      }
      if(x.logs!=null&&(!Array.isArray(x.logs)||x.logs.some(l=>l.day==null?
        !Number.isSafeInteger(l.start)||!Number.isSafeInteger(l.end)||l.start>=l.end:
        !Number.isInteger(l.day)||!Number.isSafeInteger(l.ms)||l.ms<0)))throw Error('工时记录无效')
      if(x.folder){
        x.folder=directory(x.folder)
        const key=x.folder.toLowerCase()
        if(paths.has(key))throw Error('已有任务关联该目录，请检查回收站')
        paths.add(key)
      }
    }
    const previous=config()
    const next={categories:names,prefs:previous.prefs,root,revision:rev+1,epoch,backupDay:dailyBackup(previous)}
    db.exec('BEGIN IMMEDIATE')
    try{
      check(rev)
      db.exec('DELETE FROM tasks')
      const put=db.prepare('INSERT INTO tasks VALUES(?,?)')
      for(const x of tasks)put.run(x.id,JSON.stringify(x))
      db.prepare('UPDATE config SET body=? WHERE id=1').run(JSON.stringify(next))
      db.exec('COMMIT')
    }catch(e){db.exec('ROLLBACK');throw e}
    sync()
    return next
  }
  function backup(){
    const filename=new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID().slice(0,8)+'.json'
    fs.writeFileSync(path.join(backups,filename),JSON.stringify(read(),null,2),{flag:'wx'})
    return filename
  }
  function list(){return fs.readdirSync(backups).filter(x=>/^[\dTZ-]+-[a-f0-9]{8}\.json$/.test(x)).sort().reverse()}
  function linked(p){
    if(!read().tasks.some(x=>!x.deleted&&x.folder===p))throw Error('目录未关联到有效任务')
    existing(p)
  }
  function handle(action,b){
    switch(action){
      case 'state':return read()
      case 'capture':return capture(b)
      case 'save':return write({...b,root:config().root},b.revision)
      case 'root':{
        check(b.revision)
        const root=directory(b.root)
        fs.mkdirSync(root,{recursive:true})
        return write({...read(),root:existing(root)},b.revision)
      }
      case 'list':return {folders:directory(b.folder).toLowerCase()===config().root.toLowerCase()
        ?projects(b.folder,new Set(read().tasks.map(x=>x.folder?.toLowerCase())),groups()):children(b.folder)}
      case 'resolve':return {folder:existing(b.folder)}
      case 'backup':backup();return {files:list(),backups}
      case 'backups':return {files:list(),backups}
      case 'restore':{
        check(b.revision)
        if(!list().includes(b.file))throw Error('备份不存在')
        const state=JSON.parse(fs.readFileSync(path.join(backups,b.file),'utf8'))
        backup()
        for(const x of state.tasks){
          if(x.started==null)continue
          const end=fs.statSync(path.join(backups,b.file)).mtime.getTime()
          if(end>x.started)(x.logs??=[]).push({start:x.started,end})
          delete x.started
        }
        write(state,b.revision)
        return read()
      }
      case 'activity':{
        const {root,tasks}=read()
        const known=new Set(tasks.map(x=>x.folder?.toLowerCase()))
        let found=[],warning=''
        try{found=projects(root,known,groups()).filter(x=>!known.has(x.toLowerCase()))}catch{if(fs.existsSync(root)||tasks.some(x=>x.folder))warning='工作根目录不可访问'}
        return {found,warning,items:watch.status(),revision:config().revision}
      }
      case 'rescan':watch.refresh();return {}
      default:throw Error('未知操作')
    }
  }
  sync()
  const notify=require('./reminders.cjs').notifier(db)
  return {handle,check,linked,groups,addCategory,isProject:p=>read().tasks.some(x=>x.folder?.toLowerCase()===p.toLowerCase()),config,preferences,notify:()=>notify(read().tasks),close(){watch.close();db.close()}}
}
module.exports={openStore}
