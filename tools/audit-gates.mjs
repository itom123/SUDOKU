// What the gates of docs/AUDIT.md measure on one page as it stands: for tools/audit.mjs, and for e2e/audit.spec.ts, which shows each measure
// the fault that it is there for. `written`, `measure`, `read`, `centred` and `ink` run in the browser and are sent there as text. So they
// know nothing of this file but what they are given.

export const GATES = ['centre', 'twins', 'space', 'edges', 'type', 'target', 'line', 'cover']
export const RULES = {
  large: 48, near: 40, // a number of this size whose middle lies so close to the axis is meant to stand on it
  scale: [0, 1, 2, 4, 8, 12, 16, 24, 32, 40, 48, 64, 80, 96, 160], // tokens.css, and 1 px for a printed line
  sideways: 0.75, height: 1, digits: 1.25, tail: 1.5, target: 44, styles: 6, weights: ['400', '600'], small: 11, lines: width => (width < 768 ? 4 : 6),
  same: 0.6, // what is equal differs by less
  off: [0.3, 2.5], strip: 96, // words that miss one line by so much were meant to stand on it, when they share a part of the page that is no higher
  field: 4, stranger: 8, // so much lies between a word and the edge of its own field, and between the words of a drawing and a field that is not theirs
}
const POINTS = 4 // pictures are taken at four pixels per point

/**
 * Every line of words that can be seen, in HTML and in drawings, with the box of its ink. `base` is the line on which its letters stand, `head` how high its
 * capitals reach, `from` and `to` where its type begins and ends, with the room that a full stop leaves at its side. What a list has rolled out of sight is not
 * there. `cut`: its own room, or the window, cuts it off. `turned`: it does not lie level, as the names round a ring.
 */
function written(scope) {
  const pen = document.createElement('canvas').getContext('2d'), range = document.createRange(), nodes = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT), all = []
  const long = document.documentElement.scrollHeight > innerHeight + 1
  /** What cuts a word off, from its own box to the window. Null: a list has rolled it away. */
  function roomOf(e, ink) {
    const room = { left: 0, right: innerWidth, top: long ? -Infinity : 0, bottom: long ? Infinity : innerHeight, points: false }
    for (let p = e; p && p !== document.body; p = p.parentElement) {
      const { overflowX, overflowY, textOverflow } = getComputedStyle(p)
      if (overflowX === 'visible' && overflowY === 'visible') continue
      const b = p.getBoundingClientRect()
      if (/auto|scroll/.test(overflowY) && p.scrollHeight > p.clientHeight + 1 && (ink.top < b.top || ink.bottom > b.bottom)) return null
      if (textOverflow === 'ellipsis') room.points = true
      if (overflowX !== 'visible') { room.left = Math.max(room.left, b.left); room.right = Math.min(room.right, b.right) }
      if (overflowY !== 'visible') { room.top = Math.max(room.top, b.top); room.bottom = Math.min(room.bottom, b.bottom) }
    }
    return room
  }
  for (let node; (node = nodes.nextNode());) {
    const e = node.parentElement, first = node.data.search(/\S/)
    if (first < 0 || e.closest('script, style, title, noscript, .sr-only') || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
    // From its first letter to its last: a space at an end is seen between two parts of a sentence, and nowhere else.
    range.setStart(node, first)
    range.setEnd(node, node.data.trimEnd().length)
    const boxes = [...range.getClientRects()].filter(b => b.width > 0.5 && b.height > 0.5)
    if (!boxes.length) continue
    const style = getComputedStyle(e), at = e instanceof SVGElement ? e.getScreenCTM() : null, larger = at ? Math.hypot(at.a, at.b) : 1, size = parseFloat(style.fontSize) * larger
    const text = /^preserve$|^break/.test(style.whiteSpaceCollapse) ? String(range) : String(range).replace(/\s+/g, ' ')
    pen.font = `${style.fontWeight} ${size}px ${style.fontFamily}`
    for (const gap of ['letterSpacing', 'wordSpacing']) pen[gap] = `${(parseFloat(style[gap]) || 0) * larger}px`
    const ink = pen.measureText(text), tall = Math.round(ink.fontBoundingBoxAscent), word = { e, text, size, weight: style.fontWeight, drawn: Boolean(at), copy: Boolean(e.closest('[data-copy]')), turned: Boolean(at) && Math.abs(at.b) > 0.01 }
    if (word.turned) { const { left, right, top, bottom } = range.getBoundingClientRect(); all.push({ ...word, left, right, top, bottom }); continue }
    // Words of one node on one line are one piece. In HTML the box of a line begins at the height of the font over its letters, in whole pixels. `by`: the page itself
    // shows it smaller, as the sheet of the certificate.
    const lines = []
    for (const b of boxes) { const line = lines.find(l => Math.abs(l.top - b.top) < 1); if (line) { line.left = Math.min(line.left, b.left); line.right = Math.max(line.right, b.right) } else lines.push({ left: b.left, right: b.right, top: b.top, by: at ? 1 : b.height / (tall + Math.round(ink.fontBoundingBoxDescent)) }) }
    for (const line of lines) {
      const by = Math.abs(line.by - 1) < 0.02 ? 1 : line.by, base = at ? at.d * e.getStartPositionOfChar(0).y + at.f : line.top + tall * by, one = lines.length === 1
      const whole = { left: one ? line.left - ink.actualBoundingBoxLeft * by : line.left, right: one ? line.left + ink.actualBoundingBoxRight * by : line.right, top: base - ink.actualBoundingBoxAscent * by, bottom: base + ink.actualBoundingBoxDescent * by }, room = roomOf(e, whole)
      if (!room) continue
      const left = Math.max(whole.left, room.left), right = Math.min(whole.right, room.right), top = Math.max(whole.top, room.top), bottom = Math.min(whole.bottom, room.bottom)
      if (right - left < 0.5 || bottom - top < 0.5) continue
      const sides = !room.points && (left - whole.left > 1 || whole.right - right > 1), ends = top - whole.top > 1 || whole.bottom - bottom > 1
      all.push({ ...word, size: size * by, left, right, top, bottom, base, head: base - 0.73 * size * by, from: Math.max(line.left, room.left), to: Math.min(line.right - (parseFloat(style.letterSpacing) || 0) * larger * by, room.right), ...((sides || ends) && { cut: sides ? 'at the side' : 'above or below' }) })
    }
  }
  return all
}

/** Everything that can be read from boxes and styles. */
function measure({ rules, lines, except, gates }, written) {
  const on = new Set(gates), faults = [], round = v => Math.round(v * 10) / 10
  const free = (e, gate) => except.some(x => x.gate === gate && e.closest(x.selector))
  const seen = e => { const s = getComputedStyle(e), b = e.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0 && b.width > 1 && b.height > 1 && !e.closest('.sr-only, [aria-hidden=true] [hidden]') }
  const name = e => e.tagName.toLowerCase() + (e.id ? `#${e.id}` : '') + [...e.classList].slice(0, 2).map(c => `.${c}`).join('')
  const say = e => (e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28)
  const add = (gate, where, what) => faults.push({ gate, where, what })
  const CONTROL = 'button, a[href], input, select, textarea, [role=radio], [role=switch], [role=slider], [role=tab]'
  // With a sheet open, only the sheet is looked at: the page behind it has had its turn.
  const sheet = document.querySelector('dialog[open]'), scope = sheet ?? document
  const all = [...document.querySelectorAll(sheet ? 'dialog[open] *' : 'main *, .top-marks *')].filter(e => !e.closest('svg, canvas') && seen(e))
  const outside = all.filter(e => !e.closest('[role=grid]'))

  if (on.has('twins')) {
    const same = (list, what, sides) => { for (const side of sides) { const v = list.map(e => round(e.getBoundingClientRect()[side])); if (Math.max(...v) - Math.min(...v) > rules.same) add('twins', what, `${side} ${[...new Set(v)].join(' / ')}`) } }
    for (const g of scope.querySelectorAll('[role=radiogroup]')) { const r = [...g.querySelectorAll('[role=radio], label')].filter(e => seen(e) && !free(e, 'twins')); if (r.length > 1) same(r, `${name(g)} "${say(g)}"`, ['width', 'height']) }
    const switches = [...scope.querySelectorAll('[role=switch]')].filter(e => seen(e) && !free(e, 'twins')); if (switches.length > 1) same(switches.map(e => e.querySelector('[data-track]') ?? e), 'switches', ['width', 'height'])
    const rows = new Map()
    for (const e of outside) if (e.matches('button, a.btn') && !free(e, 'twins')) { const b = e.getBoundingClientRect(), key = [...e.parentElement.classList].join('.') + '|' + Math.round((b.top + b.bottom) / 4) + '|' + (e.classList[0] ?? ''); rows.set(key, [...(rows.get(key) ?? []), e]) }
    for (const list of rows.values()) if (list.length > 1) same(list, `row of ${name(list[0])} in ${name(list[0].parentElement)}`, ['height'])
  }

  if (on.has('space')) {
    const off = v => !rules.scale.some(s => Math.abs(s - v) < rules.same)
    for (const e of outside) {
      if (free(e, 'space')) continue
      const s = getComputedStyle(e)
      for (const side of ['Top', 'Right', 'Bottom', 'Left']) { const v = parseFloat(s[`padding${side}`]); if (off(v)) add('space', name(e), `padding-${side.toLowerCase()} ${round(v)}`) }
      for (const v of new Set([parseFloat(s.rowGap), parseFloat(s.columnGap)])) if (v && off(v)) add('space', name(e), `gap ${round(v)}`)
      // Children that stand one after the other. Space that is left over by centring or by an edge is nobody's measure.
      if (/space-|center|end/.test(s.justifyContent + s.alignContent) || s.position === 'absolute') continue
      const kids = [...e.children].filter(k => seen(k) && !free(k, 'space') && !/absolute|fixed/.test(getComputedStyle(k).position)).map(k => ({ k, b: k.getBoundingClientRect(), m: getComputedStyle(k) }))
      for (let i = 1; i < kids.length; i++) {
        const a = kids[i - 1], b = kids[i], down = b.b.top - a.b.bottom, across = b.b.left - a.b.right, v = down >= 0 ? down : across
        if (/auto/.test(b.k.style.margin) || v > 160 || (s.display.includes('grid') && across >= 0)) continue
        if (v > rules.same && off(v)) add('space', `${name(a.k)} to ${name(b.k)}`, `${round(v)}`)
      }
    }
  }

  const words = outside.filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()))
  if (on.has('type')) {
    const styles = {}, list = written(sheet ?? document.body).filter(w => !w.e.closest('.board'))
    // A <b> or a heading that nobody has given a weight has that of the browser, which is heavier than ours.
    for (const e of words) if (!free(e, 'type')) { const s = getComputedStyle(e); (styles[`${s.fontSize}/${s.fontWeight}`] ??= new Set()).add(name(e)); if (!rules.weights.includes(s.fontWeight)) add('type', `${name(e)} "${say(e)}"`, `its weight is ${s.fontWeight}, and ours are ${rules.weights.join(' and ')}`) }
    // The words of a drawing are words of the page.
    for (const { e, drawn, size, weight } of list) if (drawn && !free(e, 'type')) (styles[`${round(size)}px/${weight}`] ??= new Set()).add(name(e))
    for (const { e, size, text } of list) if (size < rules.small - 0.05 && !free(e, 'small')) add('type', `${name(e)} "${text}"`, `${round(size)}px is too small`)
    if (Object.keys(styles).length > rules.styles) add('type', 'page', Object.entries(styles).map(([k, v]) => `${k} (${[...v].slice(0, 2).join(', ')})`).join('; '))
  }

  if (on.has('edges')) {
    const axis = innerWidth / 2, found = []
    const put = (x, e) => { const near = found.find(f => Math.abs(f.x - x) < 2); if (near) near.who.push(name(e)); else found.push({ x, who: [name(e)] }) }
    for (const e of words) {
      if (free(e, 'edges') || e.closest('.top-marks, [role=radiogroup], [role=grid], table, .btn, button, kbd')) continue
      const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(), s = getComputedStyle(e)
      if (Math.abs((b.left + b.right) / 2 - axis) < 2) continue
      put(/right|end/.test(s.textAlign) ? b.right : b.left, e)
    }
    if (found.length > lines) add('edges', 'page', `${found.length} lines: ` + found.sort((a, b) => a.x - b.x).map(f => `${Math.round(f.x)} ${f.who[0]}${f.who.length > 1 ? ` +${f.who.length - 1}` : ''}`).join(', '))
  }

  if (on.has('target')) for (const e of outside) {
    if (!e.matches(CONTROL) || free(e, 'target') || e.disabled || e.tabIndex < 0 && !e.matches('[role=radio]')) continue
    if (getComputedStyle(e).display === 'inline' && e.closest('p, li')) continue // a link in running text
    const own = n => n && (e === n || e.contains(n) || n.closest('label')?.contains(e) || n.contains(e) && n.matches('label'))
    e.scrollIntoView({ block: 'center' })
    const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, reach = (dx, dy) => { let n = 0; while (n < 24 && own(document.elementFromPoint(x + dx * (n + 1), y + dy * (n + 1)))) n++; return n }
    if (!own(document.elementFromPoint(x, y))) continue
    const w = Math.max(b.width, reach(1, 0) + reach(-1, 0) + 1), h = Math.max(b.height, reach(0, 1) + reach(0, -1) + 1)
    if (Math.min(w, h) < rules.target - 0.6) add('target', `${name(e)} "${say(e)}"`, `${round(w)} x ${round(h)}`)
  }
  // What was scrolled to be measured goes back, or the next gate would look at another picture.
  scrollTo(0, 0)
  for (const e of document.querySelectorAll('*')) if (e.scrollTop || e.scrollLeft) e.scrollTo(0, 0)
  return faults
}

/** What can be read from the words: whether what is centred stands in the middle, the twins of a reading, words that share a line, and what lies over what. */
function read({ rules, except, gates }, written) {
  const on = new Set(gates), faults = [], round = v => Math.round(v * 10) / 10, sheet = document.querySelector('dialog[open]'), room = sheet ?? document.body
  const free = (e, gate) => except.some(x => x.gate === gate && e.closest(x.selector)), add = (gate, where, what) => faults.push({ gate, where, what })
  const name = e => e.localName + [...e.classList].slice(0, 2).map(c => `.${c}`).join(''), nameOf = e => { const at = e.closest('[class]'); return !at || at === e ? name(e) : `${name(at)} ${e.localName}` }
  const say = ({ e, text }) => `${nameOf(e)} "${text.slice(0, 28)}"`

  /* ----- what lies where. Whatever lies on a point is found there, also what lets a finger through, and what sleeps. The words are read before: some that sleep are
     out of sight only as long as they do. */
  const said = written(room).filter(w => !w.e.closest('.board')), all = new CSSStyleSheet(), asleep = [...document.querySelectorAll('[inert]')].filter(e => !sheet || sheet.contains(e))
  all.replaceSync('*, *::before, *::after { pointer-events: auto !important }')
  document.adoptedStyleSheets.push(all)
  asleep.forEach(e => { e.inert = false })
  const dot = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), colours = new Map(), known = new Map()
  const rgba = colour => { let c = colours.get(colour); if (!c) { dot.clearRect(0, 0, 1, 1); dot.fillStyle = colour; dot.fillRect(0, 0, 1, 1); colours.set(colour, c = [...dot.getImageData(0, 0, 1, 1).data]) } return c }
  const light = ([r, g, b]) => { const [x, y, z] = [r, g, b].map(v => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }); return 0.2126 * x + 0.7152 * y + 0.0722 * z }
  const paper = light(rgba(getComputedStyle(document.body).backgroundColor))
  /** The ground that a part lays under everything on it: 'ink' or 'paper', or none. */
  const groundOf = e => { if (!known.has(e)) { const { backgroundColor, opacity } = getComputedStyle(e), c = e instanceof SVGElement || opacity < 0.5 ? [0, 0, 0, 0] : rgba(backgroundColor), l = light(c); known.set(e, c[3] < 250 ? '' : (Math.max(l, paper) + 0.05) / (Math.min(l, paper) + 0.05) >= 3 ? 'ink' : 'paper') } return known.get(e) }
  /** A round part has no ground in the corners of its box, although its words may reach there. */
  const reaches = (e, x, y) => {
    const b = e.getBoundingClientRect(), round = getComputedStyle(e).borderTopLeftRadius, r = Math.min(b.width / 2, b.height / 2, parseFloat(round) * (/%/.test(round) ? b.width / 100 : 1) || 0)
    return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom && Math.hypot(Math.max(0, b.left + r - x, x - b.right + r), Math.max(0, b.top + r - y, y - b.bottom + r)) <= Math.max(r, 0.01)
  }
  const stackAt = (x, y) => (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight ? null : document.elementsFromPoint(x, y))
  /** Nine points of a box, none of them on a whole pixel: exactly in the middle of a circle Chrome finds nothing. */
  const spread = (b, by) => [b.left + by, (b.left + b.right) / 2, b.right - by].flatMap(x => [b.top + by, (b.top + b.bottom) / 2, b.bottom - by].map(y => [x + 0.013, y + 0.017]))
  /** What lies over a part at each of these points: null where it is free. */
  const over = (e, b, by) => spread(b, by).flatMap(([x, y]) => { const stack = stackAt(x, y), at = stack?.findIndex(k => k === e || e.contains(k)) ?? -1; return at < 0 ? [] : [stack.slice(0, at).find(k => groundOf(k) && !k.contains(e)) ?? null] })

  const words = said.map(w => ({ ...w, tops: over(w.e, w, 0.5) }))
  // What is covered whole is not there, unless what covers it says the same once more, as the block of a choice does.
  const level = words.filter(w => !w.turned && !w.copy && !(w.tops.length && w.tops.every(top => top && !top.matches('[data-copy], :has([data-copy])'))))
  const meets = (a, b) => a.top < b.bottom && a.bottom > b.top, middle = b => (b.head + b.base) / 2
  const whole = list => ({ left: Math.min(...list.map(w => w.left)), right: Math.max(...list.map(w => w.right)), top: Math.min(...list.map(w => w.top)), bottom: Math.max(...list.map(w => w.bottom)), base: Math.max(...list.map(w => w.base)), head: Math.min(...list.map(w => w.head)) })

  // A line that is centred, of parts side by side or of words, stands in the middle with all that is seen of it, not with the room that a finger needs or that a hidden word
  // leaves. Words count with the box of their type, for a full stop leaves more empty than an M, and signs with their box or with their ink. Parts that fill their room, as
  // words of two lines, and equal columns are no such line. A control and a large number have been measured by their picture.
  if (on.has('centre')) {
    const CONTROL = 'button, a, label, [role=radio], [role=switch]', shows = e => !e.closest('.sr-only') && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    const under = e => { while (e && !groundOf(e)) e = e.parentElement; return e ? groundOf(e) : 'paper' }, drawing = e => /^(svg|canvas|img)$/.test(e.localName)
    /** A field that differs from its ground, or a frame. */
    const isField = (e, ground) => { const s = getComputedStyle(e); return s.backgroundImage !== 'none' || Boolean(groundOf(e)) && groundOf(e) !== ground || ['Left', 'Right'].some(side => parseFloat(s[`border${side}Width`]) && rgba(s[`border${side}Color`])[3] > 20) }
    const boxOf = e => { const { left, right } = e.getBoundingClientRect(); return [left, right] }
    const inkOf = e => { const b = e.localName === 'svg' && e.getBBox(), m = b && b.width && e.getScreenCTM(), x = m && [b.x, b.x + b.width].flatMap(x => [b.y, b.y + b.height].map(y => x * m.a + y * m.c + m.e)); return x ? [Math.min(...x), Math.max(...x)] : boxOf(e) }
    for (const e of room.querySelectorAll('*')) {
      if (e.closest(`svg, canvas, script, style, noscript, .board, [role=grid], [role=slider], ${CONTROL}`)) continue
      const s = getComputedStyle(e), beside = /flex/.test(s.display) && !/column/.test(s.flexDirection) && /center/.test(s.justifyContent), text = /block|list-item|table-cell/.test(s.display) && s.textAlign === 'center'
      if (!beside && !text || !shows(e) || free(e, 'centre')) continue
      const box = e.getBoundingClientRect(), space = box.width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), lines = [] // each: its words, its signs, its fields
      if (beside) {
        const kids = [...e.children].filter(k => shows(k) && !/absolute|fixed/.test(getComputedStyle(k).position)), wide = kids.map(k => k.getBoundingClientRect()), all = kids.flatMap(k => [k, ...k.querySelectorAll('*')]).filter(k => !k.ownerSVGElement && shows(k)), ground = under(e)
        const fills = Math.max(...wide.map(b => b.right)) - Math.min(...wide.map(b => b.left)) > space - 2, columns = kids.length > 1 && Math.max(...wide.map(b => b.width)) - Math.min(...wide.map(b => b.width)) <= 1
        if (kids.length && !fills && !columns && !(kids.length === 1 && kids[0].matches(CONTROL))) lines.push([level.filter(w => w.e === e || kids.some(k => k.contains(w.e))), all.filter(drawing), all.filter(k => !drawing(k) && isField(k, ground))])
      } else if (level.some(w => w.e === e) && !e.querySelector('svg, canvas, img')) {
        const mine = level.filter(w => e.contains(w.e))
        for (const w of mine) { const line = lines.find(([[first]]) => Math.abs(first.base - w.base) < 2); if (line) line[0].push(w); else lines.push([[w], [], []]) }
      }
      for (const [list, signs, fields] of lines) {
        if (list.some(w => w.size >= rules.large) || !list.length && !signs.length && !fields.length) continue
        const offBy = signOf => { const ends = [...list.map(w => [w.from, w.to]), ...signs.map(signOf), ...fields.map(boxOf)]; return (Math.min(...ends.map(([left]) => left)) + Math.max(...ends.map(([, right]) => right)) - box.left - box.right) / 2 }
        const [off] = [offBy(boxOf), offBy(inkOf)].sort((a, b) => Math.abs(a) - Math.abs(b))
        if (Math.abs(off) > rules.sideways) add('centre', `${nameOf(e)} "${list.map(w => w.text).join(' ').slice(0, 28)}"`, `what is seen in it stands ${round(Math.abs(off))} px ${off < 0 ? 'left' : 'right'} of its middle`)
      }
    }
  }

  // Small words that stand as twins at both sides of a reading have one middle, however many lines each of them has, and are equally far from the axis, by their outer
  // or by their inner edges. Their number stands between them on the same middle, or begins or ends on the same line.
  if (on.has('twins')) for (const e of room.querySelectorAll('[data-side=right]')) {
    const mate = [...e.parentElement.children].find(k => k.dataset.side === 'left' && k.localName === e.localName && k.classList[0] === e.classList[0])
    if (!mate || free(e, 'twins')) continue
    const [mine, theirs] = [e, mate].map(k => level.filter(w => k.contains(w.e))).map(list => list.length ? whole(list) : null)
    if (!mine || !theirs || theirs.right > mine.left || !meets(mine, theirs)) continue
    const off = middle(mine) - middle(theirs), [right, left] = [e, mate].map(k => k.getBoundingClientRect())
    const uneven = Math.min(Math.abs(left.left + right.right - innerWidth), Math.abs(left.right + right.left - innerWidth))
    if (Math.abs(off) > rules.same) add('twins', `${nameOf(e)} "${e.textContent.trim().slice(0, 28)}"`, `its middle lies ${round(Math.abs(off))} px ${off > 0 ? 'under' : 'over'} that of its twin "${mate.textContent.trim().slice(0, 28)}"`)
    if (theirs.right < innerWidth / 2 && mine.left > innerWidth / 2 && uneven > rules.same) add('twins', nameOf(e), `${round(uneven)} px nearer to the axis than its twin, or further from it`)
    const between = level.filter(w => w.size >= rules.large && e.parentElement.contains(w.e) && w.left >= theirs.right - 1 && w.right <= mine.left + 1)
    if (!between.length) continue
    const big = whole(between), both = { head: Math.min(mine.head, theirs.head), base: Math.max(mine.base, theirs.base) }, miss = middle(both) - middle(big)
    if (Math.abs(miss) > rules.height && Math.abs(both.head - big.head) > rules.height && Math.abs(both.base - big.base) > rules.height) add('twins', nameOf(e), `the middle of both twins lies ${round(Math.abs(miss))} px ${miss > 0 ? 'under' : 'over'} that of their number`)
  }

  // Words side by side in one strip of the page, no higher than a head or a foot, stand on one line. A large one and a small one, or a large one and a small part of
  // two lines, may have one middle instead. The words of a picture have the places of what they name, and stand on no line with others.
  if (on.has('line')) {
    const list = level.filter(w => !free(w.e, 'line')), pictureOf = e => e.closest('canvas, svg, [data-part=figure]')
    const blockOf = e => { while (e.parentElement && /^inline$|contents/.test(getComputedStyle(e).display)) e = e.parentElement; return e }
    const centred = (a, b) => { for (let e = a.e; !e.contains(b.e); e = e.parentElement) if (Math.abs(middle(whole(level.filter(w => e.contains(w.e)))) - middle(b)) <= rules.same) return true; return false }
    const strip = (a, b) => { let e = a; while (!e.contains(b) || getComputedStyle(e).display === 'contents') e = e.parentElement; return e.getBoundingClientRect().height <= rules.strip }
    for (const a of list) for (const b of list) {
      const off = Math.abs(a.base - b.base), gap = b.left - a.right
      if (a === b || a.e === b.e || off > rules.off[1] || b.left < a.left || gap < -2 || pictureOf(a.e) !== pictureOf(b.e)) continue
      if (list.some(c => c !== a && c !== b && c.left >= a.right - 1 && c.right <= b.left + 1 && meets(c, a))) continue
      if (off > rules.off[0] && strip(a.e, b.e) && (Math.abs(a.size - b.size) < 1 || !centred(a, b) && !centred(b, a))) add('line', `${say(a)} and ${say(b)}`, `${round(off)} px beside one line`)
      // Between two words that are not written in one line there is more than between two signs.
      if (gap < 0.25 * Math.min(a.size, b.size) && blockOf(a.e) !== blockOf(b.e) && Math.min(a.size, b.size) < rules.large) add('line', `${say(a)} and ${say(b)}`, `run into each other, ${round(gap)} px apart`)
    }
  }

  if (on.has('cover')) {
    const cut = (who, tops) => { const top = tops.find(Boolean); if (top && tops.includes(null)) add('cover', who, `the edge of ${nameOf(top)} runs through it`); return Boolean(top) }
    for (const w of words) {
      if (free(w.e, 'cover')) continue
      // The ring is larger than its window on purpose.
      if (w.cut && !w.e.closest('[role=slider]')) add('cover', say(w), `cut off ${w.cut}`)
      if (w.turned || cut(say(w), w.tops)) continue
      const grounds = spread(w, 0.5).flatMap(([x, y]) => { const stack = stackAt(x, y), at = stack?.indexOf(w.e) ?? -1; return at < 0 ? [] : [stack.slice(at).find(k => groundOf(k) && reaches(k, x, y)) ?? document.body] }), field = grounds.find(g => groundOf(g) === 'ink')
      if (!field) continue
      if (grounds.some(g => groundOf(g) !== 'ink')) { add('cover', say(w), `reaches out of its field ${nameOf(field)}`); continue }
      for (const [side, step] of [['left', -1], ['right', 1]]) {
        let n = 0
        for (const y = (w.top + w.bottom) / 2; n < rules.field; n++) { const x = w[side] + step * (n + 0.5), stack = stackAt(x, y); if (stack && !stack.some(k => groundOf(k) === 'ink' && reaches(k, x, y))) break }
        if (n < rules.field) add('cover', say(w), `${n} px from the ${side} edge of its field ${nameOf(field)}`)
      }
    }
    // A board, a picture and a sign are covered whole or not at all as well.
    for (const e of room.querySelectorAll('.board, canvas, svg, img')) {
      if (e.closest('[role=slider]') || e.parentElement.closest('.board, svg') || free(e, 'cover') || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
      const b = e.getBoundingClientRect()
      if (Math.min(b.width, b.height) >= 12) cut(nameOf(e), over(e, b, 2))
    }
    // The words of a drawing stand closer to it than to a field that is not theirs.
    const near = new Map()
    for (const w of level) {
      const drawing = w.drawn && w.e.ownerSVGElement
      if (!drawing || free(w.e, 'cover') || drawing.closest('[role=slider]')) continue
      const found = { own: Infinity, field: Infinity, who: null }
      for (const [x, y, dx, dy] of [[(w.left + w.right) / 2, w.top, 0, -1], [(w.left + w.right) / 2, w.bottom, 0, 1], [w.left, (w.top + w.bottom) / 2, -1, 0], [w.right, (w.top + w.bottom) / 2, 1, 0]])
        for (let n = 0.5; n < 2 * rules.stranger; n++) {
          const stack = stackAt(x + dx * n, y + dy * n)
          if (!stack) break
          if (stack.some(k => k !== drawing && k.ownerSVGElement === drawing && !/^(text|tspan|g)$/.test(k.localName))) { found.own = Math.min(found.own, n); break }
          const top = stack.find(groundOf)
          if (top && groundOf(top) === 'ink' && !top.contains(drawing)) { if (n < found.field) Object.assign(found, { field: n, who: top }); break }
        }
      if (found.field < rules.stranger && found.field < found.own) { const last = near.get(drawing); if (!last || found.field < last.field) near.set(drawing, { ...found, w }) }
    }
    for (const { field, own, who, w } of near.values()) add('cover', say(w), `${round(field)} px from the field ${nameOf(who)}, and ${own === Infinity ? 'far' : `${round(own)} px`} from its own drawing`)
  }
  asleep.forEach(e => { e.inert = true })
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter(one => one !== all)
  return faults
}

/**
 * The controls whose contents are meant to stand in the middle, with the part of them that can be seen; and the large numbers on the axis
 * of the window. The block of a choice carries the words of the chosen field in paper: a copy, and that is what is seen. What the page has
 * out of sight waits for a later `step`, for which the page is scrolled to it; `more` says that something does.
 */
function centred({ except, large, near, step }) {
  const free = e => except.some(x => x.gate === 'centre' && e.closest(x.selector)), out = [], scope = document.querySelector('dialog[open]') ?? document
  if (!step) { window.auditHad = new Map(); window.auditNext = null }
  const had = window.auditHad, all = new CSSStyleSheet()
  window.auditNext?.scrollIntoView({ block: 'start', behavior: 'instant' })
  // Whatever lies on a point is found there, also what lets a finger through, as a notice.
  all.replaceSync('*, *::before, *::after { pointer-events: auto !important }')
  document.adoptedStyleSheets.push(all)
  let i = 0, next = null
  for (const e of scope.querySelectorAll('button:not([role=switch]), a[class], .btn, [role=radio], [data-copy] > *, [data-centre]')) {
    // A button that only lies over words of the page holds nothing. What would be measured in it is whatever stands there. And one whose contents stand on a ground of
    // their own is measured by that ground, as the hub: with the contents of the button its ink would go too, and be taken for a word.
    if ((had.get(e) ?? step) < step || e.querySelector('[data-centre]') || !e.childNodes.length && ['::before', '::after'].every(part => /none|normal/.test(getComputedStyle(e, part).content))) continue
    const s = getComputedStyle(e), b = e.getBoundingClientRect()
    if (s.visibility !== 'visible' || b.width < 9 || b.height < 9 || e.closest('[role=grid], .sr-only') || free(e)) continue
    const middle = s.textAlign === 'center' && !/start|end|between/.test(s.justifyContent) || /center/.test(/flex/.test(s.display) ? (/column/.test(s.flexDirection) ? s.alignItems : s.justifyContent) : /grid/.test(s.display) ? s.justifyContent + s.justifyItems : '')
    if (!middle) continue
    const box = { l: 0, t: 0, r: innerWidth, b: innerHeight }
    let rolls = document.scrollingElement.scrollHeight > innerHeight + 1 && b.height <= innerHeight
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      const { overflow } = getComputedStyle(p)
      if (!/hidden|clip|auto|scroll/.test(overflow)) continue
      const q = p.getBoundingClientRect()
      Object.assign(box, { l: Math.max(box.l, q.left), t: Math.max(box.t, q.top), r: Math.min(box.r, q.right), b: Math.min(box.b, q.bottom) })
      rolls ||= /auto|scroll/.test(overflow) && p.scrollHeight > p.clientHeight + 1 && b.height <= q.height
    }
    const aside = b.left < box.l - 0.5 || b.right > box.r + 0.5, cut = b.top < box.t - 0.5 || b.bottom > box.b + 0.5
    if (cut && rolls && step < 40) { next ??= e; continue }
    // What the window cuts off for good, as the hub of the ring, is measured by the part that is seen, and sideways alone. At one side only it is cut off on purpose.
    const x = Math.max(b.left, box.l), y = Math.max(b.top, box.t), w = Math.min(b.right, box.r) - x, h = Math.min(b.bottom, box.b) - y
    if (w < 9 || h < 9 || aside && Math.abs(x - b.left - (b.width - w) / 2) > 1) continue
    had.set(e, step)
    e.dataset.audit = String(i++)
    out.push({ name: e.tagName.toLowerCase() + [...e.classList].slice(0, 2).map(c => `.${c}`).join(''), text: (e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28), shown: (e.innerText ?? e.textContent ?? '').trim(), x, y, w, h, axis: b.left + b.width / 2, middle: b.top + b.height / 2, round: /^50%/.test(s.borderTopLeftRadius) && b.width / 2 - 1, sideways: cut || aside, open: e.contains(document.elementFromPoint(x + w / 2, y + h / 2)) && Boolean(e.textContent.trim() || e.querySelector('svg, img, canvas')),
      // A line under a word hangs below it like the tail of a g. A column that begins at the top is not in the middle of the height on purpose.
      tail: [e, ...e.querySelectorAll('*')].some(k => /underline/.test(getComputedStyle(k).textDecorationLine)), column: /grid/.test(s.display) && /start/.test(s.alignContent) || /flex/.test(s.display) && /column/.test(s.flexDirection) && /start|end/.test(s.justifyContent) || except.some(x => x.gate === 'height' && e.matches(x.selector)) })
  }
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter(one => one !== all)
  window.auditNext = next
  if (step) return { boxes: out, more: next !== null }
  // Parts of one number stand side by side on one line. Their ink together is what has to stand on the axis.
  const parts = [...scope.querySelectorAll('main *, dialog[open] *')].filter(e => !e.closest('svg, [role=grid], .sr-only') && !free(e) && parseFloat(getComputedStyle(e).fontSize) >= large && [...e.childNodes].some(n => n.nodeType === 3 && /[\d:–-]/.test(n.textContent)))
    .map(e => { const words = document.createRange(); words.selectNodeContents(e); return { e, b: words.getBoundingClientRect() } }).filter(({ b }) => b.width > 1 && b.height > 1).sort((a, b) => a.b.x - b.b.x)
  const lines = []
  for (const { e, b } of parts) {
    const line = lines.find(l => Math.abs((l.top + l.bottom) / 2 - (b.top + b.bottom) / 2) < b.height / 2 && b.left - l.right < b.height / 2)
    if (line) { line.right = Math.max(line.right, b.right); line.text += e.textContent.trim(); line.all.push(e) } else lines.push({ left: b.left, right: b.right, top: b.top, bottom: b.bottom, text: e.textContent.trim(), all: [e] })
  }
  for (const { left, right, top, bottom, text, all } of lines) {
    // The box of the letters reaches far over the digits and under them, where other words stand: digits have three fifths of it.
    const slack = (bottom - top) * 0.15, high = (bottom - top) * 0.6, over = (bottom - top) * 0.2
    if (Math.abs((left + right) / 2 - innerWidth / 2) > near || top + over < 0 || bottom - over > innerHeight) continue
    all.forEach(e => { e.dataset.auditLarge = '' })
    out.push({ name: `large ${all[0].closest('[class]')?.classList[0] ?? ''}`, text, shown: text, large: true, axis: innerWidth / 2, sideways: true, x: Math.max(0, left - slack), y: top + over, w: Math.min(innerWidth, right + slack) - Math.max(0, left - slack), h: high })
  }
  return { boxes: out, more: next !== null }
}

/**
 * In an empty page: compares the pictures with and without the contents and finds the ink of each control. Both begin at `left` and `top`. No browser draws a slanting
 * line twice in quite the same way, so a pixel or two that differ by themselves, away from all ink, are none; and neither is what lies outside a round control.
 */
async function ink([a, b, { left, top }, boxes, s]) {
  const [p, q] = await Promise.all([a, b].map(async text => createImageBitmap(await (await fetch(`data:image/png;base64,${text}`)).blob())))
  return boxes.map(({ x, y, w, h, axis, middle, round, sideways }) => {
    const x0 = Math.ceil(x * s) + 2, y0 = Math.ceil(y * s) + 2, wide = Math.floor((x + w) * s) - 2 - x0, high = Math.floor((y + h) * s) - 2 - y0, g = new OffscreenCanvas(wide, high).getContext('2d', { willReadFrequently: true })
    const [full, bare] = [p, q].map(picture => { g.drawImage(picture, left * s - x0, top * s - y0); return g.getImageData(0, 0, wide, high).data }), columns = new Uint16Array(wide), rows = new Uint16Array(high)
    for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) {
      const k = (j * wide + i) * 4
      if (Math.abs(full[k] - bare[k]) + Math.abs(full[k + 1] - bare[k + 1]) + Math.abs(full[k + 2] - bare[k + 2]) > 120 && !(round && Math.hypot((x0 + i) / s - axis, (y0 + j) / s - middle) > round)) { columns[i]++; rows[j]++ }
    }
    const [[l, r], [t, u]] = [columns, rows].map(counts => { let a = counts.findIndex(n => n > 2), b = counts.findLastIndex(n => n > 2); while (counts[a - 1]) a--; while (counts[b + 1]) b++; return [a, b] })
    return r < 0 || u < 0 ? null : { dx: (x0 + (l + r + 1) / 2) / s - axis, dy: sideways ? 0 : (y0 + (t + u + 1) / 2) / s - middle }
  })
}
const HIDE = '[data-audit] > *, [data-audit]::before, [data-audit]::after, [data-audit-large] { visibility: hidden !important } [data-audit] { color: transparent !important; -webkit-text-stroke-color: transparent !important }'

/* ----- here, in Node */

/** The controls whose contents do not stand in the middle. */
async function offCentre(page, lab, except, step) {
  const { boxes, more } = await page.evaluate(centred, { except, large: RULES.large, near: RULES.near, step }), off = []
  if (!boxes.length) return { looked: 0, off, more }
  // Only the part of the window in which they stand: a picture of a large window takes long.
  const left = Math.floor(Math.min(...boxes.map(b => b.x))), top = Math.floor(Math.min(...boxes.map(b => b.y))), clip = { x: left, y: top, width: Math.ceil(Math.max(...boxes.map(b => b.x + b.w))) - left, height: Math.ceil(Math.max(...boxes.map(b => b.y + b.h))) - top }
  const picture = async () => (await page.screenshot({ type: 'png', clip })).toString('base64')
  const full = await picture(), hide = await page.addStyleTag({ content: HIDE })
  await page.waitForTimeout(60)
  const found = await lab.evaluate(ink, [full, await picture(), { left, top }, boxes, POINTS])
  await hide.evaluate(style => { style.remove(); document.querySelectorAll('[data-audit], [data-audit-large]').forEach(e => { delete e.dataset.audit; delete e.dataset.auditLarge }) })
  boxes.forEach((b, i) => {
    const f = found[i]
    const say = what => off.push({ at: `${b.name} ${Math.round(b.x)} ${Math.round(b.y)}`, where: `${b.name} "${b.text}"`, what })
    if (!f) { if (b.open) say('nothing is seen in it'); return }
    const tail = b.tail || /[gjpqy,;()]/.test(b.shown), digits = !b.large && /^[\d.:]+$/.test(b.shown) && b.shown.length < 3
    if (Math.abs(f.dx) > (digits ? RULES.digits : RULES.sideways) || !b.column && Math.abs(f.dy) > RULES.height + (tail ? RULES.tail : 0)) say(`x ${f.dx.toFixed(1)}  y ${f.dy.toFixed(1)}`)
  })
  return { looked: boxes.length, off, more }
}
/**
 * All faults of a page as it stands, each with its gate, its place and what is wrong, and how many controls were looked at. `lab` is an empty page of the
 * same browser, in which the pictures are compared. `further`: a page that can be scrolled is looked at to its end.
 */
export async function faultsIn(page, lab, { width, except = [], gates = GATES, further = false }) {
  const given = { rules: { ...RULES, lines: 0 }, lines: RULES.lines(width), except, gates }, faults = []
  for (const act of [measure, read]) faults.push(...await page.evaluate(`(${act})(${JSON.stringify(given)}, ${written})`))
  let looked = 0
  if (gates.includes('centre')) for (let step = 0, more = true; more && (further || !step); step++) {
    const first = await offCentre(page, lab, except, step)
    looked += first.looked
    more = first.more
    if (!first.off.length) continue
    // A sign that a busy computer has not drawn yet makes a word look crooked. What is really off is off a second time as well, in the same place: its words may be another
    // second of a clock by then.
    await page.waitForTimeout(500)
    const { off } = await offCentre(page, lab, except, step)
    for (const { at, where, what } of off) if (first.off.some(before => before.at === at)) faults.push({ gate: 'centre', where, what })
  }
  if (further) await page.evaluate(() => scrollTo(0, 0))
  return { faults, looked }
}
