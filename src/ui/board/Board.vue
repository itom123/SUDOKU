<template>
  <div ref="root" class="board" :data-mode="mode" :role="mode === 'show' ? 'img' : undefined" :aria-label="mode === 'show' ? label : undefined">
    <!-- The room of the board. It takes the space it is given and keeps it, whatever the board shows. The picture is one
         drawing; over it lies a real grid without any looks, for the focus, for ears and for fingers. -->
    <!-- Where the parent leaves the height open, the room has the shape of the whole board -->
    <i class="board-shape" :style="{ aspectRatio }" />
    <template v-if="plan">
      <div class="board-window" :data-keyed="keyed || undefined" :style="{ left: px(seat.left), top: px(seat.top), width: px(plan.seenWidth), height: px(plan.seenHeight) }">
        <div ref="scroller" class="board-scroll" :data-close="close || undefined" :data-moving="moving || undefined" :style="{ width: px(plan.seenWidth + under), height: px(plan.seenHeight + under) }" @scroll.passive="follow">
          <div ref="ground" class="board-ground" :style="{ width: px(plan.width + under), height: px(plan.height + under) }">
            <template v-if="close">
              <i v-for="col in stops.across" :key="`across ${col}`" class="board-stop" data-across :style="{ left: px(plan.x[col]!), width: px(plan.seenWidth) }" />
              <i v-for="row in stops.down" :key="`down ${row}`" class="board-stop" data-down :style="{ top: px(plan.y[row]!), height: px(plan.seenHeight) }" />
            </template>
            <Picture ref="picture" v-bind="{ view, plan, marks, chosen, active, conflicts, wrong, barred, peers, covered, large, aimed }" :play="mode === 'play'" />
            <div v-if="mode === 'play'" ref="grid" class="board-grid" role="grid" :aria-label="label" :aria-describedby="about" :aria-rowcount="view.shape.n" :aria-colcount="view.shape.n"
              :aria-multiselectable="chosen.length > 1 || undefined" :inert="covered" :data-gesture="gesture" :data-opens="opens || undefined"
              @pointerdown="keyed = false; hand.down($event)" @pointermove="hand.move" @pointerup="hand.up" @pointercancel="hand.cancel" @touchmove="hand.hold" @contextmenu="hand.menu" @click="hand.click" @mousedown.prevent
              @keydown="key" @focusin="enter">
              <div v-for="(row, i) in rows" :key="i" class="board-row" role="row" :aria-rowindex="i + 1" :style="{ top: px(row.top), height: px(plan.cell) }">
                <div v-for="(own, j) in row.cells" :key="own.cell" class="board-cell" role="gridcell" :data-cell="own.cell" :aria-colindex="j + 1" :tabindex="own.cell === stop ? 0 : -1"
                  :aria-label="names[own.cell]" :aria-readonly="own.given || undefined" :aria-invalid="own.bad || undefined" :aria-selected="own.selected" :data-chosen="own.chosen || undefined"
                  :style="{ left: px(own.left), width: px(plan.cell) }" />
              </div>
            </div>
          </div>
        </div>
        <Edge v-if="close || moving" :shape="view.shape" :plan="plan" :at="at" :chosen="covered || !close ? [] : framed" :bars="bars" />
        <Locator v-if="close" class="board-strip" :style="{ top: px(plan.seenHeight + plan.thick), height: px(plan.strip) }"
          :shape="view.shape" :col="at.col" :row="at.row" :chosen="chosen.at(-1)" :height="plan.strip" :dpr="plan.dpr" @move="scroll" />
      </div>
    </template>
  </div>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { towards, type Way } from '../../game/input.ts'
import { curveOf, still, timeOf } from '../motion/still.ts'
import type { Barred, BoardMarks, BoardView } from './contract.ts'
import Edge from './Edge.vue'
import { barsOf, planOf, ruled, rulesAt, stopFor, stopsOf, viewsIn, type Corner, type Plan } from './geometry.ts'
import { cellLabel } from './labels.ts'
import Locator from './Locator.vue'
import Picture from './Picture.vue'
import { pointerOn, type Gesture } from './pointer.ts'
import { useRoom } from './room.ts'

type Zoom = 'fit' | 'close'
const props = withDefaults(defineProps<{
  view: BoardView; marks?: BoardMarks
  /** The last one has the focus. */
  chosen?: readonly number[]
  /** The digit to invert everywhere; 0 for none. */
  active?: number
  conflicts?: ReadonlySet<number>; wrong?: ReadonlySet<number>
  /** Digits and notes that shake their heads and are struck, together with the digits that rule them out. */
  barred?: readonly Barred[]
  peers?: boolean; mode?: 'play' | 'show'; covered?: boolean
  /** Without it the board opens the close view by itself where the whole one is too small, and `update:zoom` says so. */
  zoom?: Zoom
  large?: boolean; label: string
  /** The id of the text that names the keys, where the page has one. */
  about?: string
  /** The cells speak their value and state, not their place. */
  brief?: boolean
}>(), { chosen: () => [], active: 0, mode: 'play' })
const emit = defineEmits<{
  /** The whole new choice, not only what was added; empty when the only chosen cell was let go. */
  choose: [cells: number[], how: 'one' | 'add' | 'drag']
  /** A tap or Enter. After `choose` where both come. */
  press: [cell: number]
  /** A double tap or a long press: all cells with the same digit. */
  hold: [cell: number]
  /** The cell under a finger that still looks for its place; -1 when there is none any more. */
  aim: [cell: number]
  /** Every key that does not move or press. The event goes on to the page, too: use one of the two. */
  key: [event: KeyboardEvent]
  'update:zoom': [zoom: Zoom]
  /**
   * What the board shows and what it could show: for the zoom button, and for the words of the status line. Rows and columns count
   * from 1. `rest`: the paper that is left over the frame and under it, for a page that wants its other parts to end with it.
   */
  views: [views: { zoom: Zoom; needsClose: boolean; offersClose: boolean; rows: [first: number, last: number]; cols: [first: number, last: number]; rest: [over: number, under: number] }]
}>()

const root = ref<HTMLElement | null>(null), scroller = ref<HTMLElement | null>(null), ground = ref<HTMLElement | null>(null), grid = ref<HTMLElement | null>(null)
const picture = ref<InstanceType<typeof Picture> | null>(null)
const px = (value: number) => `${value}px`

// The room, and what fits in it
const { room, measure, seatOf } = useRoom(root)
const aspectRatio = computed(() => { const { n, r, c } = props.view.shape, rules = rulesAt(); return `${n * 40 + ruled(n, c, rules)} / ${n * 40 + ruled(n, r, rules)}` })
const views = computed(() => viewsIn(props.view.shape, room.value))
/** The view that a pinch or the board itself has chosen, as long as the parent does not say. */
const own = ref<Zoom | null>(null)
const zoom = computed<Zoom>(() => props.zoom ?? own.value ?? 'fit')
const plan = computed(() => (room.value.width && room.value.height ? planOf(props.view.shape, room.value, zoom.value === 'close' ? 'close' : 'whole') : null))
const close = computed(() => plan.value?.sight === 'close')
/** In the close view the ground reaches one pixel under the frame, so that rounding never opens a gap between them. */
const under = computed(() => (close.value ? 1 : 0))
const seat = computed(() => seatOf(plan.value!))

// The close view
const stops = computed(() => stopsOf(props.view.shape))
/** The first column and the first row in the window. */
const at = ref<Corner>({ col: 0, row: 0 })
function setZoom(next: Zoom) { if (props.zoom === undefined) own.value = next; emit('update:zoom', next) }
function scroll(col: number, row: number, smooth = true) {
  const { x, y } = plan.value!
  scroller.value?.scrollTo({ left: x[col], top: y[row], behavior: smooth && !still() ? 'smooth' : 'instant' })
}
const standFor = (cell: number, { across, down }: Plan) => ({
  col: stopFor(stops.value.across, across, at.value.col, props.view.shape.colOf[cell]!), row: stopFor(stops.value.down, down, at.value.row, props.view.shape.rowOf[cell]!),
})
/** Another shape is another board: nothing of the old view holds. */
watch(() => props.view.shape, () => { own.value = null; at.value = { col: 0, row: 0 }; cursor.value = 0 })
/** Moves the window as little as it must to show a cell. */
function reveal(cell: number) {
  if (!plan.value || !close.value || cell < 0) return
  const { col, row } = standFor(cell, plan.value)
  if (col !== at.value.col || row !== at.value.row) scroll(col, row)
}
function follow() {
  if (!close.value) return
  const { x, y } = plan.value!, { scrollLeft, scrollTop } = scroller.value!
  const nearest = (stops: readonly number[], edges: readonly number[], now: number) => stops.reduce((best, stop) => (Math.abs(edges[stop]! - now) < Math.abs(edges[best]! - now) ? stop : best))
  const col = nearest(stops.value.across, x, scrollLeft), row = nearest(stops.value.down, y, scrollTop)
  if (col !== at.value.col || row !== at.value.row) at.value = { col, row }
}
/** The finished rows and columns that the window shows. */
const bars = computed(() => (plan.value && close.value && props.mode === 'play' && !props.covered ? barsOf(props.view.shape, props.view.digits, plan.value, at.value) : ''))
/** The board grows or shrinks at this moment; its frame stands still meanwhile. */
const moving = ref(false)
/** The point where two fingers opened the close view; -1 when the cursor decides. */
let opened = -1
const centre = (plan: Plan, cell: number, from: Corner) => {
  const seat = seatOf(plan), { colOf, rowOf } = props.view.shape, half = plan.cell / 2
  return { x: seat.left + plan.x[colOf[cell]!]! - plan.x[from.col]! + half, y: seat.top + plan.y[rowOf[cell]!]! - plan.y[from.row]! + half }
}
watch(plan, (next, old) => {
  if (!next) return
  const near = next.sight === 'close'
  if (!old || next.sight === old.sight || next.x.length !== old.x.length) {
    if (near && next.x.length !== old?.x.length) at.value = standFor(props.chosen.at(-1) ?? 0, next)
    if (near) scroll(at.value.col, at.value.row, false)
    return
  }
  // From one view to the other: the cell in question stays where it was, and the board grows or shrinks round it
  const before = at.value, cell = opened >= 0 ? opened : props.chosen.at(-1) ?? pattern.value[0] ?? before.row * props.view.shape.n + before.col
  opened = -1
  at.value = near ? standFor(cell, next) : { col: 0, row: 0 }
  scroll(at.value.col, at.value.row, false)
  const duration = timeOf('shut'), from = centre(old, cell, before), to = centre(next, cell, at.value)
  if (!duration || !ground.value) return
  const { colOf, rowOf } = props.view.shape, transformOrigin = `${next.x[colOf[cell]!]! + next.cell / 2}px ${next.y[rowOf[cell]!]! + next.cell / 2}px`
  moving.value = true
  ground.value.animate([{ transformOrigin, transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${old.cell / next.cell})` }, { transformOrigin, transform: 'none' }], { duration, easing: curveOf('ease') })
    .finished.catch(() => {}).then(() => { moving.value = false })
}, { flush: 'post' })
/** The first sight of a board that needs the close view is the whole board. */
let entry = 0
watch(() => props.mode === 'play' && props.zoom === undefined && own.value === null && plan.value !== null && views.value.needsClose, needs => {
  clearTimeout(entry)
  if (needs) entry = window.setTimeout(() => setZoom('close'), still() ? 0 : 600)
}, { immediate: true, flush: 'post' })
watch(() => plan.value && [zoom.value, at.value, views.value, plan.value] as const, now => {
  if (!now || !plan.value) return
  const { across, down, thick, seenHeight, strip } = plan.value, { needsClose, offersClose } = views.value, { col, row } = at.value, over = seat.value.top - thick
  emit('views', { zoom: zoom.value, needsClose, offersClose, rows: [row + 1, row + down], cols: [col + 1, col + across], rest: [over, room.value.height - over - seenHeight - 2 * thick - strip] })
}, { flush: 'post' })

// Fingers and mouse
const zoomed = ref(false), aimed = ref(-1)
/** One finger moves the page when that is magnified or longer than the window. Up to 10 x 10 it chooses like a mouse; above that the cells are small, and it aims. */
const gesture = computed<Gesture>(() => (zoomed.value ? 'page' : close.value ? 'pan' : room.value.scrolls ? 'page' : props.view.shape.n > 10 ? 'aim' : 'gather'))
/** Two fingers open the close view, on small screens and where there is something to gain. */
const opens = computed(() => views.value.offersClose && room.value.small && (gesture.value === 'aim' || gesture.value === 'gather'))
const hand = pointerOn({
  shape: () => props.view.shape, plan: () => plan.value, gesture: () => gesture.value, opens: () => opens.value, chosen: () => props.chosen,
  place(event) { const box = ground.value!.getBoundingClientRect(); return { x: event.clientX - box.left, y: event.clientY - box.top } },
  choose(cells, how) { emit('choose', cells, how); const cell = cells.at(-1); if (cell !== undefined) focusCell(cell) },
  press: cell => emit('press', cell), hold: cell => emit('hold', cell), aim: cell => { aimed.value = cell; emit('aim', cell) },
  open(cell) { opened = cell; setZoom('close') },
})

// The cursor: one tab stop, and the arrow keys move the real focus
const cursor = ref(0)
const stop = computed(() => Math.min(props.chosen.at(-1) ?? cursor.value, props.view.shape.size - 1))
let quiet = false
/** Whoever has the focus here plays with keys or a screen reader. Browsers disagree on when to show a focus set by a script, so the board decides. */
const keyed = ref(false)
const cellAt = (cell: number) => grid.value?.children[props.view.shape.rowOf[cell]!]?.children[props.view.shape.colOf[cell]!] as HTMLElement | undefined
function focusCell(cell: number) {
  cursor.value = cell
  quiet = true
  cellAt(cell)?.focus({ preventScroll: true })
  quiet = false
}
/** Someone comes in with the Tab key or a screen reader: the cell with the focus is the chosen one. */
function enter(event: FocusEvent) {
  const cell = Number((event.target as HTMLElement).dataset.cell ?? -1)
  if (quiet || cell < 0) return
  keyed.value = true
  cursor.value = cell
  if (props.chosen.at(-1) !== cell) emit('choose', [cell], 'one')
}
const WAYS: Readonly<Record<string, Way>> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', PageUp: 'box-up', PageDown: 'box-down', Home: 'row-start', End: 'row-end' }
function key(event: KeyboardEvent) {
  keyed.value = true
  const { ctrlKey, shiftKey, altKey, metaKey } = event, ends = event.key === 'Home' || event.key === 'End'
  // With NumLock on, Windows sends Shift and a digit of the number block as an arrow
  const sign = /^Numpad\d$/.test(event.code) && event.getModifierState('NumLock')
  const way = altKey || metaKey || sign ? undefined : ctrlKey && ends ? (event.key === 'Home' ? 'start' : 'end') : WAYS[event.key]
  if (!way && (event.key !== 'Enter' || altKey || metaKey || ctrlKey)) { emit('key', event); return }
  event.preventDefault()
  event.stopPropagation()
  if (!way) { if (!event.repeat) emit('press', stop.value); return }
  const from = stop.value, cell = towards(props.view.shape, from, way), add = shiftKey || (ctrlKey && !ends)
  emit('choose', add ? [...(props.chosen.length ? props.chosen : [from]).filter(other => other !== cell), cell] : [cell], add ? 'add' : 'one')
  focusCell(cell)
  if (close.value) { reveal(cell); scroller.value?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }
  else cellAt(cell)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
/** The choice can come from the page, too: from undo, from a hint, from the next empty cell. */
watch(() => props.chosen.at(-1) ?? -1, cell => {
  if (cell < 0) return
  if (cell !== cursor.value) cursor.value = cell
  if (grid.value?.contains(document.activeElement) && document.activeElement !== cellAt(cell)) focusCell(cell)
  reveal(cell)
}, { flush: 'post' })

// What the cells are called
const pattern = computed(() => (props.covered ? [] : [...props.marks?.cells ?? [], ...props.marks?.fins ?? [], ...(props.marks?.place ?? []).map(mark => mark.cell), ...(props.marks?.drop ?? []).map(mark => mark.cell)]))
/** A hint shows its cells. The window goes where it holds the most of them. */
watch(pattern, cells => {
  if (!plan.value || !close.value || !cells.length) return
  const { across, down } = plan.value, { colOf, rowOf } = props.view.shape
  const holds = (col: number, row: number) => cells.filter(cell => colOf[cell]! >= col && colOf[cell]! < col + across && rowOf[cell]! >= row && rowOf[cell]! < row + down).length
  let best = { ...at.value, n: holds(at.value.col, at.value.row) }
  for (const row of stops.value.down) for (const col of stops.value.across) { const n = holds(col, row); if (n > best.n) best = { col, row, n } }
  if (best.col !== at.value.col || best.row !== at.value.row) scroll(best.col, best.row)
}, { flush: 'post' })
const names = computed(() => {
  if (props.mode !== 'play' || props.covered) return []
  const signs = { conflicts: props.conflicts, wrong: props.wrong, marked: new Set(pattern.value), brief: props.brief }
  return Array.from({ length: props.view.shape.size }, (_, cell) => cellLabel(props.view, cell, signs))
})
/** The chosen cells that show a frame: none while the words of a hint are read. */
const framed = computed(() => (props.marks?.alone ? [] : props.chosen))
const rows = computed(() => {
  const { x, y } = plan.value!, { givens, shape: { n } } = props.view, group = new Set(props.chosen), drawn = new Set(framed.value), several = group.size > 1
  return y.map((top, row) => ({ top, cells: x.map((left, col) => {
    const cell = row * n + col
    return { cell, left, given: givens[cell]! > 0, bad: Boolean(props.conflicts?.has(cell) || props.wrong?.has(cell)), selected: several ? group.has(cell) : undefined, chosen: drawn.has(cell) }
  }) }))
})

const magnified = () => { zoomed.value = (visualViewport?.scale ?? 1) > 1.01 }
onMounted(() => {
  visualViewport?.addEventListener('resize', magnified)
  // The page may grow after us, and then a finger has to move it
  void nextTick(measure)
})
onBeforeUnmount(() => {
  visualViewport?.removeEventListener('resize', magnified)
  clearTimeout(entry)
  hand.end()
})
defineExpose({
  focus() {
    focusCell(stop.value)
    keyed.value = !matchMedia('(pointer: coarse)').matches && Boolean(cellAt(stop.value)?.matches(':focus-visible'))
  },
  /** The signs of these cells break up one after the other. Nothing happens for players who want no motion. */
  glitch: (cells: number[], stepMs: number): Promise<void> => picture.value?.glitch(cells, stepMs) ?? Promise.resolve(),
  /** These cells shake their heads: they cannot be changed. */
  shake: (cells: readonly number[]): void => picture.value?.shake(cells),
})
</script>
<style>
.board { position: relative; min-width: 0; }
/* Any class of the parent may set another size */
:where(.board) { width: 100%; height: 100%; }
.board-shape { display: block; width: 100%; max-height: 100%; visibility: hidden; pointer-events: none; }
.board-window { position: absolute; }
.board-scroll { position: absolute; top: 0; left: 0; }
.board-scroll[data-moving] { overflow: hidden; }
.board-scroll[data-close] { overflow: auto; overscroll-behavior: contain; scroll-snap-type: both mandatory; scrollbar-width: none; }
.board-scroll[data-close]::-webkit-scrollbar { display: none; }
.board-ground { position: relative; }
.board-stop { position: absolute; pointer-events: none; }
.board-stop[data-across] { top: 0; height: 100%; scroll-snap-align: none start; }
.board-stop[data-down] { left: 0; width: 100%; scroll-snap-align: start none; }
.board-strip { position: absolute; left: 0; width: 100%; }

.board-grid { position: absolute; inset: 0; cursor: pointer; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
/* Two fingers zoom the page, except where they open the close view */
.board-grid { touch-action: pinch-zoom; }
.board-grid[data-opens] { touch-action: none; }
.board-grid[data-gesture='pan'] { touch-action: pan-x pan-y pinch-zoom; }
.board-grid[data-gesture='page'] { touch-action: manipulation; }
.board-row { position: absolute; left: 0; width: 100%; }
.board-cell { position: absolute; top: 0; height: 100%; scroll-margin: var(--ag-space-03); }
/* The frame of the chosen cell is part of the picture and shows where the focus is, however it got there. Only a cell that has the
   focus without being chosen needs a line of its own, or one whose frame has given way to a hint. */
.board-cell:focus-visible { outline: none; }
.board-window[data-keyed] .board-cell:not([data-chosen]):focus { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: calc(-1 * var(--ag-focus)); }
</style>
