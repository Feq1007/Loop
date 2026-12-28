const fs=require('fs'),path=require('path'),assert=require('assert/strict')
const root=process.env.LOOP_ROOT=fs.mkdtempSync(path.join(require('os').tmpdir(),'loop-check-'))
const {templates,create,launch}=require('./local.cjs')
for(const [i,t] of templates.entries()){
  const dir=create('../任务:中文?',i)
  assert.equal(path.dirname(dir),path.join(root,t.name))
  assert.match(path.basename(dir),/^\d{4}-\d{2}-\d{2}_/)
  assert.deepEqual(fs.readdirSync(dir).sort(),[...t.dirs,t.doc,'目标.md'].sort())
  assert.ok(fs.readFileSync(path.join(dir,t.doc),'utf8').includes(t.guide))
}
assert.equal(fs.readdirSync(root).length,4)
assert.equal(create('同名',0)+' (2)',create('同名',0))
assert.equal(require('./paths.js').folder('测试',new Date(2026,0,2)),'2026-01-02_测试')
assert.throws(()=>create(' ',1))
assert.throws(()=>launch(path.dirname(root)))
console.log('PASS',root)
if(process.argv.includes('--agy')){
 const server=require('child_process').spawn(process.execPath,[path.join(__dirname,'local.cjs')],{stdio:['ignore','pipe','inherit']})
 server.stdout.once('data',async()=>{
 let b
 try{
 b=await require('playwright').chromium.launch({channel:'chrome'})
 const p=await b.newPage()
 p.on('pageerror',e=>console.log(e.message))
 p.setDefaultTimeout(6000)
 await p.goto('http://127.0.0.1:47832')
 await p.fill('#idea','启动验证 中文')
 await p.click('.hero .primary')
 await p.getByText('转为项目',{exact:true}).click()
 await p.click('dialog .primary')
 await p.getByText('用工具打开',{exact:true}).click()
 await p.fill('#toolQuery','agy CLI')

 await p.locator('.toolRow .outline').first().click()
 await p.click('#launchConfirm .primary')
 await p.waitForSelector('#launchConfirm .primary',{state:'detached'})
 await p.waitForSelector('dialog',{state:'hidden'})
 console.log(await p.innerText('#toast'))
 await p.reload()
 assert.ok((await p.innerText('body')).includes('启动验证'))
 }finally{server.kill();await b?.close()}
 })
}
