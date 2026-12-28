// Calendar positions use local wall-clock minutes. Deadline notifications use UTC timestamps.
const Schedule=(()=>{
  const day=1440
  function slots(x,base){
    return x.slots??(x.t==null?[]:[{a:(base+x.d)*day+x.t,b:(base+x.d)*day+x.t+x.len}])
  }
  const available=x=>!x.deleted&&!x.paused&&!x.idea&&x.done==null
  function events(tasks,base){
    return tasks.filter(available).flatMap(x=>slots(x,base).map((s,index)=>({...s,id:x.id,index,name:x.name,c:x.c}))).sort((a,b)=>a.a-b.a||a.b-b.b)
  }
  const overlap=(x,y)=>Math.max(0,Math.min(x.b,y.b)-Math.max(x.a,y.a))
  function slices(all,n){
    const start=n*day,finish=start+day
    return all.filter(s=>s.a<finish&&s.b>start).map(s=>({...s,t:Math.max(s.a,start)-start,len:Math.min(s.b,finish)-Math.max(s.a,start)}))
  }
  function layout(list){
    let lanes=[],group=[]
    function finish(){for(const s of group)s.width=lanes.length;group=[];lanes=[]}
    for(const s of list){
      if(lanes.every(end=>end<=s.t))finish()
      const empty=lanes.findIndex(end=>end<=s.t)
      s.lane=empty<0?lanes.length:empty
      lanes[s.lane]=s.t+s.len
      group.push(s)
    }
    finish()
    return list
  }
  function free(all,from,until){
    const gaps=[]
    let cursor=from
    for(const s of [...all].sort((a,b)=>a.a-b.a)){
      if(s.b<=cursor||s.a>=until)continue
      if(s.a>cursor)gaps.push({a:cursor,b:s.a})
      cursor=Math.max(cursor,s.b)
    }
    if(cursor<until)gaps.push({a:cursor,b:until})
    return gaps
  }
  function suggest(all,start,len,deadline=Infinity){
    const first=Math.floor(start/day)
    let left=len,whole=null,split=[]
    for(let n=first;n<first+14;n++){
      const limit=Math.min(n*day+1080,deadline)
      for(const gap of free(all,Math.max(start,n*day+540),limit)){
        if(!whole&&gap.b-gap.a>=len)whole={a:gap.a,b:gap.a+len}
        const take=Math.min(left,gap.b-gap.a)
        if(take>0&&(take>=15||take===left)){split.push({a:gap.a,b:gap.a+take});left-=take}
      }
      if(whole&&!left)break
    }
    return {whole,split:left||split.length<2?[]:split}
  }
  function alarm(x,now){
    if(!available(x)||!x.due||x.lead==null)return null
    const at=now>=x.due?x.due:x.due-x.lead*60000
    if(now<at||x.ack===at)return null
    return {id:x.id,at,late:now>=x.due,name:x.name}
  }
  return {slots,available,events,overlap,slices,layout,free,suggest,alarm}
})()
if(typeof module!=='undefined')module.exports=Schedule
