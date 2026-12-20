const assert = require('node:assert/strict')
const access = require('./access.cjs')
const employee = {status:'approved', role:'employee', allowedTabs:['auto-sticker-tab']}
const viewer = access(employee,false)
assert.ok(viewer.orders && viewer.oil)
assert.ok(!viewer.submit && !viewer.toggle && !viewer.print)
for(const status of ['denied','pending']){
  assert.deepEqual(access({...employee,status},true),{})
}
assert.deepEqual(access(null,true),{})
assert.ok(!access({...employee,allowedTabs:[]},false).orders)
assert.ok(!access({...employee,allowedTabs:['labels-tab']},true).oil)
assert.ok(access(employee,true).submit)
assert.ok(!access(employee,true).toggle)
assert.ok(access({...employee,role:'admin'},true).print)
assert.ok(!access({...employee,role:'admin'},false).print)
console.log('RO viewing and protected actions passed')
