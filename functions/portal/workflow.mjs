import groups from './workflow.json' with {type:'json'}
export const stages=["Vehicle checked in", "Diagnostics", "Creating Estimate", "Awaiting Repair Approval", "Inspection", "Awaiting Inspection Approval", "Parts Ordered", "Parts received", "Awaiting Repairs", "Repairs in progress", "Quality control", "Ready for pickup"]
export const label=o=>o.repairOrderCustomLabel?.name?.trim()||o.repairOrderLabel?.name?.trim()||''
const normalize=s=>s.trim().replace(/\s+/g,' ').toLowerCase()
export function progress(o){
 const matches=(groups[o.repairOrderStatus?.id]||[]).filter(([name])=>normalize(name)===normalize(label(o)))
 if(matches.length!==1)return {stage:-1,done:[],message:'Please contact your service advisor for the latest update.',mapped:false}
 const [,number,message,done=[],title=stages[number-1]]=matches[0]
 return {title,stage:number-1,done:done.map(n=>n-1),message,mapped:true}
}
