<template>
  <svg ref="drawing" class="board-picture" :width="plan.width" :height="plan.height" :data-large="large || undefined" :style="{ '--by': sway }" aria-hidden="true" focusable="false">
    <!-- Everything one sees of a board, in one drawing. The cells that are spoken, focused and pressed lie over it in Board.vue. -->
    <path class="board-seen" :d="ground(seen)" />
    <path class="board-group" :d="picked.length > 1 ? ground(picked) : ''" />
    <path v-for="colour in 4" :key="colour" class="board-tint" :data-colour="colour" :d="colours[colour - 1]!.tint" />
    <path class="board-pattern" :d="ground(pattern)" />
    <path class="board-halftone" v-bind="dashes(false)" :d="veil" />
    <path v-if="aimed >= 0" class="board-halftone" v-bind="dashes(true)" :d="halftoned(cross, true)" />
    <path class="board-same" :d="ground(same.good)" />
    <path class="board-same" data-bad :d="ground(same.bad)" />
    <path class="board-thin" :d="lines.thin" />
    <path class="board-thick" :d="lines.thick + (plan.sight === 'whole' ? frameOf(plan) : '')" />
    <path class="board-thick" :d="bars" />
    <path class="board-unit" :d="units" />
    <path class="board-chosen" :d="frame" />
    <path v-for="colour in 4" :key="colour" class="board-bar" :data-colour="colour" :d="colours[colour - 1]!.bar" />
    <path class="board-corner" :d="corners" />
    <path class="board-figure-cells" :d="figure" />
    <path class="board-keep" :d="squares" />
    <path class="board-dots" :d="dots" />
    <text v-for="note in notes" :key="note.key" class="board-note" :data-tone="note.tone" :font-size="note.size" :x="note.x" :y="note.y">{{ note.text }}</text>
    <path class="board-dots" :d="wanted.dots" />
    <text v-for="note in wanted.notes" :key="note.key" class="board-note" data-tone="keep" :font-size="note.size" :x="note.x" :y="note.y">{{ note.text }}</text>
    <!-- A note that a digit rules out. It shakes its head while it is struck -->
    <g v-for="strike in strikes" :key="strike.key" class="board-barred ink-shake" data-arrive>
      <text v-if="strike.note" class="board-note" data-tone="fall" :font-size="strike.note.size" :x="strike.note.x" :y="strike.note.y">{{ strike.note.text }}</text>
      <path v-else class="board-dots" :d="strike.dot" />
      <path class="board-fall ink-stroke" pathLength="1" :d="strike.line" />
    </g>
    <path class="board-barring" :d="barriers" />
    <text v-for="sign in signs" v-show="!flickers.has(sign.cell) && !shaken.has(sign.cell)" :key="sign.cell" class="board-sign" :data-cell="sign.cell" :data-given="sign.given || undefined" :data-tone="sign.tone" :data-fine="sign.size < 18 || undefined" :font-size="sign.size" :x="sign.x" :y="sign.y">{{ sign.text }}</text>
    <path class="board-clash" :d="strokes(bad.filter(cell => !shaken.has(cell) && !same.bad.includes(cell)))" /><path class="board-clash" data-on :d="strokes(bad.filter(cell => !shaken.has(cell) && same.bad.includes(cell)))" />
    <!-- A digit that was just written and cannot stand there does the same. Afterwards it is one of the signs again, and red -->
    <g v-for="sign in shaken.values()" :key="`${sign.cell} ${sign.text}`" class="board-wrong ink-shake" data-arrive>
      <text class="board-sign" :data-cell="sign.cell" :data-tone="sign.tone" :data-fine="sign.size < 18 || undefined" :font-size="sign.size" :x="sign.x" :y="sign.y">{{ sign.text }}</text>
      <path class="board-clash ink-stroke" pathLength="1" :data-on="sign.tone === 'on' || undefined" :d="strokes([sign.cell])" />
    </g>
    <path class="board-fall" :d="falls" />
    <path class="board-next" :d="rings" />
    <path class="board-link" :d="links.strong" /><path class="board-link" data-weak :d="links.weak" /><path class="board-link" :d="links.groups" />
    <g v-for="[cell, flicker] in flickers" :key="cell" class="board-flicker" :data-tone="flicker.sign.tone" :data-given="flicker.sign.given || undefined" :data-fine="flicker.sign.size < 18 || undefined" :font-size="flicker.sign.size">
      <template v-if="flicker.slip">
        <text data-ghost="a" :x="flicker.sign.x + flicker.slip - slip" :y="flicker.sign.y">{{ flicker.text }}</text>
        <text data-ghost="b" :x="flicker.sign.x + flicker.slip + slip" :y="flicker.sign.y">{{ flicker.text }}</text>
      </template>
      <text :x="flicker.sign.x + flicker.slip" :y="flicker.sign.y">{{ flicker.text }}</text>
    </g>
  </svg>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import { symbol } from '../../engine/codec.ts'
import type { Mark, Node } from '../../engine/logic/types.ts'
import { bit, sees } from '../../engine/shape.ts'
import { glitchSign } from '../brand/glitchClock.ts'
import { GLITCH_VALUE_MS } from '../brand/glitchValue.ts'
import { still } from '../motion/still.ts'
import type { Barred, BoardMarks, BoardView } from './contract.ts'
import {
  around, barsOf, block, boxSpot, contour, cut, dotsOf, drop, frameOf, groundOf, halftone, knotOf, layNotes, linesOf, linkPath, rimOf, ringOf, roomOf, roundTo, share, signSize,
  type Knot, type Notes, type Plan, type Spot,
} from './geometry.ts'

const props = defineProps<{
  view: BoardView; plan: Plan; marks?: BoardMarks; chosen: readonly number[]; active: number
  conflicts?: ReadonlySet<number>; wrong?: ReadonlySet<number>; barred?: readonly Barred[]; peers: boolean; covered: boolean; large: boolean; play: boolean
  /** The cell under a finger that still looks for its place; -1 without one. */
  aimed: number
}>()
const shape = computed(() => props.view.shape)
const NONE: BoardMarks = {}
const marks = computed(() => (props.covered ? NONE : props.marks ?? NONE))
/** The digit in a cell as far as one may see it: a covered board shows none. */
const digitAt = (cell: number): number => (props.covered ? 0 : props.view.digits[cell]!)
const cells = computed(() => Array.from({ length: shape.value.size }, (_, cell) => cell))
const left = (cell: number) => props.plan.x[shape.value.colOf[cell]!]!
const top = (cell: number) => props.plan.y[shape.value.rowOf[cell]!]!
const ground = (list: Iterable<number>) => groundOf(shape.value, props.plan, list)

// What is chosen. A hint that is being read frames the cells that it speaks of; one more frame in the same colour would seem to belong to them.
const picked = computed(() => (props.covered ? [] : props.aimed >= 0 ? [props.aimed] : marks.value.alone ? [] : props.chosen))
const frame = computed(() => contour(shape.value, props.plan, picked.value, picked.value.at(-1)))
/** The cells that all chosen cells see: a halftone. It gives way to the marks of a hint. */
const seen = computed(() => {
  const [first, ...rest] = picked.value, led = !marks.value.aside && (pattern.value.length || marks.value.units?.length)
  return !props.peers || first === undefined || led ? [] : shape.value.peers[first]!.filter(cell => rest.every(other => sees(shape.value, other, cell)))
})
/** Row and column stand out on all four sides of a finger that aims. */
const cross = computed(() => { const { units, rowOf, colOf, n } = shape.value; return props.aimed < 0 ? [] : [...units[rowOf[props.aimed]!]!, ...units[n + colOf[props.aimed]!]!].filter(cell => cell !== props.aimed) })
const dashes = (strong: boolean) => { const { step, dot } = halftone(props.plan.dpr, strong); return { 'stroke-width': dot, 'stroke-dasharray': `${dot} ${step - dot}` } }
/** The dots leave room for the signs, so that nothing stands behind them. */
function halftoned(list: readonly number[], strong: boolean) {
  const { plan } = props, inverted = new Set([...same.value.good, ...same.value.bad]), middle = { x: plan.cell / 2, y: plan.cell / 2 }
  return list.filter(cell => !inverted.has(cell)).map(cell => {
    const own = laid.value.get(cell), clear = digitAt(cell) ? [roomOf(signSize(plan.cell, props.large), middle)] : own ? [...own.corner, ...own.centre].map(spot => roomOf(own.size || 4, spot)) : []
    return dotsOf(plan, left(cell), top(cell), clear, strong)
  }).join('')
}

const veil = computed(() => halftoned(seen.value, false))

// Digits
/** A covered board keeps its frame only. */
const lines = computed(() => (props.covered ? { thin: '', thick: '' } : linesOf(shape.value, props.plan)))
/** Finished rows and columns. Round a window that shows only a part they belong to Edge.vue. */
const bars = computed(() => (props.play && props.plan.sight === 'whole' && !props.covered ? barsOf(shape.value, props.view.digits, props.plan) : ''))
const bad = computed(() => cells.value.filter(cell => digitAt(cell) && (props.conflicts?.has(cell) || props.wrong?.has(cell))))
/** The digits that rule out what is struck at this moment. Beside a note they break no rule themselves, so no stroke goes through them. */
const barring = computed(() => new Set(barred.value.flatMap(({ by }) => by)))
/** The other cells with the digit in question. A chosen cell keeps its ground, so that its frame shows where one is. */
const same = computed(() => {
  const all = props.active ? cells.value.filter(cell => digitAt(cell) === props.active && !picked.value.includes(cell)) : [], wrong = new Set([...bad.value, ...barring.value])
  return { good: all.filter(cell => !wrong.has(cell)), bad: all.filter(cell => wrong.has(cell)) }
})
interface Sign { cell: number; text: string; given: boolean; tone: string | undefined; size: number; x: number; y: number }
const signs = computed(() => {
  const { cell: side, dpr } = props.plan, size = cut(signSize(side, props.large)), on = new Set([...same.value.good, ...same.value.bad]), wrong = new Set([...bad.value, ...barring.value])
  const write = (cell: number, digit: number, tone?: string): Sign =>
    ({ cell, text: symbol(digit), given: props.view.givens[cell]! > 0, tone, size, x: cut(left(cell) + side / 2), y: roundTo(top(cell) + side / 2 + drop(size), dpr) })
  return [
    ...cells.value.filter(cell => digitAt(cell)).map(cell => write(cell, digitAt(cell), on.has(cell) ? 'on' : wrong.has(cell) ? 'bad' : undefined)),
    // What a hint proposes is drawn as an outline: nobody has written it
    ...(marks.value.place ?? []).filter(({ cell }) => !digitAt(cell)).map(({ cell, digit }) => write(cell, digit, 'next')),
  ]
})
/** The digits that shake their heads at this moment, by their cells. */
const shaken = computed(() => { const now = new Set(barred.value.map(mark => mark.cell)); return new Map(signs.value.filter(({ cell }) => digitAt(cell) && now.has(cell)).map(sign => [sign.cell, sign])) })
/** A stroke through the whole cell of a digit that breaks a rule. */
const strokes = (list: readonly number[]) => {
  const inset = Math.min(5, props.plan.cell / 6), long = props.plan.cell - 2 * inset
  return list.map(cell => `M${cut(left(cell) + inset)} ${cut(top(cell) + inset + long)}l${cut(long)} ${cut(-long)}`).join('')
}
/** A frame round each digit that rules a note out, unless its whole ground says it. */
const barriers = computed(() => [...barring.value].filter(cell => !same.value.bad.includes(cell)).map(cell => ringOf(shape.value, props.plan, cell, roundTo(2, props.plan.dpr))).join(''))
/** A covered board shows where digits stand, but not which: a full square is given, a small one is the player's, a dot is empty. */
const figure = computed(() => {
  if (!props.covered) return ''
  const { cell: side, dpr } = props.plan, square = (cell: number, size: number) => { const own = roundTo(size, dpr), at = roundTo((side - own) / 2, dpr); return block(left(cell) + at, top(cell) + at, own, own) }
  return cells.value.map(cell => square(cell, props.view.givens[cell] ? side : props.view.digits[cell] ? side * 0.48 : 2)).join('')
})

// Notes
const keyOf = ({ cell, digit }: Mark) => cell * 16 + digit
const setOf = (list: readonly Mark[] = []) => new Set(list.map(keyOf))
/** Both ends of every link carry the pattern, too. */
const carried = computed(() => {
  const all = [...marks.value.keep ?? [], ...(marks.value.links ?? []).flatMap(({ from, to }) => [from, to].flatMap(node => node.cells.map(cell => ({ cell, digit: node.digit }))))]
  return [...new Map(all.map(mark => [keyOf(mark), mark])).values()]
})
const keep = computed(() => setOf(carried.value)), fall = computed(() => setOf(marks.value.drop))
const next = computed(() => (marks.value.place ?? []).map(mark => mark.cell))
/** The notes of every empty cell. What a hint speaks of is drawn as well, even if the player has not noted it. */
const laid = computed(() => {
  const { view, plan } = props, out = new Map<number, Notes>(), told = new Map<number, number>()
  if (props.covered) return out
  for (const { cell, digit } of [...carried.value, ...marks.value.drop ?? []]) told.set(cell, (told.get(cell) ?? 0) | bit(digit))
  for (const cell of cells.value) {
    if (view.digits[cell] || next.value.includes(cell)) continue
    let corner = view.corner?.[cell] ?? 0, centre = view.centre?.[cell] ?? 0
    const more = (told.get(cell) ?? 0) & ~(corner | centre)
    if (centre) centre |= more; else corner |= more
    if (corner | centre) out.set(cell, layNotes(shape.value, plan, corner, centre))
  }
  return out
})
/** What is struck at this moment is drawn one by one, over the rest. */
const barred = computed(() => (props.barred ?? []).filter(({ cell, digit }) => digitAt(cell) === digit || laid.value.has(cell))), struck = computed(() => setOf(barred.value))
interface Placed { cell: number; spot: Spot }
interface Text { key: string; tone?: string; size: number; text: string; x: string; y: string }
/** Several notes as one text: each sign has its own place. */
const textOf = (key: string, size: number, list: readonly Placed[], tone?: string): Text => ({
  key, tone, size: cut(size), text: list.map(({ spot }) => symbol(spot.digit)).join(''), x: list.map(({ cell, spot }) => cut(left(cell) + spot.x)).join(' '),
  y: list.map(({ cell, spot }) => roundTo(top(cell) + spot.y + drop(size), props.plan.dpr)).join(' '),
})
/** Notes too small to read are dots in their places. */
const dotOf = ({ cell, spot }: Placed, size: number) => { const { dpr } = props.plan, side = roundTo(size, dpr); return block(roundTo(left(cell) + spot.x - side / 2, dpr), roundTo(top(cell) + spot.y - side / 2, dpr), side, side) }
const notes = computed(() => [...laid.value].flatMap(([cell, { size, corner, centre }]) => {
  const groups: Record<'plain' | 'keep' | 'fall', Placed[]> = { plain: [], keep: [], fall: [] }
  if (size) for (const spot of [...corner, ...centre]) { const key = keyOf({ cell, digit: spot.digit }); if (!struck.value.has(key)) groups[fall.value.has(key) ? 'fall' : keep.value.has(key) ? 'keep' : 'plain'].push({ cell, spot }) }
  return (['plain', 'keep', 'fall'] as const).filter(tone => groups[tone].length).map(tone => textOf(`${cell} ${tone}`, size, groups[tone], tone))
}))
const dots = computed(() => [...laid.value].map(([cell, { size, corner }]) => (size ? '' : corner.filter(spot => !struck.value.has(keyOf({ cell, digit: spot.digit }))).map(spot => dotOf({ cell, spot }, keep.value.has(keyOf({ cell, digit: spot.digit })) ? 4 : 2)).join(''))).join(''))
/** The notes of the digit in question, stronger, over the plain ones. They are one text for the whole board, so that a new choice changes little. */
const wanted = computed(() => {
  const sizes = new Map<number, Placed[]>(), digit = props.active
  if (digit) for (const [cell, { size, corner, centre }] of laid.value) for (const spot of [...corner, ...centre])
    if (spot.digit === digit && !fall.value.has(keyOf({ cell, digit })) && !struck.value.has(keyOf({ cell, digit }))) sizes.set(size, [...sizes.get(size) ?? [], { cell, spot }])
  return { dots: (sizes.get(0) ?? []).map(placed => dotOf(placed, 4)).join(''), notes: [...sizes].filter(([size]) => size).map(([size, list]) => textOf(String(size), size, list)) }
})
/** The place of one note on the board, with the room round it. */
function knot(cell: number, digit: number): Knot {
  const own = laid.value.get(cell), spot = own && [...own.centre, ...own.corner].find(s => s.digit === digit), side = props.plan.cell
  const at = own && spot ? knotOf(own, spot) : digitAt(cell) || next.value.includes(cell) ? { x: side / 2, y: side / 2, w: side / 2, h: side / 2 } : { ...boxSpot(shape.value, props.plan, digit), w: 3, h: 3 }
  return { ...at, x: at.x + left(cell), y: at.y + top(cell) }
}
const rim = ({ x, y, w, h }: Knot) => `M${cut(x - w)} ${cut(y - h)}h${cut(2 * w)}v${cut(2 * h)}h${cut(-2 * w)}z`
const squares = computed(() => carried.value.filter(mark => laid.value.get(mark.cell)?.size && !fall.value.has(keyOf(mark))).map(({ cell, digit }) => rim(knot(cell, digit))).join(''))
/** The line through a note, from its foot on the left upwards. */
const strikeOf = ({ x, y, w, h }: Knot, size: number) => { const wide = Math.min(w, h) + (size ? 1 : 0); return `M${cut(x - wide)} ${cut(y + h)}L${cut(x + wide)} ${cut(y - h)}` }
const falls = computed(() => (marks.value.drop ?? []).filter(({ cell }) => laid.value.has(cell)).map(({ cell, digit }) => strikeOf(knot(cell, digit), laid.value.get(cell)!.size)).join(''))
const strikes = computed(() => barred.value.flatMap(({ cell, digit }) => {
  const own = laid.value.get(cell)
  if (!own) return []
  const { size } = own
  return [...own.corner, ...own.centre].filter(spot => spot.digit === digit).map((spot, i) => {
    const key = `${cell} ${digit} ${i}`, at = knotOf(own, spot)
    return { key, note: size ? textOf(key, size, [{ cell, spot }]) : null, dot: size ? '' : dotOf({ cell, spot }, 4), line: strikeOf({ ...at, x: at.x + left(cell), y: at.y + top(cell) }, size) }
  })
}))
/** How far a sign goes to each side when it shakes its head. */
const sway = computed(() => `${cut(Math.max(1.5, props.plan.cell * 0.05))}px`)

// Hints and lessons
/** The more units a pattern has, the lighter their outlines. When its words have gone they are lines like those of the board: the one frame is that of the player's own cell again. */
const units = computed(() => {
  const { units: list = [], aside } = marks.value, inside = aside ? 0 : roundTo(list.length > 2 ? 1 : 2, props.plan.dpr)
  return list.map(unit => rimOf(shape.value, props.plan, unit, inside)).join('')
})
const pattern = computed(() => [...marks.value.cells ?? [], ...marks.value.fins ?? [], ...next.value])
/** A square in the corner of each cell of the pattern, an open one in its extra cells. A cell that takes a digit has a frame instead. */
const corners = computed(() => {
  const { cell: side, dpr, thin } = props.plan, size = roundTo(Math.max(5, Math.min(9, side * 0.13)), dpr)
  const open = (x: number, y: number) => block(x, y, size, thin) + block(x, y + size - thin, size, thin) + block(x, y, thin, size) + block(x + size - thin, y, thin, size)
  return (marks.value.cells ?? []).filter(cell => !next.value.includes(cell)).map(cell => block(left(cell), top(cell), size, size)).join('') + (marks.value.fins ?? []).map(cell => open(left(cell), top(cell))).join('')
})
const rings = computed(() => next.value.map(cell => ringOf(shape.value, props.plan, cell, roundTo(3, props.plan.dpr))).join(''))
const links = computed(() => {
  const out = { strong: '', weak: '', groups: '' }, hull = (node: Node) => around(node.cells.map(cell => knot(cell, node.digit)))
  for (const { from, to, strong } of marks.value.links ?? []) {
    out[strong ? 'strong' : 'weak'] += linkPath(hull(from), hull(to), props.plan)
    for (const node of [from, to]) if (node.cells.length > 1) out.groups += rim(hull(node))
  }
  return out
})

// The player's four colours: a tint, and a bar on a side of its own. The bar lies on the frame of a chosen cell.
const colours = computed(() => {
  const { cell: side, dpr } = props.plan, wide = roundTo(Math.max(3, side * 0.08), dpr), long = side - 2 * wide, out = Array.from({ length: 4 }, () => ({ tint: '', bar: '' }))
  if (props.covered || !props.view.colours) return out
  for (const cell of cells.value) {
    const mask = props.view.colours[cell]!, x = left(cell), y = top(cell)
    if (mask) out.forEach((own, i) => {
      if (!(mask & bit(i + 1))) return
      own.tint += share(mask, i + 1).map(([u, v], k) => `${k ? 'L' : 'M'}${cut(x + u * side)} ${cut(y + v * side)}`).join('') + 'z'
      own.bar += i % 2 ? block(x + wide, i === 1 ? y : y + side - wide, long, wide) : block(i === 0 ? x : x + side - wide, y + wide, wide, long)
    })
  }
  return out
})

// The glitch: a quarter of a second for each sign, one after the other
interface Flicker { sign: Sign; text: string; slip: number }
const flickers = shallowRef<ReadonlyMap<number, Flicker>>(new Map())
const slip = computed(() => Math.max(2, props.plan.cell * 0.05))
const WHOLE = GLITCH_VALUE_MS.reduce((sum, ms) => sum + ms, 0)
interface Run { cells: readonly number[]; step: number; start: number; turn: number; done: () => void }
let runs: Run[] = [], request = 0, turn = 0
function tick(now: number) {
  const next = new Map<number, Flicker>(), at = new Map(signs.value.map(sign => [sign.cell, sign]))
  runs = runs.filter(run => {
    run.cells.forEach((cell, i) => {
      const sign = at.get(cell)
      let since = now - run.start - i * run.step, phase = 0
      if (!sign || since < 0 || since >= WHOLE) return
      while (since >= GLITCH_VALUE_MS[phase]!) since -= GLITCH_VALUE_MS[phase++]!
      const last = GLITCH_VALUE_MS.length - 1
      next.set(cell, { sign, text: phase && phase < last ? glitchSign(run.turn * 7 + phase, cell) : sign.text, slip: phase ? (phase < last ? 0 : -slip.value) : slip.value })
    })
    const going = now - run.start < (run.cells.length - 1) * run.step + WHOLE
    if (!going) run.done()
    return going
  })
  flickers.value = next
  request = runs.length ? requestAnimationFrame(tick) : 0
}
/** The signs of these cells break up and come back, one after the other. Resolves when the last one stands again. */
function glitch(list: readonly number[], stepMs: number): Promise<void> {
  if (!list.length || still()) return Promise.resolve()
  return new Promise(done => {
    runs.push({ cells: [...list], step: stepMs, start: performance.now(), turn: turn++, done })
    if (!request) request = requestAnimationFrame(tick)
  })
}
onBeforeUnmount(() => { cancelAnimationFrame(request); for (const run of runs) run.done() })

const drawing = ref<SVGSVGElement | null>(null)
/** Cells that cannot be changed shake their heads: their signs, and the frame round them. It is the shake of every other digit, and each time a new one. */
function shake(cells: readonly number[]): void {
  for (const part of drawing.value?.querySelectorAll<SVGElement>('.board-sign, .board-chosen') ?? []) {
    if (part.dataset.cell && !cells.includes(Number(part.dataset.cell))) continue
    part.classList.remove('ink-shake')
    part.getBoundingClientRect()
    part.classList.add('ink-shake')
    part.addEventListener('animationend', () => part.classList.remove('ink-shake'), { once: true })
  }
}
defineExpose({ glitch, shake })
</script>
<style>
.board-picture { --board-mark: var(--ag-zone); position: absolute; top: 0; left: 0; overflow: visible; pointer-events: none; font-family: var(--ag-font); font-variant-ligatures: none; }
.board-picture path { shape-rendering: crispEdges; }
.board-picture text { text-anchor: middle; fill: var(--ag-ink); }
.board-picture [data-colour='1'] { --ag-zone: var(--ag-zone-connect); --ag-zone-tint: var(--ag-tint-connect); }
.board-picture [data-colour='2'] { --ag-zone: var(--ag-zone-apps); --ag-zone-tint: var(--ag-tint-apps); }
.board-picture [data-colour='3'] { --ag-zone: var(--ag-zone-observe); --ag-zone-tint: var(--ag-tint-observe); }
.board-picture [data-colour='4'] { --ag-zone: var(--ag-zone-money); --ag-zone-tint: var(--ag-tint-money); }
/* What the player has written is blue. A digit on an ink ground, one in red and the outline of a hint keep their own colours: their rules below weigh more. */
.board-picture .board-sign:where(:not([data-given])), .board-picture .board-flicker:where(:not([data-given])) > text { fill: var(--ag-own); }
/* On a screen the halftone says it; paper and high contrast get a plain ground */
.board-seen { fill: none; }
.board-picture .board-halftone { fill: none; stroke: var(--ag-ink); }
.board-group, .board-tint, .board-pattern { fill: var(--ag-zone-tint); }
.board-same, .board-thick, .board-dots, .board-figure-cells { fill: var(--ag-ink); }
.board-same[data-bad] { fill: var(--ag-crit-ink); }
.board-thin { fill: var(--ag-wall); }
.board-bar { fill: var(--ag-zone); }
.board-chosen, .board-corner, .board-unit, .board-next { fill: var(--board-mark); }
.board-sign, .board-flicker { font-weight: 300; }
/* Light strokes get lost in small signs and on an ink ground */
:is(.board-sign, .board-flicker):is([data-fine], [data-tone='on']) { font-weight: 400; }
.board-picture :is(.board-sign, .board-flicker)[data-given] { font-weight: 700; }
.board-picture[data-large] :is(.board-sign, .board-flicker) { font-weight: 500; }
.board-picture[data-large] :is(.board-sign, .board-flicker)[data-given] { font-weight: 800; }
.board-picture .board-sign[data-tone='next'] { font-weight: 700; fill: none; stroke: var(--ag-ink); stroke-width: 1; }
.board-picture :is(.board-sign[data-tone='on'], .board-flicker[data-tone='on'] > text) { fill: var(--ag-paper); }
.board-picture :is(.board-sign[data-tone='bad'], .board-flicker[data-tone='bad'] > text) { fill: var(--ag-crit-ink); }
.board-picture .board-flicker > [data-ghost='a'] { fill: var(--ag-zone-money); }
.board-picture .board-flicker > [data-ghost='b'] { fill: var(--ag-zone-connect); }
.board-picture .board-clash { fill: none; stroke: var(--ag-crit-ink); stroke-width: 2; shape-rendering: auto; }
.board-picture .board-clash[data-on] { stroke: var(--ag-paper); }
.board-note { font-weight: 500; }
.board-note[data-tone='keep'] { font-weight: 800; }
.board-picture .board-note[data-tone='fall'] { fill: var(--ag-crit-ink); font-weight: 600; }
.board-picture .board-keep { fill: var(--ag-zone-tint); stroke: var(--board-mark); stroke-width: 1.5; shape-rendering: auto; }
.board-picture .board-fall { fill: none; stroke: var(--ag-crit); stroke-width: 1.5; shape-rendering: auto; }
.board-barring, .board-barred .board-dots { fill: var(--ag-crit-ink); }
.board-picture .board-link { fill: none; stroke: var(--board-mark); stroke-width: 2; shape-rendering: auto; }
.board-picture .board-link[data-weak] { stroke-dasharray: 5 4; }
/* For players who ask for more contrast: every line in full ink */
@media (prefers-contrast: more) { .board-picture, [data-zone] .board-picture { --board-mark: var(--ag-ink); } .board-thin { fill: var(--ag-ink); } }
/* High contrast in Windows: the system's own few colours, and a shape for every state */
@media (forced-colors: active) {
  .board-picture, [data-zone] .board-picture { --board-mark: Highlight; --ag-own: CanvasText; forced-color-adjust: none; }
  .board-picture text { fill: CanvasText; }
  .board-picture .board-sign[data-tone='next'] { stroke: CanvasText; }
  .board-thin { fill: GrayText; }
  .board-seen { fill: color-mix(in srgb, CanvasText 16%, Canvas); }
  .board-picture .board-halftone { stroke: none; }
  .board-tint, .board-pattern, .board-picture .board-keep { fill: Canvas; }
  .board-thick, .board-dots, .board-figure-cells { fill: CanvasText; }
  .board-chosen, .board-same, .board-same[data-bad] { fill: Highlight; }
  .board-barring, .board-barred .board-dots { fill: CanvasText; }
  .board-group { fill: Canvas; stroke: Highlight; stroke-dasharray: 2 2; }
  .board-picture :is(.board-sign[data-tone='bad'], .board-flicker[data-tone='bad'] > text), .board-picture .board-note[data-tone='fall'] { fill: CanvasText; }
  .board-picture :is(.board-sign[data-tone='on'], .board-flicker[data-tone='on'] > text) { fill: HighlightText; }
  .board-picture :is(.board-clash, .board-fall) { stroke: CanvasText; }
  .board-picture .board-clash[data-on] { stroke: HighlightText; }
}
@media print {
  .board-picture { print-color-adjust: exact; }
  .board-seen { fill: var(--ag-paper-2); }
  .board-picture .board-halftone { stroke: none; }
}
</style>
