const {spawn}=require('node:child_process')
const path=require('node:path')
function shortcuts(onCapture){
  let current,status='未启用',pending=false
  function close(){
    current?.child.kill()
    current=null
    status='未启用'
  }
  async function set(value){
    if(pending)throw Error('快捷键正在注册，请稍候')
    if(!value){close();return}
    if(current?.value===value)return
    if(!/^Ctrl\+(Alt|Shift)\+[A-Z0-9]$/.test(value))throw Error('快捷键组合无效')
    pending=true
    const child=spawn('powershell.exe',['-NoProfile','-NonInteractive','-File',path.join(__dirname,'shortcut.ps1')],{
      env:{...process.env,LOOP_OWNER:String(process.pid),LOOP_MOD:value.includes('Alt')?'3':'6',LOOP_KEY:String(value.charCodeAt(value.length-1))},
      windowsHide:true,stdio:['ignore','pipe','ignore']
    })
    try{
      await new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(Error('注册超时')),8000)
        const fail=()=>{clearTimeout(timeout);reject(Error('无法注册，请检查 PowerShell 和系统策略'))}
        child.once('error',fail)
        child.once('exit',()=>{if(current?.child===child){current=null;status='快捷键进程已退出'}fail()})
        require('node:readline').createInterface({input:child.stdout}).on('line',line=>{
          if(line==='READY'){clearTimeout(timeout);resolve()}
          if(line==='BUSY'){clearTimeout(timeout);reject(Error('组合键已被占用，请更换'))}
          if(line==='CAPTURE'&&current?.child===child)onCapture()
        })
      })
      close()
      current={value,child};status='已注册 '+value
    }catch(e){child.kill();throw e}finally{pending=false}
  }
  return {set,close,status:()=>status,failed:e=>{status=e.message}}
}
module.exports={shortcuts}
