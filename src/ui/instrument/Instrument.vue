<template>
  <!-- The instrument of docs/DESIGN.md. A ring of marks turns under a fixed needle; above it stands the reading, in it the hub. On a wide
       window the whole ring is seen, with the figure in its hub, and the reading stands on both sides. -->
  <section ref="root" class="instrument" :data-ready="place.w > 0 || undefined" :data-arrive="arriving || undefined" :style="styleOf(place, place.low ? holds : 0, 'env(safe-area-inset-bottom, 0px)')"
    @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" @touchstart="guardEdge" @wheel="roll">
    <Reading v-bind="reads" :place="place" :runs="running" :landed="landed" @name="rested() && $emit('name')">
      <template #under><div v-if="aside" class="instrument-say" aria-hidden="true"><Sentence :text="hub.line" /></div><slot name="under" /></template>
      <template #beside><slot name="beside" /></template>
    </Reading>
    <div v-if="!wide" class="instrument-figure" data-part="figure" @click="rested() && !hub.off && $emit('press', $event)"><slot name="figure" /></div>
    <div ref="slider" class="instrument-ring" role="slider" tabindex="0" :aria-label="label" aria-valuemin="1" :aria-valuemax="marks.length" :aria-valuenow="at + 1" :aria-valuetext="spoken" @keydown="key">
      <svg aria-hidden="true" :viewBox="`${-place.cx} ${-place.cy} ${place.w || 1} ${place.h || 1}`">
        <g :transform="`scale(${place.s})`">
          <g ref="wheel">
            <circle class="instrument-line" :r="BASE - 10" />
            <Marks ref="ring" :marks="marks" :step="step" :name="label" />
            <g v-for="group in groups" :key="group.group" :transform="`rotate(${group.at})`">
              <text v-if="!wide" class="instrument-group" :data-on="group.group === marks[at]?.group || undefined" :y="-BASE + 35">{{ group.group }}</text>
              <g v-else-if="!place.low" :transform="`translate(0 ${-BASE - LONG - 34})`"><text class="instrument-word" :data-group="group.group" :data-on="group.group === marks[at]?.group || undefined" :transform="headDown(group.at) ? 'rotate(180)' : undefined">{{ words?.[group.group - 1] ?? group.group }}</text></g>
            </g>
          </g>
          <g class="ink-drop"><path class="instrument-needle" :d="`M0 ${-BASE - LONG - 6}l-6 -9h12z`" /><path v-if="!wide" class="instrument-hair" :d="`M0 ${-BASE - LONG - 6}V${-BASE + 10}`" /></g>
        </g>
      </svg>
    </div>
    <Hub ref="middle" v-slot="{ here }" :says="hub" :cap="!wide" :brief="aside" @click="rested() && $emit('press', $event)"><span v-if="wide" class="instrument-hub-figure" :data-low="place.low || undefined" :data-part="here ? 'figure' : undefined"><slot name="figure" /></span></Hub>
    <slot />
  </section>
</template>
<script lang="ts">
import type { Standing } from './Marks.vue'

export type { HubWords } from './Hub.vue'
export type { Score } from './Reading.vue'
/** What stands in the instrument while its page is being left. The next page with one takes it over in the same moment: to the player it is one instrument, with other data. */
interface Before { marks: Standing[]; first: string; big?: string; shares?: readonly number[] }
let stood = null as Before | null
</script>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { cameBack } from '../app/router.ts'
import { guardEdge } from '../app/touch.ts'
import { widthOf } from '../level/lines.ts'
import { land } from '../motion/feel.ts'
import { ROLL } from '../motion/press.ts'
import { still, timeOf } from '../motion/still.ts'
import { useOnce } from '../motion/useOnce.ts'
import Sentence from '../parts/Sentence.vue'
import { easeOf, run, turnOf } from './growth.ts'
import Hub, { type HubWords } from './Hub.vue'
import Marks from './Marks.vue'
import { notchOf, placeIn, styleOf } from './place.ts'
import Reading, { type Readings } from './Reading.vue'
import { BASE, LONG, groupsOf, pullOn, shortWay, stepFor, type RingMark } from './ring.ts'

const props = withDefaults(defineProps<Readings & {
  marks: readonly RingMark[]
  /** The mark under the needle. */
  at: number
  hub: HubWords
  /** Names of the groups, for the wide ring. */
  words?: readonly string[]
  /** The name of the ring for a screen reader, and what stands under the needle. */
  label: string
  spoken: string
  /** The last mark is not the neighbour of the first, even where the ring is closed: behind the last day comes another month. */
  ends?: boolean
  /** The height of what hangs under the name in a low window, in px. Where there is less, both numbers stand higher, so that all of it ends above the bar of the phone. */
  holds?: number
}>(), { opens: undefined })
/**
 * `turn`: another mark stands under the needle. `settle`: and now the figure and the hub may follow. A page keeps both numbers;
 * the reading, the name and the small words go by the first, the figure and the hub by the second. `press`: the hub or its figure, with the
 * event where a pointer has pressed, because a figure can have places of its own.
 */
const emit = defineEmits<{ turn: [index: number]; settle: [index: number]; press: [event?: MouseEvent]; name: []; beyond: [by: 1 | -1] }>()

const root = ref<HTMLElement | null>(null), wheel = ref<SVGGElement | null>(null), slider = ref<HTMLElement | null>(null), middle = useTemplateRef('middle'), ring = useTemplateRef('ring')

/* ----- the place of everything, from the room there is */
const place = shallowRef(placeIn(0, 0)), wide = computed(() => place.value.wide)
function measure() { const { width, height } = root.value!.getBoundingClientRect(); place.value = placeIn(width, height, notchOf(root.value!)) }
/** The small ring of a low window has no room for a long line in its hub. Then it stands under the reading; and the way that opens a closed board takes the place of the right pair there. */
const aside = computed(() => place.value.low && widthOf(props.hub.line, 12) > 130 * place.value.s)

/*
 * ----- how it comes. When the game opens with it, it unfolds: the needle falls, the marks rise to both sides of it, the figure turns over,
 * and then ink runs into the numbers. Behind the edge of a page that changes all of it stands, or has been brought along.
 */
const { way } = document.documentElement.dataset, old = still() || cameBack() ? null : stood
const arriving = way || old ? ref(false) : useOnce()
/** From month to month the number turns into the new one, if it has as many digits. For the first moment it is still the old one. */
const before = shallowRef(old && !way && old.big?.length === props.big?.length ? old : null)
stood = null
function begin(): void {
  // Whoever hurries has left the page already.
  if (still() || !ring.value) return
  const rises = timeOf('slide')
  if (way) {
    // What the player has done since he saw this ring last fills when the edge has passed.
    ring.value.begin(root.value!, turn, null, timeOf('shut'))
  } else if (old) {
    // A month follows a month in the direction of time.
    const front = props.marks[0]!.id < old.first ? 'left' : 'right'
    ring.value.begin(root.value!, turn, at => rises * turnOf(at, place.value.sight, front), 2 * rises, old.marks)
  } else {
    const spread = timeOf('spread')
    ring.value.begin(root.value!, turn, arriving.value ? at => spread * turnOf(at, place.value.sight, 'both') : null, arriving.value ? spread + rises : 0)
  }
  before.value = null
}
function leave(): void {
  stood = { marks: ring.value!.standing(turn), first: props.marks[0]!.id, big: props.big, shares: props.shares }
  setTimeout(() => { stood = null })
}

const reads = computed((): Readings => {
  const { name, typed, big, heading, shares, left, right, brief, score, opens, openLabel } = props
  return { name, typed, heading, left, right: aside.value && props.hub.shut ? ['', ''] : right, brief, score, opens, openLabel, ...(before.value ? { big: before.value.big, shares: before.value.shares } : { big, shares }) }
})
let watcher: ResizeObserver | undefined
onMounted(() => { measure(); watcher = new ResizeObserver(measure); watcher.observe(root.value!); setTurn(props.at * step.value, true); addEventListener('keydown', pageKey); void nextTick(begin) })
onBeforeUnmount(() => { leave(); watcher?.disconnect(); stop?.(); clearTimeout(waiting); removeEventListener('keydown', pageKey) })

const count = () => props.marks.length
const step = computed(() => stepFor(props.marks.length, wide.value))
/** The marks go all the way round, and whether the turning does so too. */
const closed = computed(() => props.marks.length * step.value > 359.9), endless = computed(() => closed.value && !props.ends)
const groups = computed(() => groupsOf(props.marks, step.value))
const around = (index: number) => ((index % count()) + count()) % count()

/*
 * ----- What may change while the ring turns. The number runs along with it. The figure and the hub are large and black, so they
 * wait until the ring is nearly still: then nothing flashes, and nobody is shown a board that is gone again.
 */
/** A mark is still after so long under the needle, and two pictures stand so far apart: that is less than three in a second. */
const CALM = 150, APART = 350
/** The mark under the needle, the one that was shown last, and when. */
let under = props.at, seen = props.at, shownAt = -APART, toldAt = -APART, waiting: ReturnType<typeof setTimeout> | undefined
const running = ref(false)
/** The last words of a reading in words slip into their place, as a number does. */
const landed = ref(0)
function show() {
  clearTimeout(waiting)
  if (props.heading && seen !== under) landed.value++
  running.value = false
  if (seen === under) return
  seen = under; shownAt = performance.now()
  emit('settle', under)
}
function showAt(when: number) {
  clearTimeout(waiting)
  const ms = Math.max(when, shownAt + APART) - performance.now()
  if (ms <= 0) show(); else waiting = setTimeout(show, ms)
}

/* ----- turning: `turn` is the angle under the needle. It moves the group directly, so nothing is drawn anew. */
let turn = 0, stop: (() => void) | undefined
/** The ring runs freely after a flick. A finger that comes down then only stops it. */
let free = false, caught = false
const tilt = ref(0)
/** `quiet`: the ring is on its way to a mark that has been told already, and those that it passes do not count. */
function setTurn(to: number, quiet = false) {
  turn = to
  wheel.value?.setAttribute('transform', `rotate(${-turn})`)
  if (wide.value && Math.abs(tilt.value - turn) > 0.9) tilt.value = turn
  const next = indexAt(turn)
  if (quiet || next === under) return
  under = next; toldAt = performance.now(); running.value = true
  click()
  if (next !== props.at) emit('turn', next)
  showAt(toldAt + CALM)
}
function indexAt(angle: number): number {
  const i = Math.round(angle / step.value)
  return endless.value ? around(i) : Math.min(count() - 1, Math.max(0, i))
}
const headDown = (at: number) => { const a = (((at - tilt.value) % 360) + 360) % 360; return a > 96 && a < 264 }
function glide(to: number, ms: number, quiet = false) {
  stop?.()
  free = !quiet
  const from = turn, end = () => { setTurn(to, quiet); free = false; tilt.value = to; if (!quiet) showAt(0) }
  if (still() || from === to) { end(); return }
  const slows = easeOf('ease-in')
  stop = run(slider.value!, ms, t => setTurn(from + (to - from) * slows(t / ms), quiet), end)
}
const rest = (index: number) => {
  if (!closed.value) return index * step.value
  // A closed ring goes the short way. Where it has ends, its angle stays between them.
  if (!endless.value) turn = shortWay(index * step.value, turn)
  return endless.value ? shortWay(turn, index * step.value) : index * step.value
}
// A step with a key, the wheel or a tap, or the page itself has moved on: the number is right at once, and the ring follows.
watch(() => props.at, index => {
  if (index === under) return
  const now = performance.now(), hurried = now - toldAt < APART
  under = index; toldAt = now; running.value = hurried
  if (hurried) showAt(now + CALM); else show()
  const to = rest(index)
  glide(to, Math.min(timeOf('grow'), timeOf('shut') + Math.abs(to - turn) * 4), true)
})
watch(() => [props.marks.length, step.value], () => { stop?.(); under = props.at; setTurn(props.at * step.value, true); tilt.value = turn; show() })

/* ----- the finger */
/** `x` and `angle`: where the finger was last. */
interface Hold { id: number; x: number; y: number; angle: number; moved: boolean; trail: { t: number; turn: number }[] }
let hold: Hold | null = null, lastMoved = 0
/** A press counts, and not the end of a turn or a tap that has only stopped the ring: their click comes at once. */
const rested = () => performance.now() - lastMoved > 80
/** The click of a mark that passes under the needle. Where they pass faster than one can hear them apart, not every one has its own. */
let clicked = 0
function click(): void { const now = performance.now(); if (now - clicked > 40) { clicked = now; land() } }
function turnTo(index: number): void { if (index !== under) click(); emit('turn', index) }
/** The figure is the same button as the hub, and the hub answers for it, from its top. A press that becomes a turn is none any more. */
function press(on: boolean): void {
  const at = middle.value!.$el as HTMLButtonElement
  if (!on) { delete at.dataset.pressed; return }
  if (at.disabled) return
  for (const [name, value] of [['x', at.offsetWidth / 2], ['y', 0], ['r', at.offsetHeight]] as const) at.style.setProperty(`--press-${name}`, `${value}px`)
  at.dataset.pressed = ''
}
function polar(event: PointerEvent | MouseEvent) {
  const r = root.value!.getBoundingClientRect(), { cx, cy, s } = place.value, x = event.clientX - r.left - cx, y = event.clientY - r.top - cy
  return { angle: Math.atan2(x, -y) * 180 / Math.PI, far: Math.hypot(x, y) / s }
}
function down(event: PointerEvent) {
  if (event.button || (event.target as Element).closest('[data-free]')) return
  caught = free; free = false
  stop?.()
  began = turn
  if (!caught && (event.target as Element).closest('.instrument-figure')) press(true)
  hold = { id: event.pointerId, x: event.clientX, y: event.clientY, angle: polar(event).angle, moved: false, trail: [{ t: event.timeStamp, turn }] }
}
function move(event: PointerEvent) {
  if (!hold || hold.id !== event.pointerId) return
  if (!hold.moved) {
    if (Math.hypot(event.clientX - hold.x, event.clientY - hold.y) < ROLL) return
    hold.moved = true; hold.angle = polar(event).angle; hold.x = event.clientX
    press(false)
    try { root.value!.setPointerCapture(event.pointerId) } catch { /* the pointer is gone */ }
  }
  const { angle, far } = polar(event)
  // On the ring the mark stays under the finger; elsewhere a sideways pull turns it by the same way.
  const by = far > 60 && far < BASE + LONG + 40 ? ((hold.angle - angle + 540) % 360) - 180 : -(event.clientX - hold.x) / place.value.s / BASE * 180 / Math.PI
  hold.angle = angle; hold.x = event.clientX
  setTurn(endless.value ? turn + by : pullOn(turn, by, (count() - 1) * step.value))
  hold.trail.push({ t: event.timeStamp, turn }); if (hold.trail.length > 6) hold.trail.shift()
  lastMoved = performance.now()
}
/** How the ring stood when the finger came. */
let began = 0
/** The way into a group: its board under way, else the first one that is open. */
const entryOf = (group: number) => (['started', 'open', undefined] as const).map(state => props.marks.findIndex(mark => mark.group === group && (!state || mark.state === state))).find(index => index >= 0) ?? props.at
function up(event: PointerEvent) {
  const was = hold
  if (!was || was.id !== event.pointerId) return
  hold = null
  if ((event.target as Element).closest?.('.instrument-figure')) press(false)
  if (!was.moved) {
    const { angle, far } = polar(event), word = (event.target as Element).closest?.<SVGElement>('[data-group]'), i = Math.round((turn + angle) / step.value)
    const to = caught || event.type !== 'pointerup' ? null : word ? entryOf(Number(word.dataset.group)) : far > BASE - 34 && far < BASE + LONG + 30 ? (closed.value ? around(i) : Math.min(count() - 1, Math.max(0, i))) : null
    if (caught || (to !== null && to !== under)) lastMoved = performance.now()
    if (to !== null && to !== under) turnTo(to); else if (caught) settleRing(0); else glide(rest(under), timeOf('slide'), true)
    return
  }
  lastMoved = performance.now()
  // The browser has taken the finger to move a page that is longer or larger than its window. What the ring did before that was not meant.
  if (event.type === 'pointercancel') { glide(began, timeOf('slide')); return }
  const first = was.trail[0]!, speed = (turn - first.turn) / Math.max(1, event.timeStamp - first.t)
  const end = (count() - 1) * step.value
  if (!endless.value && (turn < -step.value * 0.9 || turn > end + step.value * 0.9)) emit('beyond', turn < 0 ? -1 : 1)
  settleRing(event.timeStamp - was.trail.at(-1)!.t > 60 ? 0 : speed)
}
/** Runs on with friction and clicks into a mark. */
function settleRing(speed: number) {
  const on = Math.max(-90, Math.min(90, speed * 260)), end = (count() - 1) * step.value
  let to = Math.round((turn + on) / step.value) * step.value
  if (!endless.value) to = Math.min(end, Math.max(0, to))
  glide(to, Math.min(900, timeOf('slide') + Math.abs(to - turn) * 9))
}
let rolled = 0, rolledAt = 0
/** An enlarged page is longer than its window. Then the wheel and the free keys scroll it, as anywhere. */
const scrolls = () => document.documentElement.scrollHeight > innerHeight + 1
function roll(event: WheelEvent) {
  if (event.ctrlKey || scrolls()) return
  const by = (Math.abs(event.deltaY) > Math.abs(event.deltaX) ? event.deltaY : event.deltaX) * (event.deltaMode ? 40 : 1)
  // One notch of a mouse is one mark, however far the system scrolls with it. The small steps of a trackpad are added up.
  if (Math.abs(by) >= 50) { rolled = 0; go(Math.sign(by)); return }
  rolled = event.timeStamp - rolledAt > 250 ? by : rolled + by
  rolledAt = event.timeStamp
  const marks = Math.trunc(rolled / 40)
  if (!marks) return
  rolled -= marks * 40
  go(marks)
}
function go(by: number) {
  const next = props.at + by
  if (!endless.value && (next < 0 || next >= count())) { if (Math.abs(by) === 1) emit('beyond', by as 1 | -1); return }
  turnTo(around(next))
}
function key(event: KeyboardEvent) {
  if (event.altKey || event.ctrlKey || event.metaKey) return
  const group = props.marks[props.at]?.group
  const first = (g: number | undefined) => props.marks.findIndex(m => m.group === g)
  const jump = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
  if (jump) go(jump)
  else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    const all = groups.value.map(g => g.group), next = all[(all.indexOf(group!) + (event.key === 'ArrowUp' ? 1 : -1) + all.length) % all.length]
    turnTo(first(next))
  } else if (event.key === 'Home') turnTo(0)
  else if (event.key === 'End') turnTo(count() - 1)
  else if (event.key === 'Enter' || event.key === ' ') { if (!props.hub.off) emit('press') }
  else return
  event.preventDefault()
}
/** The page has one ring and one button, so its keys work as long as nothing else has the focus. After a change of page the focus is on the title. */
function pageKey(event: KeyboardEvent) {
  const at = document.activeElement
  if (event.defaultPrevented || scrolls() || document.querySelector('dialog[open]') || (at && at !== document.body && !(/^(?:H1|H2|MAIN)$/.test(at.tagName) && at.getAttribute('tabindex') === '-1'))) return
  key(event)
}
defineExpose({ focus: () => slider.value?.focus({ preventScroll: true }) })
</script>
<style>
.instrument { position: relative; flex: 1 1 auto; min-height: 0; width: 100%; overflow: clip; cursor: grab; visibility: hidden; }
.instrument[data-ready] { visibility: visible; }
.instrument:active { cursor: grabbing; }
.instrument-ring { position: absolute; inset: 0; pointer-events: none; }
.instrument-ring:focus-visible { outline-offset: -4px; }
.instrument-ring > svg { width: 100%; height: 100%; overflow: visible; }
/* When the hub is pressed it sinks, and the line round it comes 2 closer. */
.instrument-line { fill: none; stroke: var(--ag-wall); vector-effect: non-scaling-stroke; transition: transform var(--ink-press) var(--ag-ease); }
.instrument:has(> .instrument-hub[data-pressed]) .instrument-line { transform: scale(calc(244 / 246)); }
.instrument-mark { stroke-width: 1; fill: var(--ag-paper); stroke: var(--ag-ink); }
.instrument-mark[data-is='locked'] { stroke: var(--ag-wall); }
.instrument-mark[data-is='started'] { fill: var(--ag-zone); stroke: none; }
.instrument-mark[data-is='done'] { fill: var(--ag-ink); stroke: none; }
.instrument-caps { fill: none; stroke: var(--ag-ink); stroke-width: 2; }
.instrument-ticks { fill: none; stroke: var(--ag-ink); stroke-width: 1; }
.instrument-group { fill: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), var(--ag-paper)); font-size: max(14px, calc(11px / var(--s))); font-weight: 600; text-anchor: middle; dominant-baseline: central; }
.instrument-group[data-on] { fill: var(--ag-ink); font-size: 20px; }
/* A name on the ring leads into its group. */
.instrument-word { fill: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), var(--ag-paper)); font-size: max(14px, calc(11px / var(--s))); font-weight: 600; text-anchor: middle; dominant-baseline: central; pointer-events: auto; cursor: pointer; }
.instrument-word[data-on] { fill: var(--ag-ink); }
@media (hover: hover) { .instrument-word:hover { fill: var(--ag-ink); text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 4px; } }
.instrument-needle { fill: var(--ag-ink); }
.instrument-hair { fill: none; stroke: var(--ag-ink); stroke-dasharray: 1 3; }
.instrument { --figure: calc(var(--top) * 0.765 - 52px); }
.instrument-figure { position: absolute; left: 50%; bottom: calc(100% - var(--top) + 8px); translate: -50% 0; height: var(--figure); aspect-ratio: 1; max-width: calc(100vw - 32px); display: grid; cursor: pointer; }
/* On a wide window it stands in the hub. To another page it goes with its ground, which reaches a little further, so that no hair of paper shows round it. */
.instrument-hub-figure { width: 55%; aspect-ratio: 1; background: var(--ground); box-shadow: 0 0 0 1px var(--ground); }
.instrument-hub-figure[data-low] { width: 57%; margin-top: 4px; }
.instrument-hub-figure[data-low] ~ .instrument-hub-line { font-size: 11px; line-height: 13px; white-space: nowrap; }
/* As large as the words over it. In the narrowest low window a long name over it takes two lines, and three of its own have room only if they are small. */
.instrument-say { margin-top: 8px; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-wrap: balance; }
@media (max-width: 599px) { .instrument-say { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); } }
/* First the instrument unfolds, then ink runs into the numbers. */
.instrument[data-arrive] .gauge-part.ink-gauge { animation-delay: var(--ink-grow); }
</style>
