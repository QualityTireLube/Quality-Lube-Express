const types=[
 ['Conventional Oil',/\bconventional\b/i],
 ['Super Synthetic',/\b(?:super|mobile?[ -]+full)[ -]+(?:full[ -]+)?synthetic\b/i],
 ['Mobil 1',/\bmobil[ -]*1\b/i],
 ['Rotella',/\brotella\b/i],
 ['Delvac 1',/\bdelv[ae]c(?:[ -]*1)?\b/i]
]
const list=x=>Array.isArray(x)?x.filter(v=>v&&!v.deletedDate&&v.selected!==false):[]
const describe=(...fields)=>[...new Set(fields.filter(x=>typeof x==='string'||typeof x==='number'))].join(' · ').slice(0,250)
export function inspectOil(order){
 if(!Array.isArray(order.jobs))return null
 return list(order.jobs).map(job=>{
  const title=describe(job.name,job.jobCode,job.code)
  const labor=list(job.labor).map(l=>describe(l.name,l.code)).filter(Boolean)
  const selected=describe(job.oilType?.name,job.oilType,job.selectedOilType?.name,job.selectedOilType)
  const parts=list(job.parts).map(p=>describe(p.brand,p.name,p.description,p.partNumber,p.oilType?.name,p.oilType)).filter(Boolean)
  const service=[title,...labor].join(' ')
  const change=/\boil[\s&+/-]+(?:(?:and\s+)?filter[\s/-]+)?change\b|\bchange (?:the )?(?:engine |motor )?oil\b|\bLOF\b|\blube[ ,/&]+oil[ ,/&]+filter\b/i.test(service)
  const other=/\b(?:transmission|gear|differential|transfer case|compressor|fork)\b/i.test(service)
  const diesel=/\bdiesel\b/i.test(title)
  const packageName=/^(?:mobile?\s+)?mobile?[ -]+full[ -]+synthetic\b/i.test(title.trim())
  const products=[selected,...parts.filter(p=>!/\bfilter\b/i.test(p))]
  // A single Delvac line may also carry MOBIL 1 as its brand.
  // Keep unrelated product lines independent so real conflicts survive.
  const identify=lines=>{
   const normalized=lines.map(line=>line.replace(/\s*·\s*/g,' '))
   return types.filter(([name,re])=>normalized.some(line=>
    re.test(line)&&!(name==='Mobil 1'&&/\bdelv[ae]c(?:[ -]*1)?\b/i.test(line))
   )).map(([name])=>name)
  }
  const matches=identify([service,...products])
  const selectedDiesel=identify(products).filter(name=>['Rotella','Delvac 1'].includes(name))
  const needsSelection=diesel&&selectedDiesel.length!==1
  const approval=job.authorized===true&&typeof job.authorizedDate==='string'&&Number.isFinite(Date.parse(job.authorizedDate))?'Approved':job.authorized===false?'Not approved':'Unconfirmed'
  const result=other?(change||matches.length||/\boil\b/i.test(service)?'Review service':'No match'):(change||packageName)?(!needsSelection&&matches.length===1?'Oil change':'Review oil type'):matches.length||/\boil\b|\bsynthetic\b/i.test(service)?'Review service':'No match'
  const note=needsSelection&&change?'Check the selected diesel oil. Choose Rotella or Delvac 1 based on the job.':''
  return {id:job.id,note,selected,title:title||'Unnamed job',labor,parts,matches,approval,result}
 })
}
export const demoOilJobs=[
 {name:'Full synthetic oil change',authorized:true,authorizedDate:'2026-01-10T12:00:00Z',parts:[{name:'Mobil 1 5W-30',partNumber:'DEMO-01'}]},
 {name:'Oil and filter change',authorized:false,parts:[{name:'Synthetic blend'}]},
 {name:'Tire rotation',authorized:true,authorizedDate:'2026-01-10T12:00:00Z'}
]
