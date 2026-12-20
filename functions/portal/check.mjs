import assert from 'node:assert/strict'
import {submit} from './submit.mjs'
Object.assign(process.env,{TEK_SHOP_ID:'1',TEK_CLIENT_ID:'fake',TEK_CLIENT_SECRET:'fake'})
const api=await import('./tracker.mjs')
const job={id:45,name:'Oil Change Diesel',authorized:true,authorizedDate:'2026-03-12',parts:[{brand:'MOBIL 1',name:'Mobil 1 Delvac 5W40'}]}
const order={id:2,shopId:1,customerId:3,vehicleId:4,repairOrderNumber:42,milesIn:98860,jobs:[job],repairOrderStatus:{id:2}}
const vehicle={id:4,customerId:3,vin:'1HGCM82633A004352',year:2003,make:'Honda',model:'Accord'}
global.fetch=async url=>{
 const path=new URL(url).pathname
 if(path.startsWith('/api/vehicles/'))return Response.json({Results:[{Make:'Honda',ModelYear:'2003',Model:'Accord',ErrorCode:'0'}]})
 const res={'oauth/token':{access_token:'test'},'repair-orders':{content:[order]},'repair-orders/2':order,'vehicles/4':vehicle,'customers/3':{shopId:1,id:3,phone:[{number:'2025550111'}]}}[path.slice(8)]
 assert.ok(res,path)
 return Response.json(res)
}
const records=new Map()
const db={collection:name=>({doc:id=>{
 const k=name+'/'+id
 const set=d=>{if(d.expires instanceof Date){const t=d.expires.getTime();d.expires={toMillis:()=>t}}records.set(k,d)}
 return {set,create:set,update:d=>set({...records.get(k),...d}),delete:()=>records.delete(k),get:async()=>({exists:records.has(k),data:()=>records.get(k)})}
}}),runTransaction:f=>f({get:r=>r.get(),set:(r,d)=>r.set(d),create:(r,d)=>r.create(d)})}
const customer=(path,body)=>api.handle({path,body,ip:'test'},{status:n=>({json:data=>({n,data})})},db)
assert.equal((await customer('/login',{ro:42,phone:'2025550112'})).n,403)
const {data}=await customer('/login',{ro:42,phone:'2025550111'})
const result=await customer('/status',data)
assert.equal(result.data.vehicle,'2003 Honda Accord')
assert(!JSON.stringify(result).includes(vehicle.vin))
await customer('/logout',data)
assert.equal((await customer('/status',data)).n,403)
const signals=[]
const deps={...api,db,allowed:()=>true,notify:s=>signals.push(s)}
job.authorized=false
assert.equal(await submit(deps,42,45),'not_eligible')
job.authorized=true
const ref=db.collection('portal_control').doc('1')
ref.set({enabled:false,revision:2})
assert.equal(await submit({...deps,control:{ref,revision:1}},42,45),'paused')
ref.set({enabled:true,revision:3})
assert.equal(await submit({...deps,control:{ref,revision:3}},42,45),'created')
assert.equal(await submit(deps,42,45),'duplicate')
const sticker=[...records.values()].find(x=>x.source==='repair_order')
assert.equal(sticker.nextServiceMileage,'108,860')
assert.equal(sticker.oilTypeKey,'delvac')
order.milesIn++
assert.equal(await submit(deps,42,45),'needs_review')
console.log('Mock customer access, approval, toggle, sticker, duplicate and change checks passed')
order.milesIn--
const target={id:'shop_GODEX',systemName:'GODEX',clientId:'shop'}
ref.set({enabled:true,revision:3,autoPrinter:target})
db.collection('printers').doc(target.id).set(target)
const jobs=()=>[...records.values()].filter(r=>r.pdfData)
assert.equal(await submit(deps,42,45),'duplicate')
assert.equal(jobs().length,0)
job.id=46
assert.equal(await submit({...deps,control:{ref,revision:3}},42,46),'queued')
assert.equal(await submit(deps,42,46),'duplicate')
assert.equal(jobs().length,1)
const queued=jobs()[0]
assert.deepEqual(signals.map(s=>s.jobId),[queued.id])
assert.equal(queued.copies,1)
assert.equal(queued.printerId,target.id)
assert.equal(queued.status,'pending')
const {PDFDocument}=await import('pdf-lib')
const pdf=await PDFDocument.load(queued.pdfData)
assert.equal(pdf.getPageCount(),1)
assert.equal(Math.round(pdf.getPage(0).getHeight()),180)
job.id=47
db.collection('printers').doc(target.id).delete()
assert.equal(await submit(deps,42,47),'print_failed')
assert.equal(jobs().length,1)
ref.set({enabled:false})
job.id=48
assert.equal(await submit(deps,42,48),'created')
assert.equal(jobs().length,1)
console.log('Auto Print PDF, queue, duplicate, missing printer and off checks passed')
job.id=46
for(const [key,r] of records)if(key.startsWith('printJobs/')||r.printJobId===queued.id)records.delete(key)
ref.set({enabled:true,revision:4,autoPrinter:target})
db.collection('printers').doc(target.id).set(target)
assert.equal(await submit(deps,42,46),'created')
assert.equal(jobs().length,0)
assert.equal(signals.length,1)
