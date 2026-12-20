export function vehicleData(order,vehicle){
 if(!Number.isSafeInteger(order.vehicleId)||vehicle.id!==order.vehicleId||vehicle.customerId!==order.customerId)throw Error('Vehicle mismatch')
 const vin=String(vehicle.vin||'').trim().toUpperCase()
 const source=['milesIn','mileageIn','odometerIn','mileage','odometer'].find(k=>order[k]!=null&&order[k]!=='')
 const raw=order[source]
 const miles=typeof raw==='string'?raw.trim():String(raw)
 const unit=String(order.odometerUnit||order.mileageUnit||vehicle.odometerUnit||vehicle.mileageUnit||'mi')
 const valid=/^(mi|mile|miles)$/i.test(unit)&&/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(miles)
 const mileage=valid?Number(miles.replaceAll(',','')):null
 return {vin:/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)?vin:null,mileage:Number.isSafeInteger(mileage)&&mileage>0?mileage:null,source,model:[vehicle.year,vehicle.make,vehicle.model].filter(Boolean).join(' ')}
}
