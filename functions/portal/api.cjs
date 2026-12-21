const board=require('./board.cjs')
const admin=require('firebase-admin')
const {onRequest}=require('firebase-functions/v2/https')
const {onSchedule}=require('firebase-functions/v2/scheduler')
const db=admin.firestore()
const options={region:'us-central1',secrets:['TEK_CLIENT_ID','TEK_CLIENT_SECRET','TEK_SHOP_ID'],maxInstances:3,timeoutSeconds:120}
const config=shop=>db.collection('portal_control').doc(String(shop))
const access=require('./access.cjs')
async function staff(req){
 const token=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]
 if(!token)return false
 const user=await admin.auth().verifyIdToken(token,true).catch(()=>null)
 if(!user)return false
 const ids=(process.env.PORTAL_ADMIN_UIDS||'').split(',').map(x=>x.trim())
 const profile=(await db.collection('admin_users').doc(user.uid).get()).data()
 const rights=access(profile,ids.includes(user.uid))
 return {...rights,uid:user.uid,board:!!rights.orders||(profile?.status==='approved'&&Array.isArray(profile.allowedTabs)&&profile.allowedTabs.includes('ro-status-tab'))}
}
async function orders(api,oilOnly,capture){
 const {inspectOil}=await import('./oil.mjs')
 const map=new Map()
 await api.inventory((row,o)=>map.set(o.id,{row,o}))
 const rows=[]
 for(const {row,o} of map.values()){
  capture?.push(o)
  if(!oilOnly){rows.push(row);continue}
  let jobs=inspectOil(o)
  if(!jobs){
   const d=await api.get('repair-orders/'+o.id)
   if(!api.sameOrder(o,d))continue
   if(capture)capture[capture.length-1]=d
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
 if(req.method!=='POST'||!req.is('application/json')||!req.body||req.rawBody.length>(req.path==='/staff/board'?65536:2048))return res.sendStatus(400)
 try{
  const api=await import('./tracker.mjs')
  if(['/login','/status','/logout','/estimate'].includes(req.path))return await api.handle(req,res,db)
  const action=/^\/staff\/(orders|oil|print|toggle|submit|board)$/.exec(req.path)?.[1]
  if(!action)return res.sendStatus(404)
  const rights=await staff(req)
  if(!rights?.[action])return res.sendStatus(403)

  if(action==='board'&&req.body.op==='poll'){
   const settings=(await board.root(db,api.shop)
    .collection('settings').doc('workflow').get()).data()
   if(!settings?.enabled)
    return res.json({note:'Tracking paused in Workflow Settings'})
   const note=await pollBoard(api,settings)
   if(note)return res.json({note})
  }
  if(action==='board')return await board.serve(db,api.shop,rights,req.body,res)
  if(req.path==='/staff/orders')return res.json({rows:await orders(api,false)})
  const ref=config(api.shop)
  if(req.path==='/staff/oil'){
   const state=(await ref.get()).data()||{}
   return res.json({rows:await orders(api,true),canSubmit:rights.submit,canManage:rights.toggle,printer:state.autoPrinter?.systemName||null,enabled:state.enabled===true,last:state.last||null,summary:state.summary||''})
  }
  if(req.path==='/staff/print'&&typeof req.body.enabled==='boolean'){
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
const {runMinute,pending,claim}=require('./schedule.cjs')

async function pollBoard(api,settings,rows){
 const lock=board.root(db,api.shop)
  .collection('settings').doc('scan')
 const note=await db.runTransaction(async tx=>{
  const s=(await tx.get(lock)).data()||{}
  const now=Date.now()
  if(s.retry>now)
   return 'Tekmetric rate limit. Try later.'
  if(s.busy>now||rows&&s.last>rows.started)
   return 'Board scan in progress. Try again shortly.'
  if(!rows&&s.next>now)
   return 'Please wait 15 seconds between manual scans.'
  tx.set(lock,{
   busy:now+310000,
   next:rows?s.next||0:now+15000
  })
  return ''
 })
 if(note)return note
 let retry=0
 try{
  if(!rows){
   rows=[]
   await orders(api,true,rows)
  }
  await board.collect(db,api,rows,settings)
 }catch(e){
  if(e.message==='Provider HTTP 429')
   retry=Date.now()+120000
  throw e
 }finally{
  await lock.update({
   busy:0,retry,last:Date.now()
  })
 }
}
async function scan(slot){
 const api=await import('./tracker.mjs')
 const ref=config(api.shop)
 const settings=await board.root(db,api.shop).collection('settings').doc('workflow').get().then(d=>d.data()).catch(()=>null)
 const initial=await claim(db,ref,slot,Date.now,settings?.enabled===true)
 if(!initial)return false
 const started=Date.now()
 let summary='Scan incomplete. Retrying at the next check.'
 let retryAfter=0
 try{
  const {submit}=await import('./submit.mjs')
  const counts={}
  const captured=[];captured.started=Date.now()
  const jobs=await orders(api,!!initial.enabled,captured)
  async function syncBoard(){
   if(!settings?.enabled)return
   try{await pollBoard(api,settings,captured)}
   catch(e){
    if(e.message==='Provider HTTP 429')throw e
    console.warn('Board collection incomplete',e.name)
   }
  }
  if(!initial.enabled){await syncBoard();summary='Auto Generate off';return true}
  const todo=await pending(db,api.shop,jobs,slot)
  const saved=jobs.filter(j=>j.eligible).length-todo.length
  if(saved)counts.already_saved=saved
  for(const j of todo){
   const state=(await ref.get()).data()
   if(!state?.enabled||state.revision!==initial.revision){
    summary='Settings changed. Scan stopped.'
    return false
   }
   let status
   try{
    status=await submit({...api,db,allowed:()=>true,control:{ref,revision:initial.revision}},j.ro,j.id)
   }catch(err){
    if(err.message==='Provider HTTP 429')throw err
    status='retry_pending'
   }
   counts[status]=(counts[status]||0)+1
  }
  await syncBoard()
  summary=Object.entries(counts).map(([k,v])=>v+' '+k.replaceAll('_',' ')).join(' · ')||'No approved matches'
  return true
 }catch(err){
  if(err.message==='Provider HTTP 429'){
   retryAfter=Date.now()+120000
   summary='Tekmetric rate limit. Paused for at least two minutes.'
  }
  console.warn('Sticker scan incomplete',{rateLimited:!!retryAfter})
  return false
 }finally{
  const ms=Date.now()-started
  await ref.update({last:new Date().toISOString(),summary:summary+' · '+(ms/1000).toFixed(1)+'s',busyUntil:0,retryAfter})
 }
}

// Fractional CPU limits billed idle time during the mid-minute wait.
exports.autoStickerScan=onSchedule({...options,schedule:'* * * * *',timeZone:'UTC',
 timeoutSeconds:300,maxInstances:1,concurrency:1,cpu:'gcf_gen1',memory:'256MiB'},
 event=>runMinute(event.scheduleTime,scan))
