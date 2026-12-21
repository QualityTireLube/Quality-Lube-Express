window.startTech = function (profile) {
  if (
    profile.role !== 'admin' &&
    !profile.allowedTabs?.includes('ro-status-tab')
  )
    return
  const root = document.getElementById('techRoot'),
    orders = document.getElementById('techOrders')
  const { day, measure } = TechTime,
    uid = firebase.auth().currentUser.uid
  const esc = (x) =>
    String(x ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
  const mins = (t) =>
    t == null ? '—' : Math.floor(Math.max(t, 0) / 60000) + 'm'
  const time = (t) =>
    t
      ? new Date(t).toLocaleTimeString('en-US', {
          timeZone: 'America/Chicago',
          hour: 'numeric',
          minute: '2-digit',
        })
      : '—'
  const $ = (s) => root.querySelector(s),
    all = (s) => [...root.querySelectorAll(s)]
  const options = (list, v) =>
    list
      .map(
        (x) =>
          '<option ' + (v === x ? 'selected' : '') + '>' + esc(x) + '</option>',
      )
      .join('')
  const btn = (id, t) =>
    '<button type="button" data-do="' + id + '">' + esc(t) + '</button>'
  const input = (k, v) =>
    '<input aria-label="' +
    k +
    '" data-k="' +
    k +
    '" maxlength="120" value="' +
    esc(v) +
    '">'
  const check = (k, v, t) =>
    '<label><input type="checkbox" data-k="' +
    k +
    '" ' +
    (v ? 'checked' : '') +
    '> ' +
    esc(t) +
    '</label>'
  const read = (node) =>
    Object.fromEntries(
      [...node.querySelectorAll('[data-k]')].map((x) => [
        x.dataset.k,
        x.type === 'checkbox' ? x.checked : x.value,
      ]),
    )
  const key = 'tech-' + uid
  const link = new URL(location.href).searchParams.get('board')
  let id = link || localStorage.getItem(key),
    mode = 'Orders',
    data,
    b,
    page = 0,
    report = [],
    audio,
    loading = false,
    alerts = new Map(),
    previous = null,
    started = false
  const name = (id) => (id ? data.names[id] || 'Staff #' + id : 'Unassigned')
  const groups = () => [...new Set(data.rules.map((r) => r.group))]
  const rule = (r) =>
    data.rules.find((x) => x.label === r.label) || { group: r.label }
  const defaults = () => ({
    name: 'Shop overview',
    groups: groups(),
    vehicle: true,
    staff: true,
    arrival: true,
    oil: true,
    jobs: true,
    next: true,
    progress: true,
    size: 18,
    volume: 35,
    rotate: 15,
  })
  async function call(op, values = {}) {
    const u = firebase.auth().currentUser
    if (!u || u.uid !== uid) throw Error('Sign in again')
    const res = await fetch(
      'https://us-central1-qualityexpress-c19f2.cloudfunctions.net/roPortal/staff/board',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + (await u.getIdToken()),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ op, ...values }),
        signal: AbortSignal.timeout(op==='poll'?110000:25000),
      },
    )
    if (res.status === 403) {
      root.replaceChildren()
      throw Error('Board access denied')
    }
    if (!res.ok) throw Error('Check connection or settings')
    return res.json()
  }
const phases=['Check-in','Safety','Diagnosis','Estimate','Parts','Repairs','Pickup']
const icons=['M4 16H2V10L5 5H19L22 10V16H20M8 16H16M2 10H22M5 13H7M17 13H19M4 16V19H8V16M16 16V19H20V16','M16 16L22 22M18 10A8 8 0 1 1 2 10A8 8 0 1 1 18 10M6 10L9 13L14 8','M2 7L12 2L22 7V17L12 22L2 17ZM2 7L12 12L22 7M12 12V22M7 5L17 10','M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M12 6V12L16 14','M14 3L17 2L14 6L18 10L22 7Q23 16 14 14L6 22L2 18L10 10Q9 5 14 3Z','M15 9A6 6 0 1 1 3 9A6 6 0 1 1 15 9M13 13L22 22M17 17L20 14M20 20L22 18']
icons.splice(3,1)
icons.splice(1,0,'M12 2L21 6V11Q21 18 12 22Q3 18 3 11V6ZM8 12L11 15L16 9')
icons.splice(3,0,'M5 2H15L19 6V22H5ZM9 9H15M9 13H15M9 17H12')
const lookup={"quick lube":7,"phone/walkin estimate":7,"customer concer":7,"testing concer":2,"extended warranty cal":7,"extended warranty ap":7,"next to work on 10":5,"drop off":0,"bay 1":5,"bay 2":5,"bay 3":5,"bay 4":5,"tires in":4,"tires ordered":4,"customer concern 1":2,"testing concern 2":2,"found concern step 3":3,"concern approval 4":3,"inspection needed 5":1,"performing insp 6":1,"inspection done 7":1,"awaiting insp appr 8":3,"parts ordered 9":4,"ext warranty call":7,"extended warranty app":7,"parts in, waiting cust":4,"needs to be submitted":7,"customer pickup bp":6,"customer pickup q/l":6,"balance due":7,"extended warranty":7,"vendor warranty":7}
function stagesView(rows){
 const lanes=phases.concat('Other updates').map(()=>[])

 for(const r of rows){
  const i=lookup[String(r.label).trim().toLowerCase()]
  lanes[Number.isInteger(i)?i:7].push(r)
 }

 const body=$('#tbBody')
 const left=$('.sgGrid')?.scrollLeft||0

 status((data.enabled?'Last scan · '+time(data.at)+' CT':'Tracking paused')+' '+(data.warning||''))

 function ticket(r){
  return '<div class="sgCard"><div class="sgArt">RO #'+
   esc(r.ro)+
   '<img alt="" src="/assets/stage-car.svg"></div>'+
   '<div class="sgText"><strong>'+
   esc(r.vehicle||'Vehicle pending')+
   '</strong><div>'+esc(r.label||'Unlabeled')+'</div><div class="sgWriter">Writer · '+esc(name(r.advisor))+
   '</div></div></div>'
 }

 function lane(i){
  const icon=icons[i]?
   '<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8"><path d="'+icons[i]+'"/></svg>':''

  return '<div class="sgLane"><div class="sgTitle">'+
   icon+(phases[i]||'Other updates')+
   ' <b>'+lanes[i].length+'</b></div>'+
   lanes[i].map(ticket).join('')+'</div>'
 }

 body.innerHTML='<div class="sgBar"><strong>'+
  esc(shopWide?'Entire shop':b.name)+' · '+
  rows.length+' ROs</strong>'+
  btn('scope',shopWide?'Use current board':'Show entire shop')+
  btn('poll','↻ Refresh')+
  btn('tv',root.classList.contains('tv')?'Exit TV':'TV mode')+
  '</div><div class="sgGrid">'+
  phases.map((_,i)=>lane(i)).join('')+
  '</div>'+
  (lanes[7].length?'<div class="sgOther">'+lane(7)+'</div>':'')

 $('.sgGrid').scrollLeft=left
}
  function shell() {
    orders.hidden = mode !== 'Orders'
    root.innerHTML =
      '<div class="tbNav">' +
      [
        'Orders',
        'Tech Board', 'Stage Board',
        'My Boards',
        ...((data ? data.admin : profile.role === 'admin')
          ? ['Daily Reports', 'Workflow Settings']
          : []),
      ]
        .map((x) => btn(x, x))
        .join('') +
      '</div><div role="status" id="tbStatus"></div><div id="tbBody"></div>'
    $('[data-do="' + mode + '"]').classList.add('selected')
  }
  function status(msg) {
    if ($('#tbStatus')) $('#tbStatus').textContent = msg
  }
  function chime() {
    if (!audio || !b.sound) return
    const o = audio.createOscillator(),
      g = audio.createGain()
    g.gain.value = Number(b.volume) / 250
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.4)
    o.frequency.value = 740
    o.connect(g)
    g.connect(audio.destination)
    o.start()
    o.stop(audio.currentTime + 0.42)
  }
  const progress = (n, t) =>
    '<div class="tbMeter"><progress value="' +
    n +
    '" max="' +
    (t || 1) +
    '"></progress><b>' +
    n +
    ' / ' +
    t +
    ' · ' +
    (t ? Math.round((100 * n) / t) : 0) +
    '%</b></div>'
  function card(r, conf) {
    const e = r.events.at(-1),
      approved = r.jobs.filter((j) => j.ok),
      done = approved.filter((j) => j.done),
      bay = conf.type === 'Bay'
    const m = measure(r.source||r),
      late = conf.warn > 0 && Date.now() - e.at >= conf.warn * 60000
    const ready = approved.length && approved.length === done.length
    const line = (x) => (x ? '<div>' + esc(x) + '</div>' : '')
    return (
      '<article data-until="' +
      (alerts.get(r.id) || 0) +
      '" class="' +
      (alerts.get(r.id) > Date.now() ? 'changed ' : '') +
      (late ? 'late ' : '') +
      (ready ? 'ready' : '') +
      '"><strong>#' +
      esc(r.ro) +
      ' <small>≈ ' +
      mins(Date.now() - e.at) +
      '</small></strong>' +
      (b.vehicle
        ? line(
            [r.color, r.vehicle, b.plate && r.plate].filter(Boolean).join(' '),
          )
        : '') +
      (b.arrival
        ? line(
            [
              r.created
                ? 'In ' + time(r.created) + ' · ' + mins(Date.now() - r.created)
                : '',
              r.promised ? 'Due ' + time(r.promised) : '',
              r.waiting === true
                ? 'Waiting'
                : r.waiting === false
                  ? 'Drop-off'
                  : '',
            ]
              .filter(Boolean)
              .join(' · '),
          )
        : '') +
      (b.staff
        ? line(
            'Tech ' +
              name(r.tech) +
              (r.advisor ? ' · Advisor ' + name(r.advisor) : ''),
          )
        : '') +
      (bay
        ? line('Bay ≈ ' + mins(m.production)) +
          (b.progress ? progress(done.length, approved.length) : '') +
          (b.jobs
            ? r.jobs
                .map(
                  (j) =>
                    '<div class="tbJob ' +
                    (j.ok ? '' : 'pending') +
                    '"><b>' +
                    (j.ok
                      ? j.done
                        ? '✓'
                        : '□'
                      : j.declined
                        ? 'Declined'
                        : 'Unapproved') +
                    '</b> ' +
                    esc(j.title) +
                    (b.staff && j.tech ? ' · ' + esc(name(j.tech)) : '') +
                    (j.ok && j.done
                      ? ' · ' +
                        (m.durations[j.id]
                          ? '≈ ' + mins(m.durations[j.id])
                          : time(j.done))
                      : '') +
                    '</div>',
                )
                .join('')
            : '') +
          (b.oil
            ? line(
                [r.oil, r.print && 'Sticker ' + r.print]
                  .filter(Boolean)
                  .join(' · '),
              )
            : '')
        : '') +
      (b.next
        ? '<footer>' +
          esc(
            ready
              ? (r.source?'✓ Board work complete':'✓ Approved work complete')
              : conf.next
                ? 'Next · ' + conf.next
                : '',
          ) +
          '</footer>'
        : '') +
      '</article>'
    )
  }

  const team=()=>b.techs || (b.tech?[String(b.tech)]:[])

  function choices(){
    const assigned=data.rows.flatMap(r=>[
      r.tech,...r.jobs.map(j=>j.tech)
    ])
    const list=data.roster?.length
      ?data.roster:Object.keys(data.names||{})
    return [...new Set([
      ...list,...assigned,...team()
    ].filter(x=>Number(x)>0).map(String))]
  }
  let shopWide=false
  function draw(){
    const ids=team()
    const valid=x=>ids.includes(String(x))
    const rows=[]
    for(const r of data.rows){
      if(b.id&&!b.groups.includes(rule(r).group))continue
      if(!ids.length || !/^bay\s*[1-4]$/i.test(String(r.label).trim())){
        rows.push(r)
        continue
      }
      const jobs=r.jobs.filter(j=>valid(j.tech||r.tech))
      if(!jobs.length&&(r.jobs.length||!valid(r.tech)))
        continue
      const ownOil=jobs.some(j=>j.id&&j.id===r.oilJob)
      const item={
        ...r,jobs,
        tech:jobs[0]?.tech||r.tech,
        oil:ownOil?r.oil:'',
        print:ownOil?r.print:''
      }
      Object.defineProperty(item,'source',{value:r})
      rows.push(item)
    }
    if(mode==='Stage Board')return stagesView(shopWide?data.rows:rows)
    const now = Date.now(),
      snap = new Map(
        rows.map((r) => [
          r.id,
          JSON.stringify([
            r,
            rule(r).warn > 0 &&
              now - r.events.at(-1).at >= rule(r).warn * 60000,
          ]),
        ]),
      )
    if (previous) {
      let changed = previous.size !== snap.size
      for (const [k, x] of snap)
        if (previous.get(k) !== x) {
          changed = true
          alerts.set(k, now + 10000)
        }
      if (changed) {
        chime()
        root.classList.add('tbFlash')
        setTimeout(() => root.classList.remove('tbFlash'), 3500)
      }
    }
    previous = snap
    const jobs = rows.flatMap((x) => x.jobs).filter((j) => j.ok)
    const sections = (b.id ? b.groups : groups()).map((g) => ({
      g,
      items: rows
        .filter((r) => rule(r).group === g)
        .sort((a, b) => a.events.at(-1).at - b.events.at(-1).at),
    }))

    const cols=[]
    for(const part of sections){
      if(!cols.length || !b.stacked?.includes(part.g))
        cols.push([])
      cols.at(-1).push(part)
    }
    const count = Math.max(
      1,
      Math.floor((root.clientWidth || 1000) / (Number(b.size) * 16)),
    )
    const pages = Math.max(1, Math.ceil(cols.length / count))

    if(b.holdPage){
      const saved=Number(localStorage.getItem(key+':page:'+b.id))
      page=Number.isInteger(saved)&&saved>=0?saved%pages:0
    }
    const chosen = cols.slice(
      (page % pages) * count,
      ((page % pages) + 1) * count,
    )
    const hour = Number(
      new Intl.DateTimeFormat('en-GB', {
        hour: '2-digit',
        timeZone: 'America/Chicago',
      }).format(now),
    )
    const stale =
      !data.at || now - data.at > (hour >= 6 && hour < 19 ? 100000 : 390000)
    status(
      !data.enabled
        ? 'Tracking paused. An administrator can enable it in Workflow Settings.'
        : !data.at
          ? 'Waiting for the first scan…'
          : (stale ? 'Stale data' : 'Last scan') +
            ' · ' +
            time(data.at) +
            ' CT · ≈ estimated · ' +
            data.warning,
    )
    $('#tbBody').innerHTML =
      '<div class="tbScreen ' +
      (b.light ? 'light' : '') +
      '" style="font-size:' +
      (Number(b.size) || 18) +
      'px"><div class="tbHead"><img src="/assets/img/logo-01.png" alt="Quality"><strong>' +
      esc(b.name) +
      ' · ' +
      rows.length +
      ' ROs</strong>' +
      progress(jobs.filter((x) => x.done).length, jobs.length) +
      btn('poll','↻ Refresh') + btn('tv', root.classList.contains('tv') ? 'Exit TV' : 'TV mode') +
      (b.sound
        ? btn('sound', audio?.state === 'running' ? 'Sound on' : 'Enable sound')
        : '') +
      (pages > 1
        ? btn('advance', (page % pages) + 1 + ' / ' + pages + ' ›')
        : '') +
      '</div><div class="tbGrid">' +
      chosen.map(col=>'<div class=tbStack><div class=tbTrack>'+col.map(
          (c) =>
            '<section><h3>' +
            esc(c.g) +
            ' · ' +
            c.items.length +
            '</h3>' +
            c.items.map((r) => card(r, rule(r))).join('') +
            '</section>').join('')+'</div></div>')
        .join('') +
      '</div></div>'
    if (root.classList.contains('tv')) {
      const grid = $('.tbGrid')

      grid.style.height=Math.max(160,
        root.getBoundingClientRect().bottom-
        grid.getBoundingClientRect().top-32)+'px'
      grid.style.gridTemplateRows='minmax(0,1fr)'

      all('.tbStack').forEach((box,i)=>{
        const track=box.firstChild
        track.style.display='flow-root'
        if(!b.stacked?.length)return

        box.style.cssText='min-height:0;overflow:hidden'
        const h=track.offsetHeight
        if(h<=box.clientHeight)return

        const copy=track.cloneNode(true)
        copy.setAttribute('aria-hidden','true')
        box.append(copy)

        const duration=h*1000/(Number(b.speed)||24)
        const pos=(performance.now()-scrollStart)%duration

        for(const part of [track,copy]){
          const anim=part.animate([
            {transform:'translateY(0)'},
            {transform:'translateY(-'+h+'px)'}
          ],{duration,iterations:Infinity})
          anim.currentTime=pos
        }
      })
      grid.scrollTop = offset
      if (offset >= grid.scrollHeight) grid.scrollTop = offset = 0
    }
  }
  setInterval(() => {
    for (const el of all('article.changed'))
      if (Number(el.dataset.until) < Date.now()) el.classList.remove('changed')
  }, 1000)

  const scrollStart=performance.now()
  window.addEventListener('resize',()=>{
    if(mode==='Tech Board' && b && root.offsetWidth)
      draw()
  })
  let offset = 0,
    lastTurn = Date.now()
  function advance() {
    const grid = $('.tbGrid')
    if (grid && grid.scrollTop + grid.clientHeight < grid.scrollHeight - 2)
      offset += Math.max(80, grid.clientHeight - 64)
    else {
      page++
      if(b.holdPage)
        localStorage.setItem(key+':page:'+b.id,String(page))
      offset = 0
    }
    lastTurn = Date.now()
    draw()
  }
  function edit() {
    const fields = {
      vehicle: 'Vehicle',
      plate: 'Plate in bay',
      staff: 'Technician and advisor',
      arrival: 'Arrival and promise',
      jobs: 'Job details',
      progress: 'Job progress',
      oil: 'Oil and sticker',
      next: 'Next step',
      holdPage: 'Turn off Page seconds (stay on current page)', light: 'Light theme',
      sound: 'Update chime',
    }
    $('#tbBody').innerHTML =
      '<h4>Personal boards</h4>' +
      data.boards.map((v, i) => btn('open' + i, v.name)).join('') +
      btn('new', 'New board') +
      '<div id="tbEdit"><p>Board name ' +
      input('name', b.name) + btn('save','Save my board') +
      '</p>' +
      Object.entries(fields)
        .map(([k, t]) => check(k, b[k], t))
        .join(' ') +
      '<p>Text size <select data-k="size">' +
      options(['16', '18', '22', '26'], String(b.size)) +
      '</select> Volume <input type="range" data-k="volume" value="' +
      Number(b.volume) +
      '"> Page seconds <input type="number" min="5" max="120" data-k="rotate" value="' +
      Number(b.rotate) +
      '"></p></div><h5>Technicians for Bays 1–4</h5><p>Other visible columns show all ROs.</p>'+
      btn('everyone','Select all technicians')+
      btn('any','All ROs including unassigned')+
      '<div id="team">'+choices()
      .slice().sort((a,b)=>name(a).localeCompare(name(b)))
      .map(x=>check(x,team().includes(x),
        name(x)+' #'+x)).join('')+'</div>'+
      (data.roster?.length?
        'No checks shows all ROs.':
        choices().length?
'Using employee directory and assigned IDs. Select only your technicians.':
'No employee or assignment data. Refresh Tech Board and reopen My Boards.')+
      '<h5>Visible columns</h5>Scroll speed (pixels/sec) <select data-k="speed">'+options(["12","18","24","32","40"],String(b.speed||24))+'</select>' +
      [...new Set([...b.groups, ...groups()])]
        .filter((g) => groups().includes(g))
        .map(
          (g) =>
            '<div class="tbGroup">' +
            btn('up', '↑') +
            btn('down', '↓') +
            check('group', b.groups.includes(g), g) + check('stack',!!b.stacked?.includes(g),'Stack under previous') +
            '</div>',
        )
        .join('') +
      btn('save', 'Save my board') +
      (b.id
        ? btn('delete', 'Delete board') +
          ' <a target="_blank" rel="noopener" href="/admin/dashboard.html?board=' +
          encodeURIComponent(b.id) +
          '">Open saved TV link ↗</a>'
        : '')
  }
  function workflow() {
    $('#tbBody').innerHTML =
      '<p>Shop-wide rules apply to future observations. Give labels the same column name to combine them. Bay labels show detailed jobs. Warning minutes of zero disable warnings.</p>' +
      check(
        'enabled',
        data.enabled,
        'Collect RO history even when Auto Generate is off',
      ) +
      btn('configure', 'Save shop rules') +
      '<div class="tbScroll"><table><thead><tr><th>Tekmetric label</th><th>Column</th><th>Category</th><th>Department</th><th>Next step</th><th>Warn min</th></tr></thead><tbody>' +
      data.rules
        .map(
          (r) =>
            '<tr><td>' +
            esc(r.label) +
            '</td><td>' +
            input('group', r.group) +
            '</td><td><select data-k="type">' +
            options(data.types, r.type) +
            '</select></td><td>' +
            input('dept', r.dept) +
            '</td><td>' +
            input('next', r.next) +
            '</td><td>' +
            input('warn', r.warn) +
            '</td></tr>',
        )
        .join('') +
      '</tbody></table></div>'
  }
  let csv = []
  function summary() {
    const date = $('#tbDate').value,
      department = $('#tbDept').value,
      tech = $('#tbTech').value
    const match = (d) => !department || department === d
    const list = report
      .map((r) => ({ ...r, ...measure(r) }))
      .filter((r) => !department || r.events.some((e) => match(e.dept)))
    const posted = list.filter((r) => r.posted && day(r.posted) === date)
    const by = new Map(),
      delay = []
    csv = [
      [
        'Technician',
        'RO',
        'Vehicle',
        'Job',
        'Completed CT',
        'Est. job minutes',
        'Posted RO minutes',
        'Est. bay minutes',
        'Est. parts minutes',
      ],
    ]
    const num = (x) => (x == null ? '' : Math.round(x / 60000))
    for (const r of list) {
      for (const j of r.jobs) {
        if (
          !j.ok ||
          !j.done ||
          day(j.done) !== date ||
          !match(r.departments[j.id]) ||
          (tech && tech !== String(j.tech))
        )
          continue
        const key = name(j.tech) + (j.tech ? ' #' + j.tech : '')
        if (!by.has(key)) by.set(key, new Map())
        const ros = by.get(key)
        if (!ros.has(r)) ros.set(r, [])
        ros.get(r).push(j)
        csv.push([
          key,
          r.ro,
          r.vehicle,
          j.title,
          time(j.done),
          num(r.durations[j.id]),
          r.posted ? num(r.total) : '',
          num(r.production),
          num(r.totals.Parts || 0),
        ])
      }
      if (r.posted && day(r.posted) === date)
        delay.push(
          '<details><summary>#' +
            esc(r.ro) +
            ' · ' +
            mins(r.total) +
            ' total · ' +
            mins(r.production) +
            ' production · ' +
            mins(r.initial) +
            ' initial wait · ' +
            mins(r.totals.Finished || 0) +
            ' after work · ' +
            mins(r.totals.Parts || 0) +
            ' parts · ' +
            mins(r.totals.Approval || 0) +
            ' approval · ' +
            mins(r.after) +
            ' after hours</summary>' +
            r.spans
              .map(
                (s) =>
                  '<div>' +
                  day(s.a) +
                  ' ' +
                  time(s.a) +
                  ' · ' +
                  esc(s.label) +
                  ' / ' +
                  esc(s.state) +
                  ' · ' +
                  mins(s.b - s.a) +
                  ' (' +
                  mins(s.working) +
                  ' during shop hours)</div>',
              )
              .join('') +
            '</details>',
        )
    }
    const sum = (f) => posted.reduce((n, r) => n + (f(r) || 0), 0)
    const valid = posted.filter((r) => r.total != null),
      arrivals = posted.filter((r) => r.initial != null)
    $('#tbReport').innerHTML =
      '<h3>Daily report · ' +
      date +
      ' CT</h3><p>' +
      posted.length +
      ' posted · ' +
      mins(valid.length ? sum((r) => r.total) / valid.length : null) +
      ' avg turnaround · ' +
      mins(posted.length ? sum((r) => r.production) / posted.length : null) +
      ' avg production · ' +
      mins(arrivals.length ? sum((r) => r.initial) / arrivals.length : null) +
      ' avg initial wait · ' +
      mins(sum((r) => r.totals.Parts)) +
      ' parts · ' +
      mins(sum((r) => r.totals.Approval)) +
      ' approval</p><p>Posted totals cover whole ROs touching this department. Technician filters affect job credits only. Times between completions estimate bay work from 6 AM to 7 PM Central. Delays include overnight time.</p>' +
      btn('expand', 'Expand all') +
      btn('print', 'Print / PDF') +
      btn('csv', 'Excel CSV') +
      '<h4>Completed jobs · ' +
      (csv.length - 1) +
      '</h4>' +
      [...by]
        .map(([k, ros]) => {
          let total = 0,
            count = 0
          const detail = [...ros]
            .map(
              ([r, jobs]) =>
                '<details open><summary>#' +
                esc(r.ro) +
                ' ' +
                esc(r.vehicle) +
                ' · ' +
                (r.posted ? mins(r.total) + ' total' : 'Unposted') +
                ' · ' +
                mins(r.production) +
                ' bay (whole RO)</summary>' +
                jobs
                  .map((j) => {
                    count++
                    total += r.durations[j.id] || 0
                    return (
                      '<div>✓ ' +
                      esc(j.title) +
                      ' · ' +
                      time(j.done) +
                      ' · ' +
                      mins(r.durations[j.id]) +
                      '</div>'
                    )
                  })
                  .join('') +
                '</details>',
            )
            .join('')
          return (
            '<h5>' +
            esc(k) +
            ' · ' +
            ros.size +
            ' ROs · ' +
            count +
            ' jobs · ' +
            mins(total) +
            ' timed</h5>' +
            detail
          )
        })
        .join('') +
      '<h4>Posted RO timelines</h4>' +
      delay.join('') +
      '<h4>Review</h4>' +
      list
        .filter((r) => r.issues.length)
        .map(
          (r) =>
            '<div>#' + esc(r.ro) + ' · ' + esc(r.issues.join(', ')) + '</div>',
        )
        .join('')
  }
  async function reports() {
    $('#tbBody').innerHTML =
      '<input id="tbDate" type="date" value="' +
      day(Date.now()) +
      '"><select id="tbDept"><option value="">All departments</option></select><select id="tbTech"><option value="">All technicians</option></select><div id="tbReport"></div>'
    $('#tbDate').onchange = async () => {
      const d = $('#tbDate').value
      $('#tbReport').textContent = 'Loading…'
      try {
        const result = await call('report', { data: d })
        if ($('#tbDate')?.value !== d) return
        report = result.rows
        $('#tbDept').innerHTML =
          '<option value="">All departments</option>' +
          options([
            ...new Set(
              report
                .flatMap((r) => r.events.map((e) => e.dept))
                .filter(Boolean),
            ),
          ])
        $('#tbTech').innerHTML =
          '<option value="">All technicians</option>' +
          [...new Set(report.flatMap((r) => r.jobs.map((j) => j.tech)))]
            .map(
              (k) =>
                '<option value="' +
                esc(String(k)) +
                '">' +
                esc(name(k)) +
                '</option>',
            )
            .join('')
        summary()
      } catch (e) {
        status(e.message)
      }
    }
    $('#tbDept').onchange = $('#tbTech').onchange = summary
    await $('#tbDate').onchange()
  }
  async function refresh() {
    if (loading) return
    loading = true
    try {
      const next = await call(data ? 'live' : 'init')
      if (!data) {
        b = next.boards.find((x) => x.id === id) || next.boards[0]
        data = next
        if (!b) b = defaults()
        shell()
        if (link && !next.boards.some((x) => x.id === link)) {
          mode = 'My Boards'
          shell()
          edit()
          status('This board is unavailable for your account.')
          return
        }
        if (link && !started) {
          root.classList.add('tv')
          started = true
        }
      } else data = { ...next, boards: data.boards }
      if (['Tech Board','Stage Board'].includes(mode)) draw()
      if (mode === 'My Boards') edit()
      if (
        !data.admin &&
        ['Workflow Settings', 'Daily Reports'].includes(mode)
      ) {
        mode = 'Tech Board'
        shell()
        draw()
        return
      }
      if (mode === 'Workflow Settings' && data.admin) workflow()
      if (mode === 'Daily Reports' && data.admin) await reports()
    } catch (e) {
      status('Disconnected · ' + e.message + ' · retrying')
    } finally {
      loading = false
    }
  }
  root.onclick = async (ev) => {
    const el = ev.target.closest('[data-do]'),
      a = el?.dataset.do
    if (!a || (loading && el.parentElement.classList.contains('tbNav'))) return
    try {
      if (el.parentElement.classList.contains('tbNav')) {
        mode = a
        shell()
        previous = null
        offset = page = 0
        if (mode !== 'Orders') {
          if (data && mode === 'Tech Board') draw()
          await refresh()
        }

      } else if(a==='scope'){shopWide=!shopWide;draw()} else if(a==='poll'){
        if(loading)
          return status('Updating. Try again shortly.')
        loading=true
        el.disabled=true
        status('Checking Tekmetric…')
        try{
          const next=await call('poll')
          if(next.note)return status(next.note)
          if(!next.at || next.at<=data.at)
            return status('No newer scan confirmed.')
          data={...next,boards:data.boards}
          draw()
          status('Updated from Tekmetric · '+
            time(data.at)+' CT · '+data.warning)
        }catch{
          status('Refresh failed. Check the connection and try again.')
        }finally{
          loading=false
          el.disabled=false
        }
      } else if (a === 'tv') {
        root.classList.toggle('tv')
        if (root.classList.contains('tv'))
          root.requestFullscreen?.().catch(() => {})
        else if (document.fullscreenElement) document.exitFullscreen()
        draw()
      } else if (a === 'sound') {
        audio ??= new AudioContext()
        await audio.resume()
        chime()
        draw()
      } else if (a === 'advance') advance()
      else if (a === 'up' || a === 'down') {
        const node = el.parentElement,
          n = a === 'up' ? node.previousElementSibling : node.nextElementSibling
        if (n?.classList.contains('tbGroup'))
          a === 'up' ? n.before(node) : n.after(node)

      } else if(a==='everyone'||a==='any'){
        all('#team input').forEach(
          x=>x.checked=a==='everyone'
        )
      } else if (a === 'new' || a.startsWith('open')) {
        b = a === 'new' ? defaults() : data.boards[Number(a.slice(4))]
        edit()
      } else if (a === 'save' || a === 'delete') {
        if (a === 'delete' && !confirm('Delete this personal board?')) return

        if(a==='save'&&team().length&&
          choices().length&&!$('#team input:checked')&&
          !confirm('Remove technician filtering and show all ROs?'))
          return
        const item = {
          techs:choices().length?
            all('#team input:checked').map(x=>x.dataset.k):
            team(),
          ...read($('#tbEdit')),
          id: b.id || crypto.randomUUID(),
          groups: all('.tbGroup [data-k=group]:checked').map((x) =>
            x.parentElement.textContent.trim(),
          ),
        }

        item.stacked=all('.tbGroup')
          .filter(row=>
            row.querySelector('[data-k=stack]').checked &&
            row.querySelector('[data-k=group]').checked)
          .map(row=>row.querySelector('label').textContent.trim())
          .filter(g=>g!==item.groups[0])
        const boards = data.boards.filter((x) => x.id !== b.id)
        if (a === 'save') {
          if (!item.name.trim() || !item.groups.length)
            return status('Enter a name and select at least one column.')
          boards.push(item)
        }
        await call('save', { data: boards })
        b = a === 'save' ? item : boards[0] || defaults()
        data.boards = boards
        localStorage.setItem(key, b.id || '')
        edit()
        status('Saved')
      } else if (a === 'configure') {
        const rules = all('tbody tr').map((tr, i) => ({
          ...read(tr),
          label: data.rules[i].label,
          warn: Number(tr.querySelector('[data-k=warn]').value),
        }))
        await call('configure', {
          data: rules,
          enabled: $('[data-k=enabled]').checked,
        })
        await refresh()
        status('Shop settings saved')
      } else if (a === 'expand' || a === 'print') {
        all('details').forEach((x) => (x.open = true))
        if (a === 'print') {
          const w = window.open('', '_blank')
          if (!w) return status('Allow pop-ups to print this report.')
          w.document.body.style = 'font:14px/1.6 system-ui'
          const copy = $('#tbReport').cloneNode(true)
          copy.querySelectorAll('button').forEach((x) => x.remove())
          w.document.body.append(copy)
          w.print()
        }
      } else if (a === 'csv') {
        const file = csv
          .map((r) =>
            r
              .map(
                (x) =>
                  '"' +
                  String(x)
                    .replace(/^([\s]*[=+@-])/, "'$1")
                    .replaceAll('"', '""') +
                  '"',
              )
              .join(','),
          )
          .join('\r\n')
        const anchor = document.createElement('a')
        anchor.href = URL.createObjectURL(
          new Blob(['\ufeff' + file], { type: 'text/csv' }),
        )
        anchor.download = 'Tech-' + $('#tbDate').value + '.csv'
        anchor.click()
        setTimeout(() => URL.revokeObjectURL(anchor.href), 10000)
      }
    } catch (e) {
      status(e.message)
    }
  }
  shell()
  if (link) {
    document.querySelector('a[href="#ro-status-tab"]')?.click()
    mode = 'Tech Board'
    shell()
    refresh()
  }
  setInterval(() => {
    if (['Tech Board','Stage Board'].includes(mode) && root.offsetWidth) refresh()
  }, 30000)
  setInterval(() => {
    if (
      mode === 'Tech Board' &&
      root.classList.contains('tv') &&
      b &&
      !b.holdPage && Date.now() - lastTurn > Math.max(5, Number(b.rotate) || 15) * 1000
    )
      advance()
  }, 1000)
}
