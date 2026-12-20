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
  let rows=[],busy=false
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
    const button=text('button','Create sticker')
    button.className='btn btn-sm btn-primary'
    cell.append(button)
    button.onclick=async()=>{
     button.disabled=true
     try{
      const {status}=await call('submit',{ro:j.ro,jobId:j.id})
      cell.textContent=({created:'Saved to Labels',duplicate:'Already saved',needs_review:'Review sticker data',not_eligible:'No longer eligible'})[status]||'Refresh and review'
     }catch(e){button.disabled=false;info.textContent=e.message}
    }
   }
   if(!tbody.rows.length){const cell=tbody.insertRow().insertCell();cell.colSpan=5;cell.textContent='No matching jobs or orders.'}
  }
  function showSwitch(enabled){
   toggle.setAttribute('aria-checked',String(enabled))
   toggle.className=enabled?'btn btn-success':'btn btn-outline-primary'
   toggle.textContent='Auto Sticker · '+(enabled?'ON':'OFF')
   toggle.disabled=false
  }
  async function load(){
   if(busy)return
   busy=refresh.disabled=true
   info.textContent='Checking Tekmetric…'
   try{
    const data=await call(oil?'oil':'orders')
    rows=data.rows;render()
    if(oil)showSwitch(data.enabled)
    info.textContent=rows.length+(oil?' oil jobs':' orders')+' · Updated '+new Date().toLocaleTimeString()+(data.last?' · Last scan '+new Date(data.last).toLocaleString()+' · '+data.summary:'')
   }catch(e){info.textContent=e.message+' Any visible data may be outdated.'}
   finally{busy=refresh.disabled=false}
  }
  if(oil)toggle.onclick=async()=>{
   const enabled=toggle.getAttribute('aria-checked')!=='true'
   if(enabled&&!confirm('Save stickers for all eligible active and future oil jobs? This includes existing approvals.'))return
   toggle.disabled=true
   try{showSwitch((await call('toggle',{enabled})).enabled)}
   catch(e){info.textContent=e.message+' Refresh to verify the switch.'}
  }
  filter.oninput=render
  refresh.onclick=load
  const tab=document.querySelector('a[href="#'+name+'-tab"]')
  tab.addEventListener('shown.bs.tab',load)
  if(tab.classList.contains('active'))load()
  setInterval(()=>{if(!document.hidden&&tab.classList.contains('active'))load()},60000)
 }
}
