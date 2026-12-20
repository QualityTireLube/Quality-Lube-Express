const assert=require('node:assert/strict')
const {slots,runMinute,pending,claim,stickerId}=require('./schedule.cjs')
const ms=Date.parse
for(const day of ['2026-07-12','2026-12-20']){
 const offset=day.includes('-07-')?'-05:00':'-06:00'
 for(const [clock,n] of [['05:55',1],['05:59',0],['06:00',2],['18:59',2],['19:00',1],['19:01',0],['19:05',1],['00:00',1]]){
  assert.equal(slots(ms(day+'T'+clock+offset)).length,n)
 }
}
for(const [start,hours,total] of [['2026-03-08T06:00Z',23,1680],['2026-11-01T05:00Z',25,1704],['2026-12-20T06:00Z',24,1692]]){
 let count=0
 for(let i=0;i<hours*60;i++)count+=slots(ms(start)+60000*i).length
 assert.equal(count,total)
}
async function test(){
 const start='2026-12-20T12:01:00Z', t=ms(start)
 async function run(duration,enabled){
  let now=t+1500
  const calls=[]
  await runMinute(start,async slot=>{calls.push(now-t);now+=duration;return enabled},()=>now,async n=>{now+=n})
  return calls
 }
 assert.deepEqual(await run(4000,true),[1500,30000])
 assert.deepEqual(await run(70000,true),[1500])
 assert.deepEqual(await run(0,false),[1500])
 const state={enabled:true}
 const db={runTransaction:fn=>fn({get:async()=>({data:()=>state}),update:(_,d)=>Object.assign(state,d)})}
 assert.ok(await claim(db,{},t,()=>t))
 assert.equal(await claim(db,{},t+30000,()=>t+30000),null)
 state.busyUntil=0
 assert.equal(await claim(db,{},t,()=>t),null)
 state.retryAfter=t+120000
 assert.equal(await claim(db,{},t+60000,()=>t+60000),null)
 state.enabled=false
 assert.equal(await claim(db,{},t+150000,()=>t+150000),null)
 const jobs=[{roId:10,id:1,eligible:true},{roId:10,id:2,eligible:true},{eligible:false}]
 const store={collection:()=>({doc:id=>id}),getAll:async(a,b)=>{assert.equal(a,stickerId('1','10','1'));return [{exists:true},{exists:false}]}}
 assert.deepEqual(await pending(store,1,jobs,t),[jobs[1]])
 assert.deepEqual(await pending(store,1,jobs,t-60000),jobs.slice(0,2))
 console.log('Central time, DST, slow scans, locking, pause and saved sticker checks passed')
}
test().catch(e=>{console.error(e);process.exitCode=1})
