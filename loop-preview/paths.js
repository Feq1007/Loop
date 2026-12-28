const LoopPaths=(()=>{
const categories=['开发','设计','内容','调研']
function slug(s){
  let name = Array.from(s.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g,'_')).slice(0,60).join('').replace(/[. ]+$/,'') || '新任务'
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)?'_'+name:name
}
function folder(name,date=new Date()){
  const pad=n=>String(n).padStart(2,'0')
  return [date.getFullYear(),pad(date.getMonth()+1),pad(date.getDate())].join('-')+'_'+slug(name)
}
return {categories,folder}
})()
if(typeof module!=='undefined')module.exports=LoopPaths
