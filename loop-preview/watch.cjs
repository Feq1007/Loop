const fs=require('node:fs')
const path=require('node:path')
const {excluded}=require('./assets.cjs')
const visible=rel=>!rel.split(/[\\/]/).some(part=>excluded.test(part))
const ignore=new Set(['node_modules','.git','.venv','__pycache__','.cache'])
async function scan(root){
  if(!(await fs.promises.lstat(root)).isDirectory())throw Error('目录已移动或不可访问')
  const files=new Map(),pending=['']
  let bytes=0
  while(pending.length){
    const dir=pending.pop()
    for(const entry of await fs.promises.readdir(path.join(root,dir),{withFileTypes:true})){
      if(entry.isSymbolicLink()||ignore.has(entry.name)||excluded.test(entry.name))continue
      const rel=path.join(dir,entry.name)
      if(entry.isDirectory()){pending.push(rel);continue}
      if(!entry.isFile())continue
      const stat=await fs.promises.lstat(path.join(root,rel))
      if(!stat.isFile())continue
      files.set(rel,[stat.size,stat.mtimeMs])
      bytes+=stat.size
    }
  }
  return {files,bytes}
}
function monitor(db){
  db.exec('CREATE TABLE IF NOT EXISTS snapshots(path TEXT PRIMARY KEY,body TEXT NOT NULL)')
  const jobs=new Map(),queue=new Set()
  let running=0
  function pump(){
    while(queue.size&&running<3){
      const job=queue.values().next().value
      queue.delete(job)
      if(job.busy){job.again=true;continue}
      running++;job.busy=true
      update(job).finally(()=>{running--;job.busy=false;if(job.again&&jobs.get(job.dir)===job)queue.add(job);job.again=false;pump()})
    }
  }
  function schedule(job){queue.add(job);pump()}
  function listen(job){
    if(job.watcher)return
    try{
      job.watcher=fs.watch(job.dir,{recursive:true},(_,file)=>{
        if(file&&file.split(path.sep).some(x=>ignore.has(x)))return
        if(!job.timer)job.timer=setTimeout(()=>{job.timer=null;schedule(job)},450)
      })
      job.watcher.on('error',()=>{job.watcher?.close();job.watcher=null})
    }catch{} // periodic reconciliation also covers unavailable watchers
  }
  async function update(job){
    try{
      const {files,bytes}=await scan(job.dir)
      if(jobs.get(job.dir)!==job)return
      listen(job)
      const old=job.files,changes=[]
      if(old){
        for(const [file,[size,time]] of files){
          const before=old.get(file)
          if(!before||before[0]!==size||before[1]!==time)changes.push({file,type:before?'修改':'新增',time,size})
        }
        for(const file of old.keys())if(!files.has(file))changes.push({file,type:'移除',time:Date.now()})
      }
      if(!old||changes.length||job.info.error){
        const seen=Date.now()
        const added=changes.filter(x=>visible(x.file)).sort((a,b)=>b.time-a.time).slice(0,100).map(x=>({...x,seen}))
        const history=[...added,...(job.info.history||[]).filter(x=>visible(x.file))].slice(0,100)
        const info={bytes,count:files.size,history,recent:[...files].sort((a,b)=>b[1][1]-a[1][1]).slice(0,10).map(([file,[size,time]])=>({file,time,size}))}
        db.prepare('INSERT OR REPLACE INTO snapshots VALUES(?,?)').run(job.dir,JSON.stringify({info,files:[...files]}))
        job.files=files;job.info=info
      }
    }catch(e){
      job.info={...job.info,error:'目录已移动、被删除或无法完整读取，请检查路径和权限'}
      job.watcher?.close();job.watcher=null
    }
  }
  function follow(dirs){
    const wanted=new Set(dirs)
    for(const [dir,j] of jobs)if(!wanted.has(dir)){
      clearTimeout(j.timer);j.watcher?.close();jobs.delete(dir);queue.delete(j)
    }
    for(const dir of wanted)if(!jobs.has(dir)){
      const row=db.prepare('SELECT body FROM snapshots WHERE path=?').get(dir)
      const prior=row&&JSON.parse(row.body)
      if(prior){
        for(const key of ['history','recent'])prior.info[key]=(prior.info[key]||[]).filter(x=>visible(x.file))
      }
      const job={dir,files:prior?new Map(prior.files):null,info:prior?.info||{pending:true}}
      jobs.set(dir,job);schedule(job)
    }
  }
  const refresh=()=>{for(const j of jobs.values())schedule(j)}
  const interval=setInterval(refresh,60000)
  return {follow,refresh,status:()=>Object.fromEntries([...jobs].map(([p,j])=>[p,j.info])),close(){clearInterval(interval);follow([])}}
}
module.exports={monitor}
