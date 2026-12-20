window.startROPortal=function(profile){
 const $=id=>document.getElementById(id)
 const base='https://us-central1-qualityexpress-c19f2.cloudfunctions.net/roPortal/staff/'
 async function call(action,data={}){
  const token=await firebase.auth().currentUser.getIdToken()
  const res=await fetch(base+action,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(data),signal:AbortSignal.timeout(90000)})
  if(!res.ok)throw Error(res.status===403?'Access denied. Check your portal permissions.':'Portal unavailable. Refresh and retry.')
  return res.json()
 }
 const text=(tag,value)=>{const node=document.createElement(tag);node.textContent=value;return node}
 const toggle=$('portalToggle')
 for(const name of ['ro-status','auto-sticker']){
  if(profile.role!=='admin'&&!profile.allowedTabs?.includes(name+'-tab'))continue
  const oil=name==='auto-sticker',table=$(name+'-table'),info=$(name+'-info'),filter=$(name+'-filter')
  const refresh=document.querySelector('[data-refresh="'+name+'"]')
  const results=new Map(); let rows=[],busy=false,canSubmit=false,canManage=false
  const head=table.createTHead().insertRow()
  for(const label of oil?['RO #','Job','Oil type','Approval','Sticker']:['RO #','Status','Shop label','Tracker stage','Customer update'])head.append(text('th',label))
  const tbody=table.createTBody()
  function render(){
   tbody.replaceChildren()
   for(const j of rows){
    const values=oil?[j.ro,j.title,j.oil,j.approval]:[j.ro,j.status,j.label,j.stage,j.update]
    if(!values.join(' ').toLowerCase().includes(filter.value.trim().toLowerCase()))continue
    const row=tbody.insertRow()
    values.forEach(v=>row.insertCell().textContent=v||'—')
    if(!oil)continue
    const cell=row.insertCell()
    if(!j.eligible){cell.textContent=j.result==='Oil change'?'Awaiting approval':j.result;continue}
    if(!canSubmit){cell.textContent='View only';continue}
    const key=j.roId+':'+j.id
    const state=results.get(key)
    if(state)cell.append(text('div',state))
    if(state==='Saving…')continue
    const button=text('button',state?'Recheck sticker':'Create sticker')
    button.type='button'
    button.className='btn btn-sm btn-primary'
    cell.append(button)
    button.onclick=async()=>{
     results.set(key,'Saving…')
     render()
     try{
      const {status}=await call('submit',{ro:j.ro,jobId:j.id})
      const saved=['created','duplicate','queued','print_failed'].includes(status)
      results.set(key,({queued:'Saved · Print queued',print_failed:'Saved · Print failed, use Labels',created:'Saved to Labels',duplicate:'Already saved',needs_review:'Check VIN, mileage, VIN decoding or existing sticker',not_eligible:'Check approval and oil type',changed:'Order changed. Refresh.',inactive:'Order unavailable. Refresh.'})[status]||'Review order')
      if(saved&&typeof StickerSystem!=='undefined'){
       StickerSystem.loadStickers().then(()=>LabelSystem._renderClStickerList()).catch(()=>{info.textContent='Reload Labels to see saved stickers.'})
      }
     }catch(e){results.set(key,'Save unconfirmed. '+e.message)}
     render()
    }
   }
   if(!tbody.rows.length){const cell=tbody.insertRow().insertCell();cell.colSpan=5;cell.textContent='No matching jobs or orders.'}
  }
  function showSwitch(enabled){
   toggle.setAttribute('aria-checked',String(enabled))
   toggle.className=enabled?'btn btn-success':'btn btn-outline-primary'
   toggle.textContent='Auto Generate · '+(enabled?'ON':'OFF')
   toggle.disabled=!canManage
  }
  const print=$('portalPrint')
  function showPrinter(printer){
   print.disabled=!canManage
   print.className=printer?'btn btn-success':'btn btn-outline-primary'
   print.setAttribute('aria-checked',String(!!printer))
   print.textContent=printer?'Auto Print · ON · '+printer:'Auto Print · OFF'
  }
  if(oil)print.onclick=async()=>{
   const enabled=print.getAttribute('aria-checked')!=='true'
   const body={enabled}
   if(enabled){
    const {id,systemName}=LabelSystem.getDefaultPrinter('sticker')
    if(LabelSystem.testMode)return alert('Turn off Labels test mode before enabling live printing.')
    if(!id||!systemName||JSON.parse(localStorage.getItem('labelSettings')||'{}').defaultStickerPaperSize!=='GODEX')
     return alert('Save a default GODEX printer and GODEX paper under Labels → Print Settings first.')
    if(!confirm('Print one copy of every new RO sticker on '+systemName+' for this shop? This includes Create sticker and scheduled jobs. Previously saved stickers will be skipped.'))return
    Object.assign(body,{id,systemName})
   }
   print.disabled=true
   try{showPrinter((await call('print',body)).printer)}
   catch{info.textContent='Print setting unconfirmed. Refresh and verify the saved printer in Labels.'}
  }
  async function load(){
   if(busy)return
   busy=refresh.disabled=true
   info.textContent='Checking Tekmetric…'
   try{
    const data=await call(oil?'oil':'orders')
    canSubmit=data.canSubmit===true
    canManage=data.canManage===true
    rows=data.rows;render()
    if(oil){showSwitch(data.enabled);showPrinter(data.printer)}
    info.textContent=rows.length+(oil?' oil jobs':' orders')+' · Updated '+new Date().toLocaleTimeString()+(data.last?' · Last scan '+new Date(data.last).toLocaleString()+' · '+data.summary:'')
   }catch(e){info.textContent=e.message+' Any visible data may be outdated.'}
   finally{busy=refresh.disabled=false}
  }
  if(oil)toggle.onclick=async()=>{
   const enabled=toggle.getAttribute('aria-checked')!=='true'
   if(enabled&&!confirm('Save stickers for all eligible active and future oil jobs? This includes existing approvals. If Auto Print is on, newly created stickers will print.'))return
   toggle.disabled=true
   try{showSwitch((await call('toggle',{enabled})).enabled)}
   catch(e){info.textContent=e.message+' Refresh to verify the switch.'}
  }
  filter.oninput=render
  refresh.onclick=load
  const tab=document.querySelector('a[href="#'+name+'-tab"]')
  tab.addEventListener('shown.bs.tab',load)
  if(tab.classList.contains('active'))load()
  if(oil){
   const central=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',hour:'2-digit',hourCycle:'h23'})
   let lastSlot=Math.floor(Date.now()/30000)
   setInterval(()=>{
    const slot=Math.floor(Date.now()/30000)
    if(slot===lastSlot)return
    lastSlot=slot
    const hour=Number(central.format(Date.now()))
    if((hour<6||hour>=19)&&slot%10!==0)return
    if(!document.hidden&&tab.classList.contains('active'))load()
   },1000)
  }else{
   setInterval(()=>{if(!document.hidden&&tab.classList.contains('active'))load()},60000)
  }
 }
}
