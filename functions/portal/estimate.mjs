import {label} from './workflow.mjs'
const waiting=['concern approval 4','awaiting insp appr 8']
const later=['parts ordered 9','parts in, waiting cust','tires ordered','tires in','next to work on 10','bay 1','bay 2','bay 3','bay 4']
const pickup=['customer pickup bp','customer pickup q/l']
export function estimateAction(o){
 const name=label(o).toLowerCase().replace(/\s+/g,' ')
 const status=o.repairOrderStatus?.id
 if(o.deletedDate||o.postedDate)return
 const pending=status===2&&waiting.includes(name)
 if(!pending){
  if(!(status===2&&later.includes(name)||status===3&&pickup.includes(name)))return
  const items=[...(o.jobs||[]),...(o.sublets||[])].filter(j=>!j.deletedDate&&j.selected!==false)
  if(!items.length||!items.every(j=>j.authorized===true&&Number.isFinite(Date.parse(j.authorizedDate))))return
 }
 return pending?'Review estimate':'View estimate'
}
export function estimate(o){
 const action=estimateAction(o)
 if(!action)return
 try{
  const url=new URL(o.estimateUrl)
  if(url.protocol!=='https:'||url.port||url.username||url.password||url.pathname==='/'||!/(^|\.)tekmetric\.com$/.test(url.hostname))return
  return {url:url.href,action}
 }catch{}
}
