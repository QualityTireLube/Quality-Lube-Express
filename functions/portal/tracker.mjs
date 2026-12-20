import {estimate,estimateAction} from './estimate.mjs'

import {randomBytes,createHmac} from 'node:crypto'

import {label,progress} from './workflow.mjs'
const env={MODE:'live',SHOP_ID:process.env.TEK_SHOP_ID,CLIENT_ID:process.env.TEK_CLIENT_ID,CLIENT_SECRET:process.env.TEK_CLIENT_SECRET}
for(const key of ['SHOP_ID','CLIENT_ID','CLIENT_SECRET'])if(!env[key])throw Error('Missing '+key)
const shop=Number(env.SHOP_ID)
if(!Number.isSafeInteger(shop)||shop<1)throw Error('Invalid shop')
const base='https://shop.tekmetric.com/api/v1/'
const basic=(id,key)=>'Basic '+Buffer.from(id+':'+key).toString('base64')
async function request(url,authorization,form){
 const response=await fetch(url,{headers:{authorization},redirect:'error',signal:AbortSignal.timeout(9000),
 ...(form?{method:'POST',body:new URLSearchParams(form)}:{})})
 if(!response.ok) throw Error('Provider HTTP '+response.status)
 return response.json()
}
let token,expires=0
async function get(path){
 if(Date.now()>=expires){
  const t=await request(base+'oauth/token',basic(env.CLIENT_ID,env.CLIENT_SECRET),{grant_type:'client_credentials'})
  if(!t.access_token) throw Error('Missing access token')
  token=t.access_token
  expires=Date.now()+Math.max(0,Number(t.expires_in||300)-30)*1000
 }
 try{return await request(base+path,'Bearer '+token)}
 catch(e){if(e.message.endsWith('401')) expires=0; throw e}
}
const active=o=>o.shopId===shop&&!o.deletedDate&&!o.postedDate&&[1,2,3].includes(o.repairOrderStatus?.id)
async function lookup(ro){
 const data=await get('repair-orders?shop='+shop+'&repairOrderNumber='+ro)
 if(data.last===false||data.content.length!==1)return
 const o=data.content[0]
 if(active(o)&&o.repairOrderNumber===ro&&[o.id,o.customerId,o.vehicleId].every(n=>Number.isSafeInteger(n)&&n>0))return o
}
function normalize(value){
 if(typeof value!=='string'||value.length>40)return
 const input=value.trim()
 if(!/^\+?[0-9 ().-]+$/.test(input))return
 const digits=input.replace(/\D/g,'')
 if(input.startsWith('+')&&!/^1\d{10}$/.test(digits))return
 if(/^1?\d{10}$/.test(digits))return digits.slice(-10)
}
async function registered(o,to){
 if(!to)return false
 const c=await get('customers/'+o.customerId)
 return c.shopId===shop&&c.id===o.customerId&&!c.deletedDate&&Array.isArray(c.phone)&&
  c.phone.some(p=>p&&!p.deletedDate&&digest(normalize(p.number)||'')===to)
}
async function inventory(emit){
 for(const status of [1,2,3]){
  for(let page=0;;page++){
   const data=await get('repair-orders?shop='+shop+'&repairOrderStatusId='+status+'&page='+page+'&size=20')
   for(const o of data.content)if(active(o)&&o.repairOrderStatus.id===status)
    emit({group:status,ro:o.repairOrderNumber,status:o.repairOrderStatus.name,label:label(o),stage:progress(o).title||(progress(o).mapped?'Update only':'Unmapped'),update:progress(o).message},o)
   if(data.last===true||!data.content.length)break
   if(data.number!==page)throw Error('Unexpected pagination')
  }
 }
}
function digest(value){
 return createHmac('sha256',env.CLIENT_SECRET).update(value).digest('hex')
}
async function limit(db,key,max,seconds){
 const ref=db.collection('portal_ephemeral').doc(digest(key))
 return db.runTransaction(async tx=>{
  const data=(await tx.get(ref)).data()
  const now=Date.now()
  const current=data&&data.expires.toMillis()>now
  const n=current?data.n+1:1
  if(n>max)return true
  tx.set(ref,{n,expires:current?data.expires:new Date(now+seconds*1000)})
  return false
 })
}
const random=()=>randomBytes(32).toString('hex')
async function handle(req,res,db){
 const send=(status,data={})=>res.status(status).json(data)
 const ip=req.ip
 if(await limit(db,'ip'+ip,100,60))return send(429)
 const b=req.body
 if(!b)return send(400)
 if(req.path==='/login'){
  const ro=Number(b.ro),to=normalize(b.phone)
  if(!Number.isSafeInteger(ro)||ro<1||!to)return send(403)
  if(await limit(db,'login'+ip,15,600)||await limit(db,'ro'+ro,10,600)||await limit(db,'phone'+to,10,600))return send(429)
  const o=await lookup(ro)
  if(!o||!await registered(o,digest(to)))return send(403)
  const session=random()
  await db.collection('portal_ephemeral').doc(digest('session'+session)).create({ro,to:digest(to),id:o.id,customer:o.customerId,vehicle:o.vehicleId,expires:new Date(Date.now()+1800000)})
  return send(200,{session})
 }
 if(typeof b.session!=='string')return send(403)
 const ref=db.collection('portal_ephemeral').doc(digest('session'+b.session)),c=(await ref.get()).data()
 if(!c||c.expires.toMillis()<=Date.now())return send(403)
 if(req.path==='/logout'){await ref.delete();return send(200)}
 if(!['/status','/estimate'].includes(req.path))return send(404)
 const o=await lookup(c.ro)
 if(!o||o.id!==c.id||o.customerId!==c.customer||o.vehicleId!==c.vehicle||!await registered(o,c.to)){await ref.delete();return send(410)}
 const v=await get('vehicles/'+o.vehicleId)
 if(v.id!==c.vehicle||v.customerId!==c.customer||v.deletedDate||c.expires.toMillis()<=Date.now())return send(403)
 let offer=estimate(o)
 if(!o.estimateUrl&&estimateAction(o)){
  try{
   const d=await get('repair-orders/'+o.id)
   if(sameOrder(o,d))offer=estimate(d)
  }catch{}
 }
 if(req.path==='/estimate'){
  if(!offer||offer.action!==b.action||label(o)!==c.offerLabel||digest(offer.url)!==c.offerUrl)return send(409)
  return send(200,{url:offer.url})
 }
 await ref.update({offerLabel:label(o)||'',offerUrl:offer?digest(offer.url):null})
 const {stage,done,message,title}=progress(o)
 return send(200,{estimateAction:offer?.action,ro:c.ro,vehicle:[v.year,v.make,v.model].join(' '),stage,done,message,title})
}
function sameOrder(o,d){
 return active(d)&&d.id===o.id&&d.repairOrderNumber===o.repairOrderNumber&&d.vehicleId===o.vehicleId&&d.customerId===o.customerId&&label(o)===label(d)&&d.repairOrderStatus.id===o.repairOrderStatus.id
}

export {handle,inventory,shop,get,sameOrder,lookup}
