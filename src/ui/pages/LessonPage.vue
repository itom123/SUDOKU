<template>
  <main v-if="known" class="screen lesson" :data-zone="zoneOf(levelOf(known))"><div class="lesson-room">
    <header class="lesson-top" :style="{ '--widest': widest }">
      <a class="lesson-back ink-press" href="/lessons" :aria-label="t('back')" @click.prevent="back('/lessons')"><Icon class="ink-go" data-to="back" name="chevronLeft" :size="20" flush="left" /><span aria-hidden="true">{{ t('back') }}</span></a>
      <h1 tabindex="-1">{{ t(`technique.${known}`) }}</h1>
      <p><b>{{ t(`family.${FAMILIES.find(f => (f.lessons as readonly string[]).includes(known!))!.id}`) }}</b><span>{{ t('lessonNumber', { n: ORDER.indexOf(known) + 1 }) }}</span></p>
    </header>
    <div class="lesson-board" data-part="figure">
      <Board v-if="view" ref="board" :key="`${known}-${turn}`" :view="view" :marks="marks" :active="active" :mode="turn ? 'play' : 'show'" :chosen="chosen" zoom="fit" :label="t(turn ? 'lessonTurn' : 'lessonExample')" @choose="cells => chosen = cells.slice(-1)" @press="tap" />
      <p v-else-if="failed" class="message" data-tone="crit"><Icon name="exclamationTriangle" />{{ t('lessonLoad') }}</p>
      <!-- On a slow line the empty figure is drawn, again and again, where the board will stand. -->
      <BoardFigure v-else-if="late" class="ink-coming" shape="9" givens="" ticks />
    </div>
    <div class="lesson-words" aria-live="polite">
      <p class="lesson-steps"><span>{{ turn ? `${turn} / ${last}` : t('lessonExample') }}</span><i v-for="n in turn ? goal.size : 4" :key="`${turn}-${n}`" :data-on="(turn ? n <= (solved ? goal.size : found.size) : n <= stage + 1) || undefined" /></p>
      <!-- All sentences of the lesson have one place: the longest keeps its room free, so that nothing moves from step to step. A new one slips into it. -->
      <p class="lesson-sentence"><span v-for="one in sentences" :key="one" class="lesson-room-for" aria-hidden="true"><Sentence :text="one" /></span><span :key="sentence" :class="{ 'ink-slip': acted }"><Sentence :text="sentence" /></span></p>
    </div>
    <!-- A button that has nothing to do keeps the focus: whoever uses the keyboard does not lose his place. The way on fills with ink when it opens. -->
    <div class="lesson-acts ink-foot">
      <button v-if="turn" type="button" class="ink-button" data-paper data-foot :aria-disabled="solved || undefined" @click="show">{{ t('lessonShow') }}</button>
      <button v-else type="button" class="ink-button" data-paper data-foot :aria-disabled="!stage || undefined" @click="stage = Math.max(0, stage - 1)">{{ t('lessonBack') }}</button>
      <button type="button" class="ink-button" data-foot :data-paper="waits || undefined" :aria-disabled="waits || undefined" @click="onward"><Vessel :dry="waits">{{ onwardWord }}</Vessel></button>
    </div>
  </div></main>
</template>
<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { FAMILIES, ORDER, isLesson, levelOf, positionsOf, type Position } from '../../data/lessons.ts'
import type { Mark } from '../../engine/logic/types.ts'
import { t } from '../../i18n/index.ts'
import { back, go } from '../app/router.ts'
import { session, setSetting } from '../app/session.ts'
import Board from '../board/Board.vue'
import type { BoardMarks, BoardView } from '../board/contract.ts'
import BoardFigure from '../instrument/BoardFigure.vue'
import Vessel from '../instrument/Vessel.vue'
import { keepLesson } from '../learn/place.ts'
import { chainOf, strokesOf, trace } from '../learn/trace.ts'
import { widthOf } from '../level/lines.ts'
import { zoneOf } from '../level/zone.ts'
import Icon from '../parts/Icon.vue'
import Sentence from '../parts/Sentence.vue'
import { explain } from '../play/explain.ts'

defineOptions({ parts: ['figure'] })
const props = defineProps<{ id: string }>()
const known = computed(() => (isLesson(props.id) ? props.id : null))
/** The longest word of the name, in its own size: on a wide window it has to stand in one line of its column. */
const widest = computed(() => (known.value ? Math.max(...t(`technique.${known.value}`).split(' ').map(word => widthOf(word, 1))) : 1))
watch(known, id => { if (!id) go('/lessons', { replace: true }) }, { immediate: true })

const positions = shallowRef<Position[]>([])
const failed = ref(false)
/** The boards were not here for the first frame. */
const late = ref(false)
onMounted(() => requestAnimationFrame(() => { late.value = true }))
/** 0 is the example, 1 to 3 are the player's. The example has four stages: the rule, where, what, therefore. */
const turn = ref(0), stage = ref(0)
const chosen = ref<number[]>([])
const found = ref<ReadonlySet<number>>(new Set())
const missed = ref(false), shown = ref(false)
const position = computed(() => positions.value[turn.value])
const last = computed(() => positions.value.length - 1)

function begin(next: number) { turn.value = next; stage.value = 0; chosen.value = []; found.value = new Set(); missed.value = false; shown.value = false }
watch(known, async id => {
  if (!id) return
  begin(0); positions.value = []; failed.value = false
  try { const list = await positionsOf(id); if (known.value === id) { positions.value = list; failed.value = !list.length } } catch { failed.value = true }
}, { immediate: true })

/** Hidden singles are seen without notes: the eye follows the digit. For a naked single the notes of one row are enough. */
const notes = computed(() => {
  const { step, cand, shape } = position.value!
  if (step.technique.startsWith('hidden-single')) return undefined
  return step.technique === 'naked-single' ? Uint16Array.from(cand, (all, cell) => (shape.units[step.units[0]!]!.includes(cell) ? all : 0)) : cand
})
const view = computed((): BoardView | null => (position.value ? { shape: position.value.shape, givens: position.value.givens, digits: position.value.grid, corner: notes.value } : null))
/** The cells that answer the question: where a digit follows, or where a note falls. */
const goal = computed(() => { const step = position.value?.step; return new Set((step?.place.length ? step.place : step?.drop ?? []).map(m => m.cell)) })
const solved = computed(() => shown.value || (goal.value.size > 0 && found.value.size === goal.value.size))
const words = computed(() => (position.value ? explain(position.value.step, position.value.shape) : null))

const carrying = computed((): Mark[] => {
  if (!position.value) return []
  const { step, cand } = position.value
  return [...step.cells, ...(step.fins ?? [])].flatMap(cell => step.digits.filter(d => cand[cell]! & (1 << (d - 1))).map(digit => ({ cell, digit })))
})
const marks = computed((): BoardMarks | undefined => {
  const step = position.value?.step
  if (!step) return
  const pattern: BoardMarks = { units: step.units, cells: step.cells, fins: step.fins, links: step.links, keep: carrying.value }
  const all: BoardMarks = { ...pattern, drop: step.drop, place: step.place }
  if (!turn.value) return [undefined, step.technique === 'naked-single' ? { cells: step.cells } : { units: step.units.slice(0, 1) }, pattern, all][stage.value]
  if (solved.value) return all
  return { units: step.units.slice(0, 1), drop: step.drop.filter(m => found.value.has(m.cell)), place: step.place.filter(m => found.value.has(m.cell)) }
})
/** A pattern of one digit: from the second step on it is inverted all over the board, as with a hint in the game. In the player's turn it is a help after the first miss. */
const active = computed(() => {
  const step = position.value?.step
  if (!step || step.technique === 'naked-single' || new Set(step.digits).size !== 1) return 0
  return (turn.value ? solved.value || missed.value : stage.value) ? step.digits[0]! : 0
})
/** The rule, where to look, what is there, what follows. The rule is there before the boards are. */
const sentences = computed(() => (known.value ? [t(`rule.${known.value}`), ...(words.value ? [words.value.where, words.value.see, words.value.follow] : [])] : []))
const sentence = computed(() => {
  if (!turn.value) return sentences.value[stage.value] ?? ''
  if (!words.value) return ''
  if (solved.value) return words.value.follow
  if (missed.value) return t('lessonNo', { see: words.value.where })
  if (found.value.size) return t('lessonFound', { n: found.value.size, all: goal.value.size })
  return t(position.value!.step.place.length ? 'lessonTapPlace' : 'lessonTapDrop')
})
/** The player's turn is not over, or the boards have not come yet. */
const waits = computed(() => (turn.value ? !solved.value : !view.value))
const onwardWord = computed(() => (!turn.value ? t(stage.value < 3 ? 'lessonNext' : 'lessonTurn') : t(turn.value < last.value ? 'lessonNextBoard' : 'lessonFinish')))
const board = useTemplateRef('board')

/** From the first act on, what is new on the board and in the sentence comes with a movement. */
const acted = ref(false)
watch([stage, turn, found, solved], () => { acted.value = true }, { flush: 'sync' })
/** What has come with this step draws itself: the links along the chain, and a stroke through each note that falls. */
let stood: Record<'links' | 'falls', string[]> = { links: [], falls: [] }
const ends: Partial<Record<keyof typeof stood, () => void>> = {}
watch(marks, () => {
  const picture = (board.value?.$el as HTMLElement | undefined)?.querySelector('.board-picture'), find = (which: string) => picture?.querySelector<SVGPathElement>(which) ?? null
  const strong = find('.board-link:not([data-weak])'), weak = find('.board-link[data-weak]'), fall = find('.board-fall')
  const now = { links: chainOf(position.value?.step.links ?? [], strokesOf(strong), strokesOf(weak)), falls: strokesOf(fall) }
  for (const [kind, paths] of [['links', [strong, weak]], ['falls', [fall]]] as const) {
    const old = now[kind].filter(d => stood[kind].includes(d)), fresh = now[kind].filter(d => !old.includes(d))
    if (!fresh.length && now[kind].length) continue
    ends[kind]?.()
    ends[kind] = trace(paths, old, fresh)
  }
  stood = now
}, { flush: 'post' })
/** Whoever has pressed with the keyboard goes on on the board. A press with a key has no count of clicks. */
function toBoard({ detail }: MouseEvent): void { if (!detail) void nextTick(() => board.value?.focus()) }
function show() { shown.value = true }
function onward(event: MouseEvent) {
  if (waits.value) return
  if (!turn.value) { if (stage.value < 3) stage.value++; else { begin(1); toBoard(event) } return }
  if (turn.value < last.value) { begin(turn.value + 1); toBoard(event); return }
  const id = known.value!, next = ORDER.indexOf(id) + 1
  if (!session.settings.lessons.includes(id)) setSetting('lessons', [...session.settings.lessons, id])
  keepLesson(Math.min(next, ORDER.length - 1))
  go('/lessons')
}
function tap(cell: number) {
  if (!turn.value || solved.value) return
  missed.value = !goal.value.has(cell)
  if (!missed.value) found.value = new Set([...found.value, cell])
}
</script>
<style>
/* The parts share the room of the page, whatever the window is: so they are measured by the page. --head, --words and --act are what the
   longest lesson needs over and under the board; the board takes the rest. Should a reader spread the words, their row grows and the page
   scrolls: nothing runs under the acts. --free: what the page itself has to keep away from a camera at its sides. */
.lesson { container-type: size; }
.lesson-room { --snapped: calc(round(down, var(--fits) - 14px, 9px) + 14px); --head: 44px; --words: 188px; --act: 64px; --side: min(100cqw - 16px, max(184px, 100cqh - var(--head) - var(--words) - var(--act))); --free: calc(var(--ag-notch) - (100vw - 100cqw) / 2); flex: 1 1 auto; min-height: 0; display: grid; grid-template: auto auto minmax(auto, 1fr) auto / minmax(0, 1fr); justify-items: center; }
.lesson-room > * { width: 100%; }
.lesson-top { position: relative; display: grid; place-items: center; min-height: 44px; padding-inline: 48px; }
.lesson-back { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 8px; min-width: 48px; height: 44px; padding-left: 16px; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); font-weight: 600; white-space: nowrap; }
.lesson-back:focus-visible { outline-offset: -4px; }
.lesson-back > span, .lesson-top > p { display: none; }
.lesson-top > h1 { font-size: 20px; line-height: 28px; font-weight: 600; text-align: center; white-space: nowrap; }
@container (max-width: 374px) { .lesson-top > h1 { font-size: 16px; line-height: 24px; white-space: normal; text-wrap: balance; } }
/* Without whole pixels in old browsers (tokens.css). */
@supports not (width: round(33.3%, 1px)) { .lesson-room { --snapped: var(--fits); } }
.lesson-room > .lesson-board { width: var(--side); aspect-ratio: 1; display: grid; }
/* The words hang from the board that they speak of. */
.lesson-words { display: flex; flex-direction: column; gap: 8px; padding: 8px 24px 0; text-align: center; }
/* Which board this is, and how far it has been explained: the marks fill one after the other, like a scale. */
.lesson-steps { display: flex; align-items: center; justify-content: center; gap: 4px; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.lesson-steps > span { margin-right: 8px; color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
.lesson-steps > i { width: 24px; height: 4px; background: var(--ag-wall); }
.lesson-steps > i::after { content: ''; display: block; height: 100%; background: var(--ag-zone); clip-path: inset(0 100% 0 0); transition: clip-path var(--ink-small) var(--ag-ease); }
.lesson-steps > i[data-on]::after { clip-path: inset(0); }
/* Balanced and not pretty: this never needs a line more than there is room for. */
.lesson-sentence { display: grid; font-size: 16px; line-height: 24px; text-wrap: balance; }
.lesson-sentence > span { grid-area: 1 / 1; }
.lesson-room-for { visibility: hidden; }
.lesson-acts { container: lesson-acts / inline-size; }
.lesson-acts > .ink-button { --high: var(--act); }
/* Beside the board of a small phone on its side the column is so narrow that a third of it would cut the longest word for the step before. */
.lesson-room > .lesson-acts { grid-template-columns: max(round(33.3%, 1px), min(88px, 45%)) minmax(0, 1fr); }
@container lesson-acts (max-width: 303px) { .lesson-acts > .ink-button { padding-inline: 4px; font-size: 16px; line-height: 23px; } }
@container lesson-acts (max-width: 199px) { .lesson-acts > .ink-button { font-size: 14px; line-height: 20px; } }
.lesson-acts > [aria-disabled] { cursor: default; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), var(--ag-paper)); }
@container (max-height: 599px) {
  .lesson-room { --words: 148px; --act: 56px; }
  .lesson-words { gap: 4px; padding-top: 8px; }
  .lesson-sentence { font-size: 14px; line-height: 20px; }
}
/* A high phone: the name stands over the board as over any other figure, in a line of its own. The highest ones have room for a larger sentence. */
@container (min-height: 760px) and (max-width: 639px) {
  .lesson-room { --head: 96px; --words: 212px; }
  .lesson-top { grid-template-rows: 44px auto; padding: 0 16px 16px; }
  .lesson-top > h1 { grid-row: 2; font-size: 28px; line-height: 36px; letter-spacing: -0.02em; white-space: normal; text-wrap: balance; }
  .lesson-words { gap: 12px; padding-top: 24px; }
}
@container (min-height: 826px) and (min-width: 390px) and (max-width: 639px) {
  .lesson-room { --head: 104px; --words: 268px; }
  .lesson-top { padding-bottom: 24px; }
  .lesson-words { gap: 16px; }
  .lesson-sentence { font-size: 20px; line-height: 28px; }
}
/* An upright tablet, or half a window of a desktop: head, board, words and acts have one width. Here and in the wide layouts it is one that
   leaves the board nothing over: nine whole cells and 14px of lines. So all edges meet. */
@container (min-width: 640px) and (max-aspect-ratio: 1 / 1) {
  .lesson-room { --head: 72px; --words: 176px; --fits: min(100cqw - 64px, 100cqh - var(--head) - var(--words) - var(--act) - 48px, 766px); --side: var(--snapped); --wide: var(--side); align-content: center; grid-template-rows: auto auto minmax(var(--words), auto) auto; }
  .lesson-room > * { width: var(--wide); }
  .lesson-top { min-height: 64px; margin-bottom: 8px; }
  .lesson-top > h1 { font-size: 28px; line-height: 36px; letter-spacing: -0.02em; white-space: normal; text-wrap: balance; }
  .lesson-back { top: 10px; padding-left: 0; }
  .lesson-words { gap: 16px; padding: 24px 0 0; }
}
/* In a low one the board is so small that a sentence in its width would need up to eight lines. There all but the board is as wide as the window allows, up to 62 signs. */
@container (min-width: 640px) and (max-aspect-ratio: 1 / 1) and (max-height: 839px) { .lesson-room { --wide: min(100cqw - 64px, 596px); } }
/* And from 576px on four lines of a larger sentence say everything. */
@container (min-width: 650px) and (max-aspect-ratio: 1 / 1) and (min-height: 962px) {
  .lesson-room { --words: 192px; }
  .lesson-sentence { font-size: 20px; line-height: 28px; }
}
/* Every window that is wider than high: name and words beside the board, and the acts under them on the line where the board ends. That is
   not the foot of the window, so they leave no room for the bar of a phone. */
@container (min-width: 560px) and (min-aspect-ratio: 1001 / 1000) {
  .lesson-room { --act: 56px; --bar: 0px; --fits: calc(100cqh - 24px); --side: var(--snapped); grid-template: auto minmax(auto, 1fr) auto / var(--side) minmax(0, 1fr); align-content: center; column-gap: 24px; min-height: var(--side); margin-block: auto; flex: none; padding-inline: max(16px, var(--free)); }
  .lesson-room > * { grid-column: 2; }
  .lesson-room > .lesson-board { grid-area: 1 / 1 / -1 / 2; }
  .lesson-top { display: flex; padding: 0; }
  .lesson-back { position: static; flex: none; min-width: 44px; padding: 0; }
  .lesson-top > h1 { text-align: left; white-space: normal; text-wrap: balance; }
  .lesson-words { padding: 8px 0 0; text-align: left; }
  .lesson-sentence { text-wrap: wrap; }
  .lesson-steps { justify-content: flex-start; }
}
@container (min-width: 560px) and (max-height: 339px) { .lesson-room { --act: 48px; } }
/* Wide: the board on the axis. The name stands left, large, as on the ring of the lessons, and begins on the margin of the instrument. */
@container (min-width: 900px) and (min-aspect-ratio: 115 / 100) {
  .lesson-room { --act: 64px; --margin: max(var(--ag-margin), var(--free)); --fits: min(100cqh - 48px, 100cqw - 2 * var(--margin) - 432px, 820px); --side: var(--snapped); grid-template: auto minmax(auto, 1fr) auto / minmax(0, 320px) var(--side) minmax(0, 320px); justify-content: center; column-gap: 32px; padding-inline: var(--margin); }
  .lesson-room > .lesson-board { grid-area: 1 / 2 / -1 / 3; }
  .lesson-room > .lesson-top { container: lesson-top / inline-size; grid-area: 1 / 1 / -1 / 2; align-self: start; display: grid; justify-items: start; gap: 8px; margin-top: -12px; }
  .lesson-back > span { display: inline; }
  .lesson-top > h1 { font-size: min(28px, 100cqi / var(--widest)); line-height: 1.08; letter-spacing: -0.02em; }
  .lesson-top > p { display: grid; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
  .lesson-top > p > b { font-weight: 600; }
  .lesson-top > p > span { color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
  .lesson-room > :is(.lesson-words, .lesson-acts) { grid-column: 3; }
  .lesson-words { grid-row: 2; justify-content: flex-end; gap: 16px; padding: 0 0 24px; }
  .lesson-sentence { font-size: 16px; line-height: 24px; }
  .lesson-room > .lesson-acts { grid-row: 3; grid-template-columns: minmax(0, 1fr); }
  .lesson-acts > .ink-button:first-child { --high: 48px; }
}
/* From here on there is room for the line more that this can need in Safari, and no word stands alone in the last one. */
@container (min-width: 1000px) and (min-aspect-ratio: 115 / 100) { .lesson-sentence { text-wrap: pretty; } }
@container lesson-top (min-width: 300px) { .lesson-top > h1 { font-size: 42px; } }
/* What is told by colour alone would vanish in forced colours. */
@media (forced-colors: active) { .lesson-steps > i { border: 1px solid GrayText; } .lesson-steps > i[data-on] { border: 2px solid CanvasText; } }
</style>
