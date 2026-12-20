const {PDFDocument}=require('pdf-lib')
const QR=require('qrcode')
const {v5}=require('uuid')

// Match the GODEX media and layout used by StickerSystem.generateStickerPdf.
async function pdf(s){
 const doc=await PDFDocument.create()
 const mm=72/25.4, w=46.04*mm, h=63.5*mm
 const page=doc.addPage([w,h])
 const regular=await doc.embedFont('Helvetica'),bold=await doc.embedFont('Helvetica-Bold')
 const x=n=>2*mm+(w-4*mm)*n/100
 const y=n=>h-2*mm-(h-4*mm)*n/100
 function line(value,pos,size,font=regular,side=0){
  const text=value.replace(/[^ -~]/g,'?')
  const room=side?x(50)-x(5)-1:w-5
  size=Math.min(size,room/font.widthOfTextAtSize(text,1))
  const width=font.widthOfTextAtSize(text,size)
  page.drawText(text,{font,size,x:side<0?x(5):side>0?x(95)-width:x(50)-width/2,y:y(pos)})
 }
 line('Next Service Due',25,12,bold)
 line(s.nextServiceDate,34,10,regular,-1)
 line(s.nextServiceMileage+' mi',34,10,regular,1)
 line(s.oilTypeName,41,10)
 line(s.companyName,48,12,bold)
 line(s.address,54,8)
 line('THANK YOU',60,10,bold)
 line(s.vehicleDetails,65,5.6)
 const image=await doc.embedPng(await QR.toBuffer(s.vin,{margin:2,scale:8}))
 page.drawImage(image,{x:x(50)-7*mm,y:y(80)-7*mm,width:14*mm,height:14*mm})
 return doc.saveAsBase64()
}

function validPrinter(p){
 return p && typeof p.systemName==='string' && p.systemName.trim() &&
  /godex/i.test([p.name,p.systemName].join(' ')) && !!p.clientId
}

async function enqueue(db,tx,s,id,target){
 if(!target)return
 const jobId=v5('qualityexpress:sticker:'+id,v5.URL)
 const ref=db.collection('printJobs').doc(jobId)
 if((await tx.get(ref)).exists){s.printJobId=jobId;return}
 const printer=(await tx.get(db.collection('printers').doc(target.id))).data()
 if(!validPrinter(printer)||printer.systemName!==target.systemName||printer.clientId!==target.clientId){
  s.printFailure='Printer changed'
  return
 }
 let pdfData
 try{pdfData=await pdf(s)}catch{ s.printFailure='PDF unavailable';return }
 const templateName='Oil Change Sticker - '+s.vin
 tx.create(ref,{id:jobId,templateName,formName:templateName,printer:target.systemName,
  printerId:target.id,copies:1,pdfData,paperSize:'GODEX',orientation:'landscape',
  labelData:{vin:s.vin,oilType:s.oilTypeName,mileage:s.mileage,templateId:s.templateId},
  locationId:null,status:'pending',createdAt:s.createdDate,claimedBy:null,claimedAt:null,
  completedAt:null,failedAt:null,errorMessage:null,retryCount:0})
 s.printJobId=jobId
 return jobId
}
module.exports={enqueue,validPrinter}
