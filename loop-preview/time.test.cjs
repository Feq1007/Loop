const assert=require('node:assert/strict')
const {elapsed,dayNumber,midnight,switchClock,splitTime,migrateTime,clockTotals}=require('./time.js')
const day=dayNumber(new Date(2026,11,31,12).getTime()),next=midnight(day+1)
const tasks=[{},{}]
switchClock(tasks,0,next-600000)
switchClock(tasks,1,next+300000)
assert.deepEqual(splitTime(tasks[0],day,day+2,next+400000),[600000,400000])
assert.equal(tasks[0].started,next-600000)
assert.equal(elapsed(tasks[1],next+400000),100000)
switchClock(tasks,1,next+420000)
assert.equal(elapsed(tasks[0],next+480000),1080000)
switchClock(tasks,0,next+540000)
assert.equal(elapsed(tasks[0]),1140000)
assert.equal(elapsed(tasks[1]),120000)
const old={done:-1,actual:35}
migrateTime(old,day)
migrateTime(old,day)
assert.deepEqual(splitTime(old,day-1,day+1,next),[2100000,0])
const list=[...tasks,{started:next+360000},old]
assert.deepEqual(clockTotals(list,day+1,day+2,next+600000),{
  timed:900000,unique:600000,manual:0,overlap:300000
})
assert.deepEqual(clockTotals(list,day-1,day+1,next+600000),{
  timed:600000,unique:600000,manual:2100000,overlap:0
})
assert.deepEqual(clockTotals([tasks[1]],day,day+2,next+600000),{
  timed:120000,unique:120000,manual:0,overlap:0
})
console.log('PASS parallel clocks, overlap, midnight, year boundary, pause, independent windows, migration')
