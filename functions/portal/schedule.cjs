const central = new Intl.DateTimeFormat('en-US', {timeZone:'America/Chicago', hour:'2-digit', hourCycle:'h23'})
const {setTimeout: sleep} = require('node:timers/promises')
const {createHash} = require('node:crypto')

function slots(time) {
  const minute = Math.floor(time / 60000) * 60000
  const hour = Number(central.format(minute))
  if (hour >= 6 && hour < 19) return [minute, minute + 30000]
  return minute % 300000 === 0 ? [minute] : []
}

// A single scheduled invocation owns both daylight checks. Never replay a
// missed slot or start a second scan while the first is running.
async function runMinute(scheduleTime, scan, now=Date.now, wait=sleep) {
  for (const slot of slots(Date.parse(scheduleTime))) {
    if (now() < slot) await wait(slot - now())
    if (now() - slot >= 30000) continue
    if (!await scan(slot)) break
  }
}

function stickerId(...parts) {
  return 'ro_' + createHash('sha256').update(JSON.stringify(parts.map(String))).digest('hex')
}

async function pending(db, shop, jobs, slot) {
  const eligible = jobs.filter(j=>j.eligible)
  // Recheck even saved jobs every ten minutes for mileage or oil changes.
  if (!eligible.length || slot % 600000 === 0) return eligible
  const refs = eligible.map(j=>db.collection('static_stickers').doc(stickerId(shop,j.roId,j.id)))
  const saved = await db.getAll(...refs,{fieldMask:['source']})
  return eligible.filter((_,i)=>!saved[i].exists)
}

async function claim(db, ref, slot, now=Date.now, board=false) {
  return db.runTransaction(async tx=>{
    const state=(await tx.get(ref)).data()||{}
    const t=now()
    if ((!state?.enabled && !board) || t-slot>=30000 || state.scanSlot>=slot ||
        state.busyUntil>t || state.retryAfter>t) return null
    tx.set(ref,{scanSlot:slot,busyUntil:t+305000},{merge:true})
    return state
  })
}
module.exports={slots,runMinute,stickerId,pending,claim}
