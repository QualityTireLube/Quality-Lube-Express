const assert = require('node:assert/strict')
const { serve, evolve, rule, day, collect } = require('./board.cjs')
require('../../assets/js/tech-time.js')
const { measure, business } = global.TechTime
const t = Date.parse('2026-12-20T14:00:00Z'),
  min = 60000
const at = (m) => t + m * min
const iso = (m) => new Date(at(m)).toISOString()
const ro = {
  shopId: 1,
  id: 1,
  repairOrderNumber: 111,
  createdDate: iso(0),
  vehicleId: 7,
}
let row
const jobs = [
  { id: 1, ok: true, tech: 2, done: 0 },
  { id: 2, ok: true, tech: 3, done: 0 },
]
function step(m, l) {
  row = evolve(row, ro, l, rule(l), structuredClone(jobs), at(m))
}
step(0, 'Quick Lube')
step(15, 'Bay 1')
jobs[0].done = at(27)
step(30, 'Parts Ordered 9')
step(50, 'Bay 1')
step(55, 'Parts Ordered 9')
step(80, 'Bay 2')
jobs[1].done = at(95)
step(96, 'Bay 2')
ro.postedDate = iso(105)
step(106, 'Pickup')
const m = measure(row)
assert.equal(m.total, 105 * min)
assert.equal(m.totals.Parts, 45 * min)
assert.equal(m.production, 35 * min)
assert.equal(m.durations[1], 12 * min)
assert.equal(m.durations[2], 23 * min)
assert.equal(m.totals.Finished, 10 * min)
assert.equal(
  Object.values(m.totals).reduce((a, b) => a + b),
  m.total,
)
assert.equal(day(at(0)), '2026-12-20')
assert.equal(business(at(0), at(1440)), 13 * 60 * min)
assert.equal(
  business(Date.parse('2026-03-08T06:00Z'), Date.parse('2026-03-09T05:00Z')),
  13 * 60 * min,
)
const docs = new Map()
const ref = (k) => ({
  collection: (x) => ref(k + '/' + x),
  doc: (x) => ref(k + '/' + x),
  set: (v) => docs.set(k, v),
  get: async () => ({ data: () => docs.get(k) }),
})
const db = {
  ...ref(''),
  batch: () => ({ set: (r, v) => r.set(v), commit: async () => {} }),
}
const res = { sendStatus: (n) => n, json: (x) => x }
async function test() {
  const request = (uid, op, data) =>
    serve(db, 1, { uid, toggle: uid === 'admin' }, { op, data }, res)
  await request('u', 'save', [{ id: '1', name: 'Shop', groups: ['Bay 1'] }])
  assert.equal((await request('admin', 'init')).boards.length, 0)
  assert.equal((await request('u', 'init')).boards.length, 1)
  for (const op of ['configure', 'report'])
    assert.equal(await request('u', op), 403)
  const service = {
    id: 9,
    name: 'Rotate',
    authorized: true,
    technicianId: 3,
    repairOrderId: 1,
    completedDate: iso(20),
  }
  const api = {
    shop: 1,
    get: async (p) =>
      p.startsWith('repair-orders/')
        ? ro
        : p.startsWith('vehicles/')
          ? { id: 7, make: 'Toyota' }
          : { content: p.startsWith('jobs?') ? [service] : [], last: true },
  }
  await collect(
    db,
    api,
    [
      {
        ...ro,
        postedDate: null,
        repairOrderCustomLabel: { name: 'Bay 1' },
        jobs: [service],
      },
    ],
    { rules: [] },
  )
  assert.equal((await request('u', 'live')).rows[0].jobs[0].title, 'Rotate')
  await collect(db, api, [], { rules: [] })
  assert.equal(docs.get('/tech_board/1/history/1').posted, at(105))
  console.log(
    'Board permissions, collection, job credits, repeated waits, Central time and posting passed',
  )
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
