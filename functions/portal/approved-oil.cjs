// Invoke only from a trusted server after reading the committed job.
// db is the sticker site's Firebase Admin Firestore instance.
const defaults = {
  conv: ['Conventional Oil', 90, 3000],
  super: ['Super Synthetic', 180, 5000],
  mobil1: ['Mobil 1', 180, 5000],
  rotella: ['Rotella', 90, 3000],
  delvac: ['Delvac 1', 365, 10000]
};

module.exports = async function approvedOil(db, job, intervals = defaults) {
  if (job.approved !== true || job.kind !== 'oil_change') return {status:'ignored'};
  const {shopId, roId, jobId, mileage, serviceDate, oilTypeKey} = job;
  const ids = [shopId, roId, jobId];
  const vin = String(job.vin ?? '').trim().toUpperCase();
  const next = new Date(serviceDate + 'T00:00:00Z');
  const errors = [];
  if (!ids.every(v => typeof v === 'string' && v.trim() === v && v.length && v.length <= 128)) errors.push('IDs');
  if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) errors.push('vin');
  if (!Number.isSafeInteger(mileage) || mileage < 0) errors.push('mileage');
  if (!/^\d{4}-\d\d-\d\d$/.test(serviceDate) || isNaN(next) ||
      next.toISOString().slice(0,10) !== serviceDate) errors.push('serviceDate');
  const oil = typeof oilTypeKey === 'string' && Object.hasOwn(intervals,oilTypeKey) ? intervals[oilTypeKey] : [];
  const [oilTypeName, days, miles] = oil;
  if (!oilTypeName || ![days,miles].every(n => Number.isSafeInteger(n) && n > 0)) errors.push('oilTypeKey');
  if (errors.length) return {status:'needs_review', errors};
  next.setUTCDate(next.getUTCDate()+days);
  const id = 'ro_' + require('node:crypto').createHash('sha256').update(JSON.stringify(ids)).digest('hex');
  const ref = db.collection('static_stickers').doc(id);
  const vehicleInfo = [job.year, job.make, job.model].filter(Boolean).join(' ');
  const compare=old=>({status:Object.entries({vin,mileage,oilTypeKey}).some(([k,v])=>old[k]!==v)?'needs_review':'duplicate',id})
  const prior=await ref.get()
  if(prior.exists)return compare(prior.data())
  const response=await fetch('https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/'+vin+'?format=json',{redirect:'error',signal:AbortSignal.timeout(12000)})
  if(!response.ok)throw Error('VIN service unavailable')
  const r=(await response.json()).Results?.[0]
  if(!r?.ModelYear||!r.Make||!r.Model||String(r.ErrorCode).split(',')[0].trim()!=='0')return {status:'needs_review'}
  const decodedVin={year:r.ModelYear,make:r.Make,model:r.Model,engineL:r.DisplacementL||'',engineCylinders:r.EngineCylinders||''}
  const details=[r.ModelYear,r.Make,r.Model].join(' ')
  const result=await db.runTransaction(async tx => {
    if(job.control){const state=(await tx.get(job.control.ref)).data(); if(!state?.enabled||state.revision!==job.control.revision)return {status:"paused"}}
    const existing = await tx.get(ref);
    if(existing.exists)return compare(existing.data())
    const now = new Date();
    const config=(await tx.get(db.collection('portal_control').doc(shopId))).data()
    // Retain a server-only receipt even if staff later delete a sticker and the queue is purged.
    const receipt=db.collection('portal_print_receipts').doc(id)
    const previouslyQueued=config?.autoPrinter && (await tx.get(receipt)).exists
    const sticker={
      generatedBy:job.control?'scan':'staff',
      source:'repair_order',roNumber:job.roNumber??null,shopId,roId,jobId,vin,mileage,serviceDate,oilTypeKey,oilTypeName,
      nextServiceDate:next.toLocaleDateString('en-US',{timeZone:'UTC'}),
      nextServiceMileage:(mileage+miles).toLocaleString('en-US'),
      vehicleInfo:vehicleInfo || vin, vehicleDetails:details, decodedDetails:details, decodedVin,
      companyName:'Quality Lube Express',address:'3617 HWY 19 Zachary LA 70791',
      qrCode:vin,qrEnabled:true,templateId:'oil_'+oilTypeKey,
      createdAt:now,createdDate:now.toISOString(),printed:false,archived:false
    };
    const queued=!previouslyQueued && await require('./print.cjs').enqueue(db,tx,sticker,id,config?.autoPrinter)
    if(queued)tx.create(receipt,{jobId:queued,createdAt:now})
    tx.create(ref,sticker)
    return {status:sticker.printFailure?'print_failed':queued?'queued':'created',id,queued};
  });
  // Wake the print client only after commit. The pending job survives a missed signal.
  if(result.queued){
    try{
      const notify=job.notify || (signal=>require('firebase-admin').database().ref('printers/pendingSignal').set(signal))
      await notify({jobId:result.queued,t:Date.now()})
    }
    catch{console.warn('Printer wake signal unavailable. Job remains queued.')}
  }
  return result
};
