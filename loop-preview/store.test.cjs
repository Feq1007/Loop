const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const temp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'loop-regression-'))
process.env.LOOP_DATA=path.join(temp,'data')
const root=path.join(temp,'projects'),folder=path.join(root,'已有项目')
const {openStore}=require('./store.cjs')
const wait=ms=>new Promise(r=>setTimeout(r,ms))
let db
const call=(a,b={})=>db.handle(a,b)
async function until(fn){
  for(let i=0;i<60;i++){if(fn(call('activity').items[folder]))return;await wait(100)}
  throw Error(JSON.stringify(call('activity')))
}
async function run(){
  fs.mkdirSync(folder,{recursive:true})
  const file=path.join(folder,'笔记.md')
  fs.writeFileSync(file,'a')
  db=openStore(root)
  assert.deepEqual(call('activity').found,[folder])
  const nested=path.join(root,'开发','2026-01-02_外部项目')
  fs.mkdirSync(nested,{recursive:true})
  for(const found of [call('activity').found,call('list',{folder:root}).folders]){
    assert.ok(found.includes(nested)&&!found.includes(path.dirname(nested)))
  }
  const state={tasks:[{id:0,name:'测试',c:0,folder,d:0,len:60}],epoch:20000,revision:0}
  for(const invalid of [{idea:false,folder:null},{idea:true,folder},{idea:true,folder:null,done:0}]){
    const task={...state.tasks[0],c:null,...invalid}
    assert.throws(()=>call('save',{...state,tasks:[task]}),/任务格式有误/)
  }
  call('save',state)
  assert.throws(()=>call('save',state))
  await until(x=>x.count===1)
  fs.appendFileSync(file,'b')
  await until(x=>x.history[0]?.type==='修改')
  const extra=path.join(folder,'新增.txt')
  fs.writeFileSync(extra,'c')
  await until(x=>x.count===2)
  db.close()
  fs.unlinkSync(extra)
  db=openStore(root)
  await until(x=>x.count===1&&x.history[0]?.type==='移除')
  const fileName=call('backup').files[0]
  assert.ok(fileName)
  call('save',{...state,revision:1,tasks:[]})
  assert.equal(call('restore',{revision:2,file:fileName}).tasks.length,1)
  assert.ok(call('backups').files.length>=2)
  assert.equal(fs.readFileSync(file,'utf8'),'ab')
  await until(x=>x.count===1)
  fs.renameSync(folder,folder+'2')
  call('rescan')
  await until(x=>x.error)
  assert.deepEqual(new Set(call('activity').found),new Set([folder+'2',nested]))
  assert.equal(call('state').tasks.length,1)
  const old=call('state'),base={epoch:old.epoch+1,revision:old.revision}
  for(const name of ['  ',null,'长'.repeat(91)]){
    assert.throws(()=>call('capture',{...base,name}),/灵感内容或日期无效/)
  }
  assert.deepEqual(call('state'),old)
  const {item,revision}=call('capture',{...base,name:'  临时灵感  ',folder,c:0})
  assert.equal(item.name,'临时灵感')
  assert.ok(item.idea&&item.c===null&&!item.folder&&item.d===1)
  assert.equal(revision,old.revision+1)
  const updated=call('capture',{...base,name:'另一个窗口'}).state
  assert.deepEqual(updated.tasks[0],old.tasks[0])
  assert.deepEqual(updated.tasks.slice(1).map(x=>x.id),[1,2])
  assert.throws(()=>call('save',old),/其他页面已更新/)
  const copy=call('backup').files[0]
  const cleared=call('save',{...updated,tasks:[]})
  assert.deepEqual(call('restore',{file:copy,revision:cleared.revision}).tasks,updated.tasks)
  console.log('PASS SQLite, append-only capture, revisions, backup/restore, live and offline changes, missing folder')
}
run().finally(()=>db?.close())
