const q = new URLSearchParams(location.search), screen = q.get('screen') ?? 'home'
if (q.get('dark')) document.documentElement.classList.add('dark')
const S = document.getElementById('s')
const data = await (await fetch('/src/data/boards/campaign.json')).json()
const NAMES = ['Lo Shu','Magic Square','Melencolia','Gusuryak','36 Officers','Diabolique','Number Place','Dokushin','Seventeen','Decadoku','Dodeka','Hexadeca']
const RANK = ['Medium','Advanced','Hard','Expert','Severe','Fiendish','Diabolical','Extreme','Master','Grand','Sovereign','Grandmaster']
const YEAR = ['650 BC','1275','1514','1700','1782','1895','1979','1984','2012','2005','2010','2011'], PLACE = ['Luo River','Hangzhou','Nuremberg','Seoul','St Petersburg','Paris','New York','Tokyo','Dublin','New York','London','London']
const ZONE = ['#2a9d8f','#f9a03f','#6a4c93','#e84a5f']
const all = data.levels.flatMap(l => l.stages.map((s, i) => ({ ...s, level: l.level, stage: i + 1, n: +l.shape })))
const box = { 9: [3, 3], 10: [2, 5], 12: [3, 4], 15: [3, 5] }
const TIMES = ['6:12','7:40','8:03','9:31','7:58']
const state = b => b.level < 3 ? (b.stage % 3 ? 'done' : 'clean') : b.level === 3 ? (b.stage < 6 ? (b.stage % 3 ? 'done' : 'clean') : b.stage === 6 ? 'started' : b.stage < 9 ? 'open' : 'locked') : b.stage === 1 ? 'open' : 'locked'
const polar = (cx, cy, r, a) => [cx + r * Math.sin(a * Math.PI / 180), cy - r * Math.cos(a * Math.PI / 180)].map(v => v.toFixed(2)).join(' ')
const ray = (cx, cy, r1, r2, a) => `M${polar(cx, cy, r1, a)}L${polar(cx, cy, r2, a)}`
const min = Math.log(all[0].effort), max = Math.log(all.at(-1).effort)
const hash = i => { const v = Math.abs(Math.sin(i * 12.9898) * 43758.5453); return v - Math.floor(v) }
const MARK_A = 'M58.09 92.90L43.57 92.90C42.90 92.90 42.31 93.31 42.08 93.94L40.25 98.95C40.02 99.58 39.42 100.00 38.76 100.00L3.77 100.00C1.69 100.00 0.00 98.31 0.00 96.23L18.58 8.10C18.91 6.24 20.27 4.33 22.35 4.33L79.84 4.22C81.93 4.22 83.23 5.80 83.62 8.00L102.19 96.23C102.19 98.31 100.50 100.00 98.42 100.00L63.54 100.00C62.93 100.00 62.37 99.65 62.11 99.10L59.52 93.79C59.26 93.24 58.70 92.90 58.09 92.90Z'
const MARK_G = 'M180.54 98.53L174.33 98.55C171.64 98.39 169.03 97.00 168.17 94.15L167.76 93.66C167.76 93.66 164.18 96.10 159.16 97.00C149.62 98.70 145.39 98.04 145.39 98.04C118.04 98.04 99.27 75.86 99.27 48.50C99.27 21.98 120.77 0.48 147.29 0.48L147.30 0.48C170.69 0.00 197.53 14.85 197.39 50.57L197.39 90.26C197.39 99.56 189.84 98.53 180.54 98.53Z'

/** The figure: givens are ink, what the player wrote is a smaller square, what is empty is a dot. */
function figure(b, x, y, size, { filled = 0, soft = false, ticks = false } = {}) {
  const n = b.n, c = size / n, [r, k] = box[n]
  let ink = '', mid = '', dots = ''
  for (let i = 0; i < n * n; i++) {
    const cx = x + (i % n + .5) * c, cy = y + (Math.floor(i / n) + .5) * c, sq = h => `M${cx - h} ${cy - h}h${2 * h}v${2 * h}h${-2 * h}z`
    if (b.givens[i] !== '.') ink += sq(c * .5 - .5)
    else if (filled && hash(i + 7) < filled) mid += sq(c * .24)
    else dots += sq(Math.max(.5, c * .035))
  }
  let edge = ''
  if (ticks) for (let i = 0; i <= n; i++) {
    const a = x + i * c, d = y + i * c, h = i % k ? 4 : 10, v = i % r ? 4 : 10
    edge += `M${a} ${y - 6}v${-h}M${a} ${y + size + 6}v${h}M${x - 6} ${d}h${-v}M${x + size + 6} ${d}h${v}`
  }
  return `<path d="${ink}" fill="${soft ? 'var(--w)' : 'var(--i)'}"/><path d="${mid}" fill="var(--i)"/><path d="${dots}" fill="var(--s)"/><path d="${edge}" stroke="var(--i)" fill="none"/>`
}
const svg = (inner, w = 390, h = 844) => `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inner}</svg>`

/* ---------------------------------------------------------------- the ring */
const CX = 195, CY = 900, HUB = 204, BASE = 256, STEP = 2.5
function ring(turn, chosen) {
  let out = '', by = { shut: '', open: '', done: '', half: '', cap: '' }, fine = '', levels = ''
  all.forEach((b, i) => {
    const a = i * STEP - turn, w = ((a + 540) % 360) - 180
    if (Math.abs(w) > 48) return
    const len = 12 + 74 * (Math.log(b.effort) - min) / (max - min), st = state(b)
    const half = .78, r2 = BASE + len
    const body = `M${polar(CX, CY, BASE, w - half)}L${polar(CX, CY, r2, w - half)}L${polar(CX, CY, r2, w + half)}L${polar(CX, CY, BASE, w + half)}Z`
    if (st === 'done' || st === 'clean') by.done += body; else if (st === 'started') by.half += body; else if (st === 'open') by.open += body; else by.shut += body
    if (st === 'clean') by.cap += `M${polar(CX, CY, r2 + 5, w - half)}L${polar(CX, CY, r2 + 5, w + half)}`
    fine += ray(CX, CY, BASE - 10, BASE - (b.stage === 1 ? 26 : 5), w - (b.stage === 1 ? STEP / 2 : 0))
    if (b.stage === 6) {
      const mid = w + STEP / 2, lit = b.level === chosen.level
      levels += `<text transform="translate(${polar(CX, CY, BASE - 35, mid)}) rotate(${mid})" text-anchor="middle" font-size="${lit ? 20 : 14}" font-weight="600" ${lit ? '' : 'class="soft"'}>${b.level}</text>`
    }
  })
  out += `<circle cx="${CX}" cy="${CY}" r="${BASE - 10}" fill="none" stroke="var(--w)"/>`
  out += `<path d="${by.shut}" fill="var(--p)" stroke="var(--w)"/><path d="${by.open}" fill="var(--p)" stroke="var(--i)"/><path d="${by.half}" fill="var(--z)"/><path d="${by.done}" fill="var(--i)"/><path d="${by.cap}" stroke="var(--i)" stroke-width="2"/><path d="${fine}" stroke="var(--i)" fill="none"/>`
  return out + levels
}
const needle = () => `<path d="M${CX} ${CY - BASE - 86}l-6 -9h12z" fill="var(--i)"/><path d="M${CX} ${CY - BASE - 84}V${CY - HUB - 4}" stroke="var(--i)" stroke-dasharray="1 3"/>`
const hub = (a, b) => `<circle cx="${CX}" cy="${CY}" r="${HUB}" fill="var(--i)"/><text x="${CX}" y="764" text-anchor="middle" font-size="28" font-weight="600" style="fill:var(--p)">${a}</text><text x="${CX}" y="788" text-anchor="middle" font-size="12" style="fill:var(--p)">${b}</text>`

/* the five marks on top: each shows its own reading */
function marks() {
  const y = 69, X = [39, 117, 195, 273, 351], at = i => X[[2, 0, 1, 3, 4][i]], done = all.filter(b => ['done', 'clean'].includes(state(b))).length
  let dial = ''
  for (let i = 0; i < 36; i++) dial += `<path d="${ray(at(3), y, 7, 12, i * 10)}" stroke="${i / 36 < done / 144 ? 'var(--i)' : 'var(--w)'}" stroke-width="1.4"/>`
  return `<g transform="translate(${at(0) - 19} ${y - 9.5}) scale(.19)" fill="var(--i)"><path d="${MARK_A}"/><path d="${MARK_G}"/></g>
  <path d="M${at(1) - 11} ${y - 11}h22v22h-22z" fill="none" stroke="var(--i)" stroke-width="1.5"/><text x="${at(1)}" y="${y + 4.5}" text-anchor="middle" font-size="12" font-weight="600">27</text>
  <path d="M${at(2) - 11} ${y - 11}h6v6h-6zM${at(2) + 5} ${y + 5}h6v6h-6z" fill="var(--i)"/><path d="M${at(2) + 5.5} ${y - 10.5}h5v5h-5zM${at(2) - 10.5} ${y + 5.5}h5v5h-5zM${at(2) - 4} ${y - 8}h8M${at(2) - 4} ${y + 8}h8M${at(2) - 8} ${y - 4}v8M${at(2) + 8} ${y - 4}v8" fill="none" stroke="var(--i)" stroke-width="1.5"/>
  ${dial}
  <path d="M${at(4) - 11} ${y - 7}h22M${at(4) - 11} ${y}h22M${at(4) - 11} ${y + 7}h22" stroke="var(--i)" stroke-width="1.5"/><path d="M${at(4) - 5} ${y - 10}h4v6h-4zM${at(4) + 4} ${y - 3}h4v6h-4zM${at(4) - 8} ${y + 4}h4v6h-4z" fill="var(--i)"/>`
}

function home(turn) {
  const i = ((Math.round(turn / STEP) % 144) + 144) % 144, b = all[i], st = state(b)
  document.documentElement.style.setProperty('--z', ZONE[Math.floor((b.level - 1) / 3)])
  const id = `${b.level}-${b.stage}`, big = id.length > 4 ? 76 : 104
  const size = 252, x = CX - size / 2, y = 262
  S.innerHTML = svg(marks()
    + `<text x="${CX}" y="136" text-anchor="middle" font-size="20" font-weight="600">${NAMES[b.level - 1]}</text>`
    + `<text x="${CX}" y="${226 - (104 - big) * .25}" text-anchor="middle" font-size="${big}" font-weight="600" letter-spacing="${-big * .06}">${id}</text>`
    + `<text x="16" y="184" font-size="12"><tspan font-weight="600">${RANK[b.level - 1]}</tspan><tspan x="16" dy="16" class="soft">${b.n} × ${b.n}</tspan></text>`
    + `<text x="374" y="184" text-anchor="end" font-size="12"><tspan font-weight="600">${YEAR[b.level - 1]}</tspan><tspan x="374" dy="16" class="soft">${PLACE[b.level - 1]}</tspan></text>`
    + figure(b, x, y, size, { filled: st === 'started' ? .4 : st === 'done' || st === 'clean' ? 1 : 0, soft: st === 'locked', ticks: true })
    + ring(turn, b) + needle()
    + (st === 'started' ? hub('Continue', '12:41') : st === 'locked' ? hub('Closed', `${b.level}-1 opens this level`) : st === 'open' ? hub('Play', 'new') : hub('Play again', `best ${TIMES[b.stage % 5]}`)))
}

function level(l) {
  const list = all.filter(b => b.level === l); document.documentElement.style.setProperty('--z', ZONE[Math.floor((l - 1) / 3)])
  let g = ''
  const size = 92, gx = (390 - 32 - 3 * size) / 2, top = 262, rh = 128
  list.forEach((b, i) => {
    const x = 16 + (i % 3) * (size + gx), y = top + Math.floor(i / 3) * rh, st = state(b)
    g += figure(b, x, y, size, { filled: st === 'started' ? .4 : st === 'done' || st === 'clean' ? 1 : 0, soft: st === 'locked' })
    if (st === 'started') g += `<path d="M${x - 6} ${y - 6}h${size + 12}v${size + 12}h${-size - 12}z" fill="none" stroke="var(--z)" stroke-width="2"/>`
    g += `<text x="${x}" y="${y + size + 17}" font-size="12" font-weight="600" ${st === 'locked' ? 'class="soft"' : ''}>${b.stage}</text>`
    const right = st === 'started' ? '12:41' : st === 'done' || st === 'clean' ? TIMES[i % 5] : ''
    g += `<text x="${x + size}" y="${y + size + 17}" text-anchor="end" font-size="12">${right}</text>`
    if (st === 'clean') g += `<path d="M${x + size - 48} ${y + size + 9}h7v7h-7z" fill="var(--i)"/>`
  })
  S.innerHTML = svg(`<path d="M28 60l-9 9l9 9M362 60l9 9l-9 9" fill="none" stroke="var(--i)" stroke-width="1.5"/>
    <text x="40" y="73" font-size="12">${NAMES[l - 2]}</text><text x="350" y="73" font-size="12" text-anchor="end">${NAMES[l]}</text>
    <text x="10" y="222" font-size="168" font-weight="600" letter-spacing="-10">${l}</text>
    <text x="124" y="130" font-size="28" font-weight="600">${NAMES[l - 1]}</text>
    <text x="124" y="150" font-size="12"><tspan font-weight="600">${RANK[l - 1]}</tspan><tspan class="soft"> 9 × 9 · ${YEAR[l - 1]} · ${PLACE[l - 1]}</tspan></text>
    <text x="124" y="176" font-size="12"><tspan x="124">Dürer engraves a square of 16</tspan><tspan x="124" dy="16">numbers behind his angel. Its</tspan><tspan x="124" dy="16">last row reads 15 14: the year.</tspan></text>` + g
    + `<path d="${Array.from({ length: 73 }, (_, i) => `M${15 + i * 5} 798v${i % 6 ? 5 : 11}`).join('')}" stroke="var(--i)"/><path d="M15 794h${(5 + .4) / 12 * 360}" stroke="var(--z)" stroke-width="4"/>`)
}

function play(id) {
  const b = all.find(s => s.id === id), n = b.n, [r, k] = box[n], W = 374, X = 8, Y = n === 15 ? 102 : 108, c = W / n
  document.documentElement.style.setProperty('--z', ZONE[Math.floor((b.level - 1) / 3)])
  const sol = solve(b), at = n === 9 ? 40 : 112, chosen = at, row = Math.floor(at / n), col = at % n
  const G = Array.from(b.givens, s => s === '.' ? 0 : parseInt(s, 16)), D = G.map((g, i) => g || (hash(i + 7) < (n === 9 ? .38 : .3) && i !== at ? sol[i] : 0))
  // finish row 1 and the first box so that their marks show
  for (let i = 0; i < n; i++) D[i] ||= sol[i]
  const act = sol[at]; let bg = '', lines = '', t = '', notes = ''
  const same = D.map(d => d === (n === 9 ? 8 : 11)); const lit = n === 9 ? 8 : 11
  const boxOf = i => Math.floor(Math.floor(i / n) / r) * 100 + Math.floor(i % n / k)
  for (let i = 0; i < n * n; i++) {
    const rr = Math.floor(i / n), cc = i % n, x = X + cc * c, y = Y + rr * c
    if (same[i]) bg += `<path d="M${x} ${y}h${c}v${c}h${-c}z" fill="var(--i)"/>`
    else if (rr === row || cc === col || boxOf(i) === boxOf(at)) bg += `<path d="M${x} ${y}h${c}v${c}h${-c}z" fill="var(--t)"/>`
    if (D[i]) t += `<text x="${x + c / 2}" y="${y + c / 2}" dominant-baseline="central" text-anchor="middle" font-size="${(c * .66).toFixed(1)}" font-weight="${G[i] ? 700 : 300}" style="fill:${same[i] ? 'var(--p)' : 'var(--i)'}">${D[i].toString(16).toUpperCase()}</text>`
    else if (n === 9 && (hash(i) < .55 || i === at)) for (let d = 1; d <= 9; d++) if (d === sol[i] || hash(i * 10 + d) < .2) notes += `<text x="${x + c * (.2 + .3 * ((d - 1) % 3))}" y="${y + c * (.2 + .3 * Math.floor((d - 1) / 3))}" dominant-baseline="central" text-anchor="middle" font-size="11">${d}</text>`
  }
  for (let i = 1; i < n; i++) { const wx = i % k ? ['var(--w)', 1] : ['var(--i)', 2], wy = i % r ? ['var(--w)', 1] : ['var(--i)', 2]
    lines += `<path d="M${X + i * c} ${Y}v${W}" stroke="${wx[0]}" stroke-width="${wx[1]}"/>`; if (true) lines += `<path d="M${X} ${Y + i * c}h${W}" stroke="${wy[0]}" stroke-width="${wy[1]}"/>` }
  lines = lines.replace(/(.*)/s, m => m) + `<path d="M${X} ${Y}h${W}v${W}h${-W}z" fill="none" stroke="var(--i)" stroke-width="2"/>`
  // edge gauges: how full each row and column is
  let edge = ''
  for (let i = 0; i < n; i++) {
    const fr = D.slice(i * n, i * n + n).filter(Boolean).length / n, fc = D.filter((d, j) => d && j % n === i).length / n
    edge += `<path d="M${X - 5} ${Y + i * c + 3}h0v${(c - 6) * fr}M${X + W + 5} ${Y + i * c + 3}v${(c - 6) * fr}M${X + i * c + 3} ${Y - 6}h${(c - 6) * fc}M${X + i * c + 3} ${Y + W + 6}h${(c - 6) * fc}" stroke="${fr === 1 || fc === 1 ? 'var(--i)' : 'var(--i)'}" stroke-width="2"/>`
  }
  const cx = X + col * c, cy = Y + row * c
  const sel = `<path d="M${cx} ${cy}h${c}v${c}h${-c}z" fill="none" stroke="var(--z)" stroke-width="4"/>`
  // tools
  const ty = Y + W + 14, tools = [['M-6 -8L-10 -4L-6 0M-10 -4H3L9 2V4L4 8H-3', 'Undo'], ['M-3 -7H9V7H-3L-10 0ZM0 -3L5 3M5 -3L0 3', 'Erase'], ['notes', 'Notes'], ['M-6 -3A6 6 0 1 1 6 -3C6 0 3 1 3 5H-3C-3 1 -6 0 -6 -3ZM-3 9H3', 'Hint']]
  let tool = ''
  tools.forEach(([d, w], i) => { const x = 8 + 374 / 8 * (2 * i + 1), on = i === 2
    if (on) tool += `<path d="M${x - 46.75} ${ty}h93.5v52h-93.5z" fill="var(--i)"/>`
    const ink = on ? 'var(--p)' : 'var(--i)'
    tool += d === 'notes' ? `<path d="${[0,1,2].flatMap(a => [0,1,2].map(e => `M${x - 8 + e * 7} ${ty + 9 + a * 7}h2v2h-2z`)).join('')}" fill="${ink}"/>` : `<path d="${d}" transform="translate(${x} ${ty + 18})" fill="none" stroke="${ink}" stroke-width="1.5"/>`
    tool += `<text x="${x}" y="${ty + 44}" text-anchor="middle" font-size="11" style="fill:${ink}">${w}</text>` })
  // keys
  const ky = ty + 60, kh = Math.min(76, (844 - 30 - ky) / (n === 15 ? 3 : 3)), kw = 374 / k
  let keys = ''
  for (let d = 1; d <= n; d++) {
    const x = 8 + ((d - 1) % k) * kw, y = ky + Math.floor((d - 1) / k) * kh, have = D.filter(v => v === d).length, full = have >= n, on = d === lit
    if (on) keys += `<path d="M${x} ${y}h${kw}v${kh}h${-kw}z" fill="var(--i)"/>`
    const ink = on ? 'var(--p)' : full ? 'var(--w)' : 'var(--i)', gw = Math.min(54, kw - 20), s = gw / n
    keys += `<text x="${x + kw / 2}" y="${y + kh * .43}" dominant-baseline="central" text-anchor="middle" font-size="${n === 15 ? 28 : 36}" font-weight="600" style="fill:${ink}">${d.toString(16).toUpperCase()}</text>`
    for (let j = 0; j < n; j++) keys += `<path d="M${x + kw / 2 - gw / 2 + (j + .5) * s} ${y + kh - 14}v${j < have ? 7 : 3}" stroke="${ink}" stroke-width="${j < have ? 2 : 1}"/>`
  }
  for (let i = 1; i < k; i++) keys += `<path d="M${8 + i * kw} ${ky + 10}v${kh * (n / k) - 20}" stroke="var(--w)"/>`
  S.innerHTML = svg(`<path d="M24 60l-9 9l9 9" fill="none" stroke="var(--i)" stroke-width="1.5"/><text x="36" y="73" font-size="12"><tspan font-weight="600">${b.id}</tspan><tspan class="soft">  ${NAMES[b.level - 1]}</tspan></text>
    <text x="195" y="77" text-anchor="middle" font-size="20" font-weight="600">12:41</text>
    <text x="350" y="73" text-anchor="end" font-size="12"><tspan font-weight="600">${D.filter(v => !v).length}</tspan><tspan class="soft"> left</tspan></text><path d="M362 62v14M368 62v14" stroke="var(--i)" stroke-width="2.5"/>`
    + bg + lines + t + notes + edge + sel + tool + keys)
}

function done(turn) {
  const b = all.find(s => s.id === '3-6'), sol = solve(b), c = 390 / 9; document.documentElement.style.setProperty('--z', ZONE[0])
  let g = `<path d="M0 0h390v437h-390z" fill="var(--i)"/>`
  for (let i = 0; i < 81; i++) g += `<text x="${(i % 9 + .5) * c}" y="${47 + (Math.floor(i / 9) + .5) * c}" dominant-baseline="central" text-anchor="middle" font-size="28" font-weight="${b.givens[i] !== '.' ? 700 : 300}" style="fill:var(--p);opacity:${b.givens[i] !== '.' ? 1 : .8}">${sol[i]}</text>`
  const next = all[30]
  S.innerHTML = svg(g + `<text x="${CX}" y="532" text-anchor="middle" font-size="92" font-weight="600" letter-spacing="-5">14:02</text>`
    + `<text x="16" y="462" font-size="12"><tspan font-weight="600">3-6</tspan><tspan class="soft"> done</tspan></text><text x="374" y="462" text-anchor="end" font-size="12"><tspan font-weight="600">Clean</tspan></text><path d="M322 454h8v8h-8z" fill="var(--i)"/>`
    + ring(turn, next) + needle() + hub('Next 3-7', '4 to go'))
}
/* a small solver for the pictures */
function solve(b) {
  const n = b.n, [r, k] = box[n], g = Array.from(b.givens, s => s === '.' ? 0 : parseInt(s, 16)), full = (1 << n) - 1
  const row = Array(n).fill(0), col = Array(n).fill(0), bx = {}, B = i => Math.floor(Math.floor(i / n) / r) * 100 + Math.floor(i % n / k)
  g.forEach((d, i) => { if (d) { const m = 1 << (d - 1); row[Math.floor(i / n)] |= m; col[i % n] |= m; bx[B(i)] = (bx[B(i)] ?? 0) | m } })
  const go = () => { let best = -1, bm = 0, bc = 99
    for (let i = 0; i < n * n; i++) if (!g[i]) { const m = full & ~(row[Math.floor(i / n)] | col[i % n] | (bx[B(i)] ?? 0)); let q = m, ct = 0; while (q) { q &= q - 1; ct++ } if (ct < bc) { bc = ct; best = i; bm = m; if (ct < 2) break } }
    if (best < 0) return true
    for (let m = bm; m; m &= m - 1) { const v = m & -m; g[best] = Math.log2(v) + 1; row[Math.floor(best / n)] |= v; col[best % n] |= v; bx[B(best)] = (bx[B(best)] ?? 0) | v; if (go()) return true; row[Math.floor(best / n)] &= ~v; col[best % n] &= ~v; bx[B(best)] &= ~v }
    g[best] = 0; return false }
  go(); return g
}

if (screen === 'home') {
  let turn = (Number(q.get('at') ?? 30) - 1) * STEP, held = null
  home(turn)
  S.onpointerdown = e => { held = { x: e.clientX, turn }; S.setPointerCapture(e.pointerId) }
  S.onpointermove = e => { if (held) home(turn = held.turn - (e.clientX - held.x) * .2) }
  S.onpointerup = () => { held = null; const to = Math.round(turn / STEP) * STEP, from = turn, t0 = performance.now(); const f = t => { const k = Math.min(1, (t - t0) / 150); home(turn = from + (to - from) * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(f) }; requestAnimationFrame(f) }
}
if (screen === 'level') level(Number(q.get('l') ?? 3))
if (screen === 'play') play('3-6')
if (screen === 'play15') play('12-1')
if (screen === 'done') done(30 * STEP)
