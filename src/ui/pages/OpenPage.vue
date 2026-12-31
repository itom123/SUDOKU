<template>
  <!-- The game brings its own top line, so it lies over the one of the app. It opens out of the button, and the page stays behind it until it is open. -->
  <div v-if="playing && table" class="own-game" :style="opening ?? undefined"><component :is="table" v-bind="{ givens: code, slot: OWN }" /></div>
  <i v-if="opening" class="ink-rim" :style="opening" aria-hidden="true" />
  <!-- The instrument once more, without a ring: the number of signs, the board into which they are typed, and the hub, which fills as soon as the board has one solution. -->
  <main v-if="!playing || opening" ref="room" class="screen own" data-zone="connect" :data-wide="place.wide || undefined" :data-low="place.low || undefined" :inert="playing || undefined" :style="styleOf(place, under)">
    <Reading title :name="t('own.title')" :place="place" :big="String(signs.length)" :shares="[signs.length / shape.size]" :runs="runs" :left="[`${shape.n} × ${shape.n}`, t('own.of', { n: shape.size })]" :right="[String(givens), t('own.given', { n: givens })]" :score="{ value: String(givens), name: t('own.given', { n: givens }), small: '' }" />
    <!-- Where a sign is given its cell fills with ink, and the sign turns to paper. A frame says where the next one goes. -->
    <label class="own-board" :style="{ '--n': shape.n }">
      <BoardFigure :shape="shape.key" :givens="code" />
      <svg class="own-edges" viewBox="-24 -24 408 408" aria-hidden="true"><path :d="edges" /></svg><svg class="own-edges" viewBox="-24 -24 408 408" data-held aria-hidden="true"><path :d="edges" /></svg>
      <i v-if="held && at < shape.size" class="own-next" :style="{ '--col': at % shape.n, '--row': Math.floor(at / shape.n) }" />
      <textarea ref="field" class="own-signs" :value="text" :aria-label="t('own.signs')" :aria-invalid="wrong || undefined" aria-describedby="own-says" :placeholder="SAMPLE" maxlength="4000" spellcheck="false" autocomplete="off" autocapitalize="characters" enterkeyhint="done"
        @beforeinput="typing" @input="taken" @compositionend="taken" @keydown="key" @paste.prevent.stop="paste" @click="point" @focus="held = true" @blur="held = false; settled = true" />
    </label>
    <p id="own-says" class="own-says" :data-wrong="wrong || undefined" :aria-live="wrong ? 'assertive' : 'polite'"><span><Icon v-if="wrong" name="exclamationTriangle" :size="14" /><Sentence :text="says" /></span><span v-if="good" :class="{ 'sr-only': !place.wide }">{{ t('own.good') }}</span></p>
    <Hub v-if="!place.wide" ref="act" cap :says="{ word: t('hub.play'), line: good ? t('own.good') : '', off: !good }" @click="play" />
    <button v-else ref="act" type="button" class="own-act ink-button" :data-paper="!good || undefined" :disabled="!good" @click="play"><Vessel :dry="!good">{{ t('hub.play') }}</Vessel></button>
  </main>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch, type Component } from 'vue'
import { STAGES } from '../../data/boards.ts'
import { decode, encode, symbol } from '../../engine/codec.ts'
import { SHAPES, unitIndex, unitKind } from '../../engine/shape.ts'
import { OWN } from '../../game/share.ts'
import { t } from '../../i18n/index.ts'
import { linesIn } from '../level/lines.ts'
import { inLines, inRows, readBoard, sideOf, signsIn, typeInto, type Typed } from '../level/read.ts'
import { route } from '../app/router.ts'
import BoardFigure from '../instrument/BoardFigure.vue'
import Hub from '../instrument/Hub.vue'
import { notchOf, placeIn, styleOf } from '../instrument/place.ts'
import Reading from '../instrument/Reading.vue'
import Vessel from '../instrument/Vessel.vue'
import { timeOf } from '../motion/still.ts'
import { circleOf } from '../motion/transition.ts'
import Icon from '../parts/Icon.vue'
import Sentence from '../parts/Sentence.vue'
import { byWords } from '../parts/words.ts'

const props = defineProps<{ board?: string }>()

/* ----- the place of everything is that of the instrument */
const room = useTemplateRef('room'), place = shallowRef(placeIn(0, 0))
function measure(): void { if (room.value) place.value = placeIn(room.value.clientWidth, room.value.clientHeight, notchOf(room.value)) }
const watcher = new ResizeObserver(measure)
watch(room, now => { watcher.disconnect(); measure(); if (now) watcher.observe(now) }, { flush: 'post' })
onBeforeUnmount(() => watcher.disconnect())
/** On a low window the act stands under the second number, and between them there is room for the longest words, whatever they say now. */
const under = computed(() => (place.value.low ? 20 + 16 * linesIn(byWords(t('own.format')), 12, place.value.side) + 64 : 0))
const SAMPLE = inLines(SHAPES['9'], decode(STAGES[0]!.givens)!.grid)

/* ----- the signs, in the order of the cells. The field shows them in lines that are ours, and never breaks one by itself. */
const signs = shallowRef<readonly string[]>([])
/** `least`: the board is at least so wide, because it was pasted like that or because Enter ended its first line. */
const least = ref(9), side = computed(() => sideOf(signs.value, least.value)), text = computed(() => inRows(signs.value, side.value))
/** Nobody has to type the empty cells behind the last given: as soon as the board has one solution without them, it is one. */
const FEWEST = 17
const read = computed(() => {
  const n = side.value, own = readBoard(text.value, n), left = n * n - signs.value.length
  if (own.finding.kind !== 'count' || left < 1 || own.grid.filter(Boolean).length < FEWEST) return own
  const whole = readBoard(inRows([...signs.value, ...Array<string>(left).fill('.')], n), n)
  return whole.finding.kind === 'good' ? whole : own
})
const shape = computed(() => read.value.shape), finding = computed(() => read.value.finding)
const code = computed(() => encode(read.value.grid)), givens = computed(() => read.value.grid.filter(Boolean).length)
/** A whole board, neatly in rows, whatever stood between its signs; null for any other text. */
function boardIn(text: string): { signs: string[]; side: number } | null {
  const { shape, grid, finding } = readBoard(text)
  return ['empty', 'count', 'sign'].includes(finding.kind) ? null : { signs: Array.from(encode(grid)), side: shape.n }
}
if (props.board) { const board = boardIn(props.board); signs.value = board?.signs ?? signsIn(props.board); least.value = board?.side ?? 9 }

const edges = computed(() => Array.from({ length: shape.value.n + 1 }, (_, i) => {
  const { n, r, c } = shape.value, at = i * 360 / n, across = i % c ? 6 : 14, down = i % r ? 6 : 14
  return `M${at} -8v${-across}M${at} 368v${across}M-8 ${at}h${-down}M368 ${at}h${down}`
}).join(''))

/* ----- typing. Places are counted in signs, `at` is the one where the next sign goes. The field is only the way in: it gets the keys, and shows the signs and what is marked of them. */
const field = ref<HTMLTextAreaElement | null>(null), at = ref(0), held = ref(false)
/** What is marked in the field; else the place of the next sign. */
function chosen(): [from: number, to: number] {
  const { value, selectionStart: from, selectionEnd: to } = field.value!, places = (end: number) => signsIn(value.slice(0, end)).length
  return from < to ? [places(from), places(to)] : [at.value, at.value]
}
/** The browser forgets how to undo when somebody else writes into its field, so the steps are kept here. */
const past: (Typed & { least: number })[] = [], future: typeof past = []
const now = () => ({ signs: [...signs.value], at: at.value, least: least.value })
function show(next: Typed, wide = least.value): void {
  signs.value = next.signs; at.value = next.at
  // Without any sign the size is open again.
  least.value = next.signs.length ? wide : 9
  void nextTick(() => {
    const box = field.value
    if (!box) return
    if (box.value !== text.value) box.value = text.value
    // A line end stands after each full row.
    const place = Math.min(next.at + Math.floor(next.at / side.value), text.value.length)
    if (document.activeElement === box) box.setSelectionRange(place, place)
  })
}
function change(next: Typed, wide?: number): void { past.push(now()); future.length = 0; follow(Math.abs(next.signs.length - signs.value.length) < 2); show(next, wide) }
function turn(from: typeof past, to: typeof past): void { const step = from.pop(); if (step) { to.push(now()); show(step, step.least) } }

/** While sign follows sign, their number stands at once and can be read; the last one slips into its place. */
const runs = ref(false), REST = 150
let resting = 0
function follow(one: boolean): void { clearTimeout(resting); runs.value = one; if (one) resting = window.setTimeout(() => { runs.value = false }, REST) }
onBeforeUnmount(() => clearTimeout(resting))

/** Too few signs are no fault while someone is typing. They are one when they were pasted, came with a link, or the field is left. */
const settled = ref(true)
function typing(event: Event): void {
  const { inputType: how, data, isComposing } = event as InputEvent, [from, to] = chosen(), row = side.value
  if (isComposing || !event.cancelable) return // it comes as it is, and `taken` puts it into the cells
  if (how === 'historyUndo' || how === 'historyRedo') { event.preventDefault(); if (how === 'historyUndo') turn(past, future); else turn(future, past); return }
  if (how.startsWith('delete')) {
    event.preventDefault()
    // A word or a line of the browser is a row here.
    const forward = how.endsWith('Forward'), whole = /Word|Line/.test(how)
    const [first, last] = from < to ? [from, to] : forward ? [from, whole ? (Math.floor(from / row) + 1) * row : from + 1] : [Math.max(0, whole ? Math.floor((from - 1) / row) * row : from - 1), from]
    if (first < signs.value.length && first < last) change(typeInto(signs.value, first, last, [])); else if (first !== at.value) show({ signs: [...signs.value], at: first })
  } else if (how === 'insertText') {
    event.preventDefault()
    // A space is an empty cell.
    const fresh = data === ' ' ? ['.'] : signsIn(data ?? '')
    if (fresh.length) change(typeInto(signs.value, from, to, fresh))
  } else if (how === 'insertLineBreak' || how === 'insertParagraph') { event.preventDefault(); return } else return
  settled.value = false
}
/** What the keyboard of a phone or of a language has written by itself: found by comparing, and put into the cells like any other sign. */
function taken(event: Event): void {
  if ((event as InputEvent).isComposing && event.type !== 'compositionend') return
  const fresh = signsIn(field.value!.value), old = signs.value, more = fresh.length - old.length, here = Math.min(at.value, old.length)
  if (fresh.join('') === old.join('')) { show(now()); return }
  settled.value = false
  change(more > 0 ? typeInto(old, at.value, at.value, fresh.slice(here, here + more)) : more < 0 ? typeInto(old, Math.max(0, here + more), here, []) : { signs: fresh, at: at.value })
}
/** A click chooses the cell under it. */
function point({ clientX, clientY }: MouseEvent): void {
  const box = field.value!, { left, top, width } = box.parentElement!.getBoundingClientRect(), { n, size } = shape.value
  if (box.selectionStart < box.selectionEnd || !width) return
  const col = Math.min(n - 1, Math.max(0, Math.floor((clientX - left) / width * n))), row = Math.min(n - 1, Math.max(0, Math.floor((clientY - top) / width * n)))
  show({ signs: [...signs.value], at: Math.min(size - 1, row * n + col) })
}
function key(event: KeyboardEvent): void {
  if (event.isComposing) return
  const command = event.ctrlKey || event.metaKey, letter = event.key.toLowerCase(), { n, size } = shape.value
  if (command && (letter === 'z' || letter === 'y')) { event.preventDefault(); if (letter === 'y' || event.shiftKey) turn(future, past); else turn(past, future); return }
  // The arrows go from cell to cell. With Shift they mark, as in any field.
  const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -n, ArrowDown: n, Home: -(at.value % n), End: n - 1 - at.value % n }[event.key]
  if (by !== undefined && !command && !event.shiftKey && !event.altKey) {
    event.preventDefault()
    if (at.value + by >= 0 && at.value + by < size) show({ signs: [...signs.value], at: at.value + by })
    return
  }
  if (event.key !== 'Enter') return
  event.preventDefault()
  if (finding.value.kind === 'good') { play(); return }
  // Enter after 10, 12 or 15 signs says how wide the board is. On a phone it closes the keyboard.
  const wide = signs.value.length
  if (at.value === wide && wide > least.value && sideOf([], wide) === wide) { past.push(now()); show(now(), wide) }
  else if (matchMedia('(pointer: coarse)').matches) field.value!.blur()
}
/** A whole board takes the place of what stood there. Anything else is written where the next sign goes. */
function paste(event: ClipboardEvent): void {
  const given = event.clipboardData?.getData('text') ?? '', board = boardIn(given), fresh = signsIn(given)
  settled.value = true
  if (board) change({ signs: board.signs, at: board.signs.length }, board.side)
  else if (fresh.length) change(typeInto(signs.value, ...(held.value ? chosen() : [0, signs.value.length] as [number, number]), fresh))
}
/** The page is made for this, so a paste counts wherever the focus is. */
function pasteAnywhere(event: ClipboardEvent): void {
  if (event.defaultPrevented || playing.value || document.querySelector('dialog[open]') || /^(?:INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '')) return
  event.preventDefault()
  paste(event)
  field.value?.focus({ preventScroll: true })
}
// Where a keyboard is at hand, the field waits for it. On a phone it would cover the page before anybody has seen it.
onMounted(() => { document.addEventListener('paste', pasteAnywhere); at.value = signs.value.length; if (matchMedia('(pointer: fine)').matches) { field.value?.focus({ preventScroll: true }); show(now()) } })
onBeforeUnmount(() => document.removeEventListener('paste', pasteAnywhere))

const good = computed(() => finding.value.kind === 'good')
const wrong = computed(() => !['good', 'empty'].includes(finding.value.kind) && !(finding.value.kind === 'count' && signs.value.length < 225 && !settled.value))
const says = computed(() => {
  const now = finding.value, { n } = shape.value
  if (now.kind === 'sign') return t('own.sign', { sign: now.sign, n })
  if (now.kind === 'twice') return t(`own.twice.${unitKind(shape.value, now.unit)}`, { sign: symbol(now.digit), at: unitIndex(shape.value, now.unit) + 1 })
  if (now.kind === 'count' && wrong.value) return t('own.count', { n: signs.value.length })
  if (now.kind === 'empty' || now.kind === 'count') return t('own.format')
  return now.kind === 'good' ? '' : t(`own.${now.kind}`)
})

/** The game itself comes when there is a board to play, so that it is here when it is wanted. */
const file = Object.values(import.meta.glob<{ default: Component }>('../play/GameTable.vue'))[0]
const table = file ? defineAsyncComponent(file) : null
watch(good, now => { if (now) file?.().catch(() => { /* asked for again when it is played */ }) }, { immediate: true })
const playing = ref(false), act = useTemplateRef<HTMLButtonElement | { $el: HTMLButtonElement }>('act')
const button = (): HTMLButtonElement | undefined => (act.value && '$el' in act.value ? act.value.$el : act.value ?? undefined)
/** While the game opens: the hub out of which it comes, and whose ink is its rim. */
const opening = shallowRef<Record<string, string> | null>(null)
/** Playing is a step forward in the history, so that Back leads to this page again; the address opens the same board anywhere. */
function play(): void {
  history.pushState({ y: 0 }, '', `/open#${code.value}`)
  const ms = timeOf('shut'), hub = button()
  if (ms && hub) { opening.value = circleOf(hub); setTimeout(() => { opening.value = null }, ms) }
  playing.value = true
}
async function back(): Promise<void> {
  if (!playing.value) return
  playing.value = false
  await nextTick()
  button()?.focus()
}
const cover = (on: boolean) => document.querySelectorAll<HTMLElement>('.top-marks, .app-skip').forEach(part => { part.inert = on })
watch(playing, cover)
/** Back, or a link of the game to this page: the address says again that the board is to be chosen. */
watch(route, to => { if (to.page === 'open') void back() })
onBeforeUnmount(() => cover(false))
</script>
<style>
.own-game { position: fixed; z-index: 40; inset: 0; overflow: auto; background: var(--ag-paper); }
.own-game[style] { overflow: hidden; animation: ink-open var(--ink-shut) var(--ag-ease) both; }
/* The hub reaches under the lower edge, and the page must not scroll there when it gets the focus. */
.own { --figure: calc(var(--top) * 0.765 - 52px); position: relative; container-type: size; overflow: clip; }
/* Between the number and the hub stand the board, with its edges, and the words that belong to it. */
.own > * { --head: calc(36px + var(--high)); --words: 64px; --free: calc(100cqh - var(--head) - var(--words) - var(--seen)); --frame: min(100cqw - 32px, var(--free) - 16px); --board: round(down, var(--frame) * 360 / 408, 2px); }
/* One sign is 0.6 of its size wide; the rest of its cell is space, half of it before the first sign. A line is never broken but by us. */
.own-board { position: absolute; left: 50%; top: calc(var(--head) + var(--free) / 2); translate: -50% -50%; isolation: isolate; width: var(--board); aspect-ratio: 1; container-type: inline-size; cursor: text; background: var(--ag-paper); }
/* The dots are typed ones here. */
.own-board > .board-figure > rect[data-is='empty'] { transform: scale(0); }
.own-edges { position: absolute; left: -6.667%; top: -6.667%; width: 113.333%; height: 113.333%; pointer-events: none; }
.own-edges > path { fill: none; stroke: var(--ag-ink); stroke-width: 1; vector-effect: non-scaling-stroke; }
/* As under any field, the line of the focus runs from the axis to both sides. */
.own-edges[data-held] { clip-path: inset(0 50%); transition: clip-path var(--ink-slide) var(--ag-ease); }
.own-edges[data-held] > path { stroke-width: 2; }
.own-board:focus-within > .own-edges[data-held] { clip-path: inset(0); }
.own-signs { --cell: calc(100cqw / var(--n)); position: absolute; left: calc((var(--cell) - 0.6em) / 2); top: 0; width: calc(100% + 1px); height: calc(100% + 4px); padding: 0; border: 0; background: none; resize: none; overflow: hidden; color: #fff; caret-color: transparent; mix-blend-mode: difference;
  font-size: max(16px, calc(var(--cell) * 0.62)); line-height: var(--cell); font-weight: 500; letter-spacing: calc(var(--cell) - 0.6em); white-space: pre; }
.own-signs:focus-visible { outline: none; }
/* 4.6 to 1 on paper; the blend turns it over. */
.own-signs::placeholder { color: #8a8a8a; opacity: 1; }
.own-signs::selection { background: #fff; color: #000; }
/* Where the next sign goes: the frame of the chosen cell in the game. It is an outline and no shadow, because forced colours know no shadows; and whole pixels thick, because a browser cuts what is left of one. */
.own-next { --cell: calc(100cqw / var(--n)); --line: max(2px, round(var(--cell) * 0.08, 1px)); position: absolute; left: calc(var(--col) * var(--cell)); top: calc(var(--row) * var(--cell)); width: var(--cell); height: var(--cell); outline: var(--line) solid var(--ag-zone); outline-offset: calc(var(--line) * -1); pointer-events: none; }
@supports not (width: round(33.3%, 1px)) { .own-next { --line: max(2px, var(--cell) * 0.08); } }

.own-says { position: absolute; inset: auto 16px calc(var(--seen) + 24px); display: grid; align-content: center; min-height: 32px; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent); }
.own-says[data-wrong] { color: var(--ag-crit-ink); font-weight: 600; }
/* The sign stands at the first word, however many lines there are. */
.own-says .icon { display: inline-block; margin-right: 8px; vertical-align: -2px; }

/* Wide: the board stands where the ring is on the other pages, and the act under it. What it says hangs under the second number, its first line on that of the small words at the left, whatever the size of both. */
.own[data-wide] > * { --act: 64px; --free: calc(100cqh - var(--act) - 48px); --frame: min(684px * var(--s), var(--free)); }
.own[data-wide] > .own-board { top: calc(var(--free) / 2); }
.own-act { position: absolute; left: 50%; bottom: 24px; translate: -50% 0; width: var(--board); }
.own[data-wide] > .own-says { --gap: 16px; inset: calc(var(--foot) + var(--gap) + var(--name) * 1.25 + 4px + (var(--ag-lead-body) - 1lh) / 2 + (var(--ag-type-body) - 1em) * 0.36) var(--edge) auto auto; width: min(var(--side), 28ch); min-height: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: right; }
/* Low: the board takes the whole height, and the act stands at its right. */
.own[data-low] > * { --act: 48px; --free: 100cqh; }
.own[data-low] > .own-act { --high: 48px; left: auto; right: var(--edge); bottom: 16px; translate: none; width: var(--side); }
.own[data-low] > .own-says { --gap: 12px; width: var(--side); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
/* Forced colours lay a ground under every word, and know no blending. */
@media (forced-colors: active) { .own-next { forced-color-adjust: none; } .own-signs { forced-color-adjust: none; mix-blend-mode: normal; color: CanvasText; } .own-signs::placeholder { color: GrayText; } .own-board > .board-figure { display: none; } }
</style>
