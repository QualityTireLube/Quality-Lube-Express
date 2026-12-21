const { stickerId } = require('./schedule.cjs')
const defaults = [
  ...new Set([
    ...Object.values(require('./workflow.json'))
      .flat()
      .map((x) => x[0]),
    'Unlabeled',
  ]),
]
const day = (t) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Chicago' }).format(t)
const stamp = (x) =>
  typeof x === 'string' && /(Z|[+-]\d\d:\d\d)$/.test(x) ? Date.parse(x) || 0 : 0
const types = [
  'Other',
  'Bay',
  'Parts',
  'Approval',
  'Waiting',
  'Ready',
  'Pickup',
]
function rule(label) {
  const type = /^Bay \d/i.test(label)
    ? 'Bay'
    : /^(Parts Ordered|Tires Ordered)/i.test(label)
      ? 'Parts'
      : /Concern Approval|Awaiting Insp Appr/i.test(label)
        ? 'Approval'
        : /Pickup/.test(label)
          ? 'Pickup'
          : /Next To Work/.test(label)
            ? 'Ready'
            : /Quick Lube|Drop Off/.test(label)
              ? 'Waiting'
              : 'Other'
  return {
    label,
    type,
    group: label,
    dept: '',
    next:
      {
        Bay: 'Finish approved work',
        Parts: 'Receive parts',
        Approval: 'Follow up',
        Ready: 'Assign technician',
        Pickup: 'Customer pickup',
        Waiting: 'Check in',
      }[type] || '',
    warn: 0,
  }
}
function valid(list) {
  return (
    Array.isArray(list) &&
    list.length <= 200 &&
    list.every(
      (r) =>
        r &&
        types.includes(r.type) &&
        r.label &&
        r.group &&
        ['label', 'group', 'dept', 'next'].every(
          (k) => typeof r[k] === 'string' && r[k].length <= 120,
        ) &&
        Number.isInteger(r.warn) &&
        r.warn >= 0 &&
        r.warn <= 10080,
    ) &&
    new Set(list.map((r) => r.label)).size === list.length
  )
}
function evolve(old, o, label, r, jobs, now) {
  const events = old?.events.slice() || []
  const last = events.at(-1)
  const posted = stamp(o.postedDate)
  const created = stamp(o.createdDate)
  const approved = jobs.filter((j) => j.ok)
  const finished = approved.length > 0 && approved.every((j) => j.done)
  const end = finished ? Math.max(...approved.map((j) => j.done)) : 0
  const state = finished ? 'Finished' : r.type
  if (
    !posted &&
    (last?.label !== label || last?.state !== state || last?.dept !== r.dept)
  ) {
    const at =
      end && end <= now && end >= Math.max(created, last?.at || 0) ? end : now
    events.push({ at, label, state, dept: r.dept, estimated: at !== end })
  }
  return {
    id: o.id,
    ro: o.repairOrderNumber,
    created,
    posted,
    label,
    events,
    jobs,
    advisor: o.serviceWriterId || null,
    tech: o.technicianId || null,
    promised: stamp(o.promisedDate || o.promiseDate),
    waiting: o.customerWaiting ?? o.waiter ?? null,
    vehicle: old?.vehicleId === o.vehicleId ? old.vehicle : '',
    vehicleId: o.vehicleId,
    plate: old?.vehicleId === o.vehicleId ? old.plate : '',
    color: old?.vehicleId === o.vehicleId ? old.color : '',
    days: [
      ...new Set([posted, ...jobs.map((j) => j.done)].filter(Boolean).map(day)),
    ],
  }
}
const root = (db, shop) => db.collection('tech_board').doc(String(shop))
async function serve(db, shop, user, body, res) {
  const base = root(db, shop),
    personal = base.collection('owners').doc(user.uid)
  const config = base.collection('settings').doc('workflow')
  const { op, data } = body
  if (op === 'save') {
    if (
      !Array.isArray(data) ||
      data.length > 50 ||
      !data.every(
        (b) =>
          b &&
          typeof b.id === 'string' &&
          typeof b.name === 'string' &&
          Array.isArray(b.groups),
      )
    )
      return res.sendStatus(400)
    await personal.set({ boards: data })
    return res.json({ ok: true })
  }
  if (op === 'configure' || op === 'report') {
    if (!user.toggle) return res.sendStatus(403)
    if (op === 'configure') {
      if (!valid(data) || typeof body.enabled !== 'boolean')
        return res.sendStatus(400)
      await config.set({ rules: data, enabled: body.enabled })
      return res.json({ ok: true })
    }
    if (!/^\d{4}-\d\d-\d\d$/.test(data)) return res.sendStatus(400)
    const history = await base
      .collection('history')
      .where('days', 'array-contains', data)
      .get()
    return res.json({ rows: history.docs.map((d) => d.data()) })
  }
  const live = (await base.get()).data() || {}
  const settings = (await config.get()).data() || {}
  const rules = settings.rules || []
  const labels = new Set([...defaults, ...(live.labels || [])])
  for (const l of labels)
    if (!rules.some((r) => r.label === l)) rules.push(rule(l))
  const rows = (live.rows || []).map((row) => {
    if (user.toggle || rules.find((r) => r.label === row.label)?.type === 'Bay')
      return row
    return {
      ...row,
      plate: '',
      jobs: row.jobs.map(({ ok, done, tech }) => ({ ok, done, tech })),
    }
  })
  return res.json({
    rows,
    rules,
    types,
    enabled: !!settings.enabled,
    admin: user.toggle,
    at: live.at || 0,
    roster: live.roster || [], names: live.names || {},
    warning: live.warning || '',
    boards:
      op === 'init' ? (await personal.get()).data()?.boards || [] : undefined,
  })
}
async function pages(api, path) {
  const all = []
  for (let p = 0; p < 30; p++) {
    const d = await api.get(path + '&size=100&page=' + p)
    if (!Array.isArray(d.content)) throw Error('Missing page')
    all.push(...d.content)
    if (d.last || !d.content.length) return all
  }
  throw Error('Page limit')
}
function laborTech(job) {
  const lines = Array.isArray(job.labor) ? job.labor : []
  const ids = new Set(lines.filter(l => l && !l.deletedDate && !l.archived)
    .map(l => Number(l.technicianId))
    .filter(id => Number.isSafeInteger(id) && id > 0))
  return ids.size === 1 ? [...ids][0] : null
}

async function collect(db, api, orders, settings) {
  const base = root(db, api.shop),
    prev = (await base.get()).data() || {},
    now = Date.now()
  const { label } = await import('./workflow.mjs')
  const { inspectOil } = await import('./oil.mjs')
  const old = new Map((prev.rows || []).map((r) => [r.id, r]))
  const active = new Set(orders.map((o) => o.id))
  const missing = [
    ...(prev.missing || []),
    ...Array.from(old.keys()).filter((id) => !active.has(id)),
  ]
  const pending = [...new Set(missing)].filter((id) => !active.has(id))
  const rows = [],
    labels = new Set(prev.labels || []),
    batch = db.batch()
  let warning = '',
    names = prev.names || {},
    roster = prev.roster || [], namesAt = prev.namesAt || 0
  const full = !prev.laborAware || !prev.full || now - prev.full > 600000
  const query =
    'jobs?shop=' +
    api.shop +
    (full
      ? '&repairOrderStatusId=1&repairOrderStatusId=2&repairOrderStatusId=3'
      : '&updatedDateStart=' +
        encodeURIComponent(new Date(prev.at - 120000).toISOString()))
  const changes = await pages(api, query)
  if (!prev.roster || now - namesAt > 3600000) {
    try {

      const staff=await pages(api,'employees?shop='+api.shop)
      roster=staff.filter(e=>
        e.canPerformWork===true &&
        !e.deletedDate &&
        e.active!==false &&
        !e.inactive &&
        Number(e.id)>0
      ).map(e=>String(e.id))
      for(const e of staff)
        names[e.id] = [e.firstName, e.lastName].filter(Boolean).join(' ')
      namesAt = now
    } catch (e) {
      if (e.message.includes('429')) throw e
      namesAt = now
    }
  }
  const history = (id) => base.collection('history').doc(String(id))
  const restored = new Map()
  for (const id of pending.splice(0, 4)) {
    try {
      const o = await api.get('repair-orders/' + id)
      if (o.shopId !== api.shop || o.id !== id || o.deletedDate) continue
      if (!stamp(o.postedDate)) {
        if ([1, 2, 3, 5, 6].includes(o.repairOrderStatus?.id)) pending.push(id)
        continue
      }
      const prior = old.get(id) || (await history(id).get()).data()
      if (!prior) continue
      restored.set(id, prior)
      const list = await pages(
        api,
        'jobs?shop=' + api.shop + '&repairOrderId=' + id,
      )
      changes.push(...list)
      orders.push({ ...o, jobs: list })
    } catch (e) {
      if (e.message.includes('429')) throw e
      pending.push(id)
    }
  }
  let vehicles = 4
  for (const o of orders) {
    if (o.shopId !== api.shop) continue
    let prior = old.get(o.id) || restored.get(o.id)
    if (!prior) prior = (await history(o.id).get()).data()
    const l = label(o) || 'Unlabeled',
      r = settings.rules.find((x) => x.label === l) || rule(l)
    labels.add(l)
    const source = new Map((o.jobs || []).map((j) => [j.id, j]))
    for (const j of changes) if (j.repairOrderId === o.id) source.set(j.id, j)
    const jobs = []
    for (const j of source.values()) {
      if (j.archived || j.deletedDate || j.selected === false) continue
      const before = prior?.jobs.find((x) => x.id === j.id)
      const done =
        'completedDate' in j ? stamp(j.completedDate) : before?.done || 0
      const ok = j.authorized === true
      jobs.push({
        id: j.id,
        title: String(j.name || 'Service').slice(0, 130),
        tech: j.technicianId || laborTech(j),
        ok,
        done,
        declined: j.declined === true || !!j.declinedDate,
        issue:
          (!!j.completedDate && !done) ||
          (!done && !!j.labor?.length && j.labor.every((x) => x.complete)),
      })
    }
    if (!Array.isArray(o.jobs) && prior && !full) {
      for (const j of prior.jobs) if (!source.has(j.id)) jobs.push(j)
    }
    const row = evolve(prior, o, l, r, jobs, now)
    if (!row.created && prior) row.created = prior.created
    if (!row.vehicle && vehicles-- > 0 && Number.isSafeInteger(o.vehicleId)) {
      try {
        const v = await api.get('vehicles/' + o.vehicleId)
        if (v.id === o.vehicleId && v.customerId === o.customerId) {
          row.vehicle = [v.year, v.make, v.model].filter(Boolean).join(' ')
          row.plate = v.licensePlate || ''
          row.color = v.color || ''
        }
      } catch (e) {
        if (e.message.includes('429')) throw e
      }
    }
    const oil = inspectOil(o)?.find(
      (j) => j.eligible || j.result === 'Oil change',
    )
    if (oil) {
      row.oilJob = oil.id || null; row.oil = oil.matches.join(' / ')
      const saved = (
        await db
          .collection('static_stickers')
          .doc(stickerId(api.shop, o.id, oil.id))
          .get()
      ).data()
      row.print = saved?.printJobId
        ? (await db.collection('printJobs').doc(saved.printJobId).get()).data()
            ?.status || 'saved'
        : saved
          ? 'saved'
          : ''
    }
    if (JSON.stringify(prior) !== JSON.stringify(row))
      batch.set(history(o.id), row)
    if (!row.posted) rows.push(row)
  }
  if (pending.length)
    warning = pending.length + ' orders awaiting posting verification'
  const live = {
    at: now,
    laborAware: true, full: full ? now : prev.full,
    rows,
    labels: [...labels],
    names,
    roster, namesAt,
    missing: pending,
    warning,
  }
  if (Buffer.byteLength(JSON.stringify(live)) > 820000)
    throw Error('Board size')
  batch.set(base, live)
  await batch.commit()
}
module.exports = { root, serve, collect, rule, evolve, day }
