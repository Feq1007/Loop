// A running interval uses an absolute start. Manual and legacy totals belong to a local calendar date.
const minuteMs=60000, dayMs=86400000
function dayNumber(ms){
  const d=new Date(ms)
  return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/dayMs
}
function midnight(n){
  const d=new Date(n*dayMs)
  return new Date(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()).getTime()
}
const dateKey=n=>new Date(n*dayMs).toISOString().slice(0,10)
function migrateTime(x,base){
  if(!x.logs)x.logs=x.actual>0&&x.done!=null?[{day:base+x.done,ms:x.actual*minuteMs,legacy:true}]:[]
}
function intervals(x,at){
  return x.started==null?x.logs||[]:[...(x.logs||[]),{start:x.started,end:Math.max(x.started,at)}]
}
function amount(log){
  return log.day!=null?log.ms:log.end-log.start
}
function elapsed(x,at=Date.now()){
  return intervals(x,at).reduce((total,l)=>total+amount(l),0)
}
function stopClock(x,at){
  if(x.started==null)return
  if(at>x.started)(x.logs??=[]).push({start:x.started,end:at})
  delete x.started
}
function switchClock(all,id,at){
  const target=all[id]
  if(target.started!=null)stopClock(target,at)
  else target.started=at
}
// Only precisely timed intervals have a place on the timeline. Keep day-only entries separate.
function clockTotals(list,from,to,at){
  const begin=midnight(from),end=midnight(to),spans=[]
  let manual=0,timed=0,unique=0
  for(const x of list){
    for(const l of intervals(x,at)){
      if(l.day!=null){
        if(l.day>=from&&l.day<to)manual+=l.ms
        continue
      }
      const a=Math.max(begin,l.start),b=Math.min(end,l.end)
      if(a<b){spans.push([a,b]);timed+=b-a}
    }
  }
  let cursor=begin
  for(const [a,b] of spans.sort((a,b)=>a[0]-b[0])){
    unique+=Math.max(0,b-Math.max(cursor,a))
    cursor=Math.max(cursor,b)
  }
  return {manual,timed,unique,overlap:timed-unique}
}
function splitTime(x,from,to,at){
  const days=Array(to-from).fill(0)
  for(const l of intervals(x,at)){
    if(l.day!=null){
      if(l.day>=from&&l.day<to)days[l.day-from]+=l.ms
      continue
    }
    for(let d=Math.max(from,dayNumber(l.start));d<to&&midnight(d)<l.end;d++){
      days[d-from]+=Math.max(0,Math.min(midnight(d+1),l.end)-Math.max(midnight(d),l.start))
    }
  }
  return days
}
if(typeof module!=='undefined')module.exports={dayNumber,midnight,elapsed,splitTime,switchClock,stopClock,migrateTime,clockTotals}
