import {vehicleData} from './vehicle.mjs'
import {inspectOil} from './oil.mjs'
import create from './approved-oil.cjs'
const keys=new Map([['Conventional Oil','conv'],['Super Synthetic','super'],['Mobil 1','mobil1'],['Rotella','rotella'],['Delvac 1','delvac']])
const positive=n=>Number.isSafeInteger(n)&&n>0
export async function submit({shop,get,lookup,sameOrder,db,allowed,control,notify},ro,jobId){
 if(!positive(ro)||!positive(jobId))return 'needs_review'
 const o=await lookup(ro)
 if(!o||o.shopId!==shop)return 'inactive'
 const d=await get('repair-orders/'+o.id)
 if(!sameOrder(o,d))return 'changed'
 const j=inspectOil(d)?.find(j=>j.id===jobId)
 if(j?.approval!=='Approved'||j.result!=='Oil change'||j.matches.length!==1)return 'not_eligible'
 const v=await get('vehicles/'+d.vehicleId)
 if(v.deletedDate)return 'needs_review'
 const {vin,mileage}=vehicleData(d,v)
 if(!vin||!mileage)return 'needs_review'
 const serviceDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago'}).format(new Date())
 if(!allowed())return 'paused'
 const result=await create(db,{control,notify,kind:'oil_change',approved:true,shopId:String(shop),roId:String(o.id),roNumber:ro,jobId:String(jobId),vin,mileage,serviceDate,oilTypeKey:keys.get(j.matches[0]),year:v.year,make:v.make,model:v.model})
 return result.status
}
