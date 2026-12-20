;(function (root) {
  const tz = 'America/Chicago'
  const fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: tz })
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    hourCycle: 'h23',
  })
  const day = (t) => fmt.format(t)
  function business(a, b) {
    let ms = 0
    while (a < b) {
      const next = Math.min(b, (Math.floor(a / 3600000) + 1) * 3600000)
      const h = Number(clock.format(a))
      if (h >= 6 && h < 19) ms += next - a
      a = next
    }
    return ms
  }
  function measure(row, now = Date.now()) {
    const { created, posted, events } = row,
      end = posted || now
    const issues = new Set(),
      totals = {},
      spans = [],
      jobs = row.jobs
        .filter((j) => j.ok && j.done)
        .sort((a, b) => a.done - b.done)
    const total = created && created <= end ? end - created : null
    if (created && events[0]?.at > created + 360000)
      issues.add('Partial history')
    if (total === null) issues.add('Check RO timestamps')
    if (row.jobs.some((j) => j.issue)) issues.add('Missing completion time')
    if (row.jobs.some((j) => j.ok && j.done && !j.tech))
      issues.add('Missing technician')
    if (posted && row.jobs.some((j) => j.ok && !j.done))
      issues.add('Posted with unfinished jobs')
    const start = created || events[0]?.at || end
    let first = start
    function span(a, b, e) {
      if (b <= a) return
      const working = business(a, b)
      spans.push({ ...e, a, b, working })
      totals[e.state] = (totals[e.state] || 0) + b - a
    }
    const final =
      jobs.length && row.jobs.filter((j) => j.ok).length === jobs.length
        ? jobs.at(-1).done
        : 0
    for (const [i, e] of events.entries()) {
      const a = Math.max(start, e.at),
        b = Math.min(end, events[i + 1]?.at || end)
      if (i === 0 && a > first)
        span(first, Math.min(end, a), {
          state: 'Unobserved',
          label: 'Before tracking',
        })
      if (final && final < b && final >= start && e.state !== 'Finished') {
        span(a, final, e)
        span(Math.max(a, final), b, { ...e, state: 'Finished' })
      } else span(a, b, e)
    }
    const durations = {},
      departments = {}
    let prev = start
    for (const j of jobs) {
      const slices = spans.filter(
        (s) => s.state === 'Bay' && s.b > prev && s.a < j.done,
      )
      const ms = slices.reduce(
        (n, s) => n + business(Math.max(s.a, prev), Math.min(s.b, j.done)),
        0,
      )
      departments[j.id] =
        slices.at(-1)?.dept ||
        spans.find((s) => s.a <= j.done && s.b >= j.done)?.dept ||
        ''
      if (
        !ms ||
        j.done > end ||
        jobs.some((k) => k !== j && k.done === j.done)
      ) {
        durations[j.id] = null
        issues.add('Unclear job interval')
      } else durations[j.id] = ms
      prev = Math.max(prev, j.done)
    }
    const production = spans
      .filter((s) => s.state === 'Bay')
      .reduce((n, s) => n + s.working, 0)
    const after = spans.reduce((n, s) => n + s.b - s.a - s.working, 0)
    const bay = events.find((e) => e.state === 'Bay')
    const initial =
      created && bay && bay.at >= created && bay.at <= end
        ? bay.at - created
        : null
    return {
      initial,
      total,
      spans,
      totals,
      durations,
      departments,
      production,
      after,
      issues: [...issues],
    }
  }
  root.TechTime = { day, measure, business }
})(globalThis)
