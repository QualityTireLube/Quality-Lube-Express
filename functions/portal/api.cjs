const admin=require('firebase-admin')
const {onRequest}=require('firebase-functions/v2/https')
const {onSchedule}=require('firebase-functions/v2/scheduler')
const db=admin.firestore()
const options={region:'us-central1',secrets:['TEK_CLIENT_ID','TEK_CLIENT_SECRET','TEK_SHOP_ID'],maxInstances:3,timeoutSeconds:120}
const config=shop=>db.collection('portal_control').doc(String(shop))
async function staff(req,tab){
 const token=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]
 if(!token)return false
 const user=await admin.auth().verifyIdToken(token,true).catch(()=>null)
 if(!user)return false
 const ids=(process.env.PORTAL_ADMIN_UIDS||'').split(',').map(x=>x.trim())
 if(!ids.includes(user.uid))return false
 const profile=(await db.collection('admin_users').doc(user.uid).get()).data()
 return profile?.status==='approved'&&(profile.role==='admin'||(Array.isArray(profile.allowedTabs)&&profile.allowedTabs.includes(tab)))
}
async function orders(api,oilOnly){
 const {inspectOil}=await import('./oil.mjs')
 const map=new Map()
 await api.inventory((row,o)=>map.set(o.id,{row,o}))
 const rows=[]
 for(const {row,o} of map.values()){
  if(!oilOnly){rows.push(row);continue}
  let jobs=inspectOil(o)
  if(!jobs){
   const d=await api.get('repair-orders/'+o.id)
   if(!api.sameOrder(o,d))continue
   jobs=inspectOil(d)
  }
  if(!jobs)throw Error('Missing job information')
  for(const j of jobs){
   if(j.result==='No match')continue
   const eligible=j.approval==='Approved'&&j.result==='Oil change'&&Number.isSafeInteger(j.id)&&j.id>0
   rows.push({ro:row.ro,roId:o.id,id:j.id,title:j.title,approval:j.approval,oil:j.matches.join(' / ')||'Unknown',result:j.result,eligible})
  }
 }
 return rows.sort((a,b)=>b.ro-a.ro)
}
exports.roPortal=onRequest({...options,secrets:[...options.secrets,'PORTAL_ADMIN_UIDS'],cors:['https://qualitytirelube.com','https://www.qualitytirelube.com']},async(req,res)=>{
 res.set('Cache-Control','no-store')
 if(req.method!=='POST'||!req.is('application/json')||!req.body||req.rawBody.length>2048)return res.sendStatus(400)
 try{
  const api=await import('./tracker.mjs')
  if(['/login','/status','/logout','/estimate'].includes(req.path))return await api.handle(req,res,db)
  if(!await staff(req,req.path==='/staff/orders'?'ro-status-tab':'auto-sticker-tab'))return res.sendStatus(403)
  if(req.path==='/staff/orders')return res.json({rows:await orders(api,false)})
  const ref=config(api.shop)
  if(req.path==='/staff/oil'){
   const state=(await ref.get()).data()||{}
   return res.json({rows:await orders(api,true),printer:state.autoPrinter?.systemName||null,enabled:state.enabled===true,last:state.last||null,summary:state.summary||''})
  }
  if(req.path==='/staff/print'&&typeof req.body.enabled==='boolean'){
   const user=await admin.auth().verifyIdToken(req.headers.authorization.slice(7),true)
   if((await db.collection('admin_users').doc(user.uid).get()).data()?.role!=='admin')return res.sendStatus(403)
   let autoPrinter=null
   if(req.body.enabled){
    const {id,systemName}=req.body
    if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,512}$/.test(id))return res.sendStatus(400)
    const p=(await db.collection('printers').doc(id).get()).data()
    if(!require('./print.cjs').validPrinter(p)||systemName!==p.systemName)return res.sendStatus(409)
    autoPrinter={id,systemName,clientId:p.clientId}
   }
   await ref.set({autoPrinter},{merge:true})
   return res.json({printer:autoPrinter?.systemName||null})
  }
  if(req.path==='/staff/toggle'&&typeof req.body.enabled==='boolean'){
   await ref.set({enabled:req.body.enabled,revision:admin.firestore.FieldValue.increment(1)},{merge:true})
   return res.json({enabled:req.body.enabled})
  }
  if(req.path==='/staff/submit'){
   const {submit}=await import('./submit.mjs')
   const status=await submit({...api,db,allowed:()=>true},req.body.ro,req.body.jobId)
   return res.json({status})
  }
  res.sendStatus(404)
 }catch{if(!res.headersSent)res.status(503).json({error:'Service temporarily unavailable'})}
})
exports.autoStickerScan=onSchedule({...options,schedule:'every 1 minutes',timeoutSeconds:300,maxInstances:1},async()=>{
 const api=await import('./tracker.mjs')
 const ref=config(api.shop)
 const initial=(await ref.get()).data()
 if(initial?.enabled!==true)return
 try{
  const {submit}=await import('./submit.mjs')
  const counts={}
  for(const j of await orders(api,true)){
   if(!j.eligible)continue
   const state=(await ref.get()).data()
   if(!state?.enabled||state.revision!==initial.revision)return
   let status
   try{status=await submit({...api,db,allowed:()=>true,control:{ref,revision:initial.revision}},j.ro,j.id)}catch{status="retry_pending"}
   counts[status]=(counts[status]||0)+1
  }
  await ref.set({last:new Date().toISOString(),summary:Object.entries(counts).map(([k,v])=>v+' '+k.replaceAll('_',' ')).join(' · ')||'No approved matches'},{merge:true})
 }catch{await ref.set({last:new Date().toISOString(),summary:'Scan incomplete. Retrying next minute.'},{merge:true})}
})
