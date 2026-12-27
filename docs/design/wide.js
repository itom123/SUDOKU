const q = new URLSearchParams(location.search), screen = q.get('screen') ?? 'home'
if (q.get('dark')) document.documentElement.classList.add('dark')
const S = document.getElementById('s'); S.style.width='1440px'; S.style.height='900px'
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


function wideHome(turn) {
  const i = ((Math.round(turn / STEP) % 144) + 144) % 144, b = all[i], st = state(b), cx = 720, cy = 486, R = 252, H = 214
  document.documentElement.style.setProperty('--z', ZONE[Math.floor((b.level - 1) / 3)])
  let shut = '', open = '', full = '', half = '', cap = '', fine = '', words = '', long = ''
  all.forEach((s, j) => {
    const a = j * STEP - turn, h = .8, r2 = R + 14 + 104 * (Math.log(s.effort) - min) / (max - min), t = state(s)
    const body = `M${polar(cx, cy, R, a - h)}L${polar(cx, cy, r2, a - h)}L${polar(cx, cy, r2, a + h)}L${polar(cx, cy, R, a + h)}Z`
    if (t === 'done' || t === 'clean') full += body; else if (t === 'started') half += body; else if (t === 'open') open += body; else shut += body
    if (t === 'clean') cap += `M${polar(cx, cy, r2 + 5, a - h)}L${polar(cx, cy, r2 + 5, a + h)}`
    fine += ray(cx, cy, R - 9, R - 5, a)
    if (s.stage === 1) long += ray(cx, cy, R - 9, R + 122, a - STEP / 2)
    if (s.stage === 6) { const m = a + STEP / 2, low = ((m % 360) + 360) % 360 > 95 && ((m % 360) + 360) % 360 < 265, on = s.level === b.level
      words += `<text transform="translate(${polar(cx, cy, R + 142 + (low ? 8 : 0), m)}) rotate(${low ? m + 180 : m})" text-anchor="middle" font-size="14" font-weight="600" ${on ? '' : 'class="soft"'}>${s.level} ${NAMES[s.level - 1]}</text>` }
  })
  const f = 236, fig = figure(b, cx - f / 2, cy - f / 2 - 14, f, { filled: st === 'started' ? .4 : st === 'done' || st === 'clean' ? 1 : 0 }).replaceAll('var(--i)', 'var(--p)')
  S.innerHTML = svg(marks().replace('<g transform', '<g data-x transform') ? `<g transform="translate(525 -28)">${marks()}</g>` : '', 1440, 900) + svg(
    `<circle cx="${cx}" cy="${cy}" r="${H}" fill="var(--i)"/>${fig}<text x="${cx}" y="${cy + 142}" text-anchor="middle" font-size="20" font-weight="600" style="fill:var(--p)">Continue</text><text x="${cx}" y="${cy + 164}" text-anchor="middle" font-size="12" style="fill:var(--p)">12:41</text>`
    + `<path d="${long}" stroke="var(--w)" fill="none"/><path d="${shut}" fill="var(--p)" stroke="var(--w)"/><path d="${open}" fill="var(--p)" stroke="var(--i)"/><path d="${half}" fill="var(--z)"/><path d="${full}" fill="var(--i)"/><path d="${cap}" stroke="var(--i)" stroke-width="2"/><path d="${fine}" stroke="var(--i)"/>`
    + words + `<path d="M${cx} ${cy - R - 122}l-6 -9h12z" fill="var(--i)"/>`
    + `<text x="56" y="420" font-size="176" font-weight="600" letter-spacing="-11">${b.level}-${b.stage}</text><text x="64" y="470" font-size="28" font-weight="600">${NAMES[b.level - 1]}</text><text x="64" y="496" font-size="14" class="soft">${RANK[b.level - 1]} · ${b.n} × ${b.n}</text>`
    + `<text x="1376" y="470" font-size="28" font-weight="600" text-anchor="end">${YEAR[b.level - 1]}</text><text x="1376" y="496" font-size="14" class="soft" text-anchor="end">${PLACE[b.level - 1]}</text>`
    + `<text x="1376" y="420" font-size="176" font-weight="600" letter-spacing="-11" text-anchor="end">29</text><text x="1376" y="280" font-size="14" class="soft" text-anchor="end">of 144</text>`, 1440, 900)
}
wideHome(29 * STEP)
