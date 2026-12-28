<template>
  <!-- The players as tapes under one scale. They are printed once, when the player comes. In another view everybody stands in his place at once, with rank, name and
       score: only the tapes rise, and one's own row slides to its new place. Whoever is overtaken while the player looks goes to his new place as well. -->
  <div class="ranking-scale"><Scale v-if="grid" :grid="grid" :day="Boolean(day)" :par="lone ? lines[0]!.asked.par : undefined" :stiff="stiff" /><i v-if="coming" class="ranking-coming ink-coming" aria-hidden="true" /></div>
  <TransitionGroup ref="group" tag="ol" class="ranking-list" :css="false" :move-class="stiff || comes === 'rise' ? 'ranking-still' : 'ink-travel'" :aria-label="t('rank.title')" :aria-busy="coming" :style="{ '--ranks': ranks, '--scores': scores, '--own': `${own}px` }" @keydown="walk" @scroll.passive="scrolls">
    <li v-for="(line, i) in drawn" :key="line.key" :data-me="(line.row?.me && !line.bare) || undefined" :style="{ '--wait': Math.min(i, 12) / 12, height: `${rowOf(line)}px` }">
      <component :is="line.href ? 'a' : 'div'" class="ranking-row" :class="{ 'ink-press': line.href }" :data-lone="line.lone || undefined" :href="line.href" :aria-label="line.href && line.spoken" :aria-hidden="!line.row || undefined">
        <Row :row="line.row" :rank="line.rank" :rung="line.rung" :asked="line.asked" :plays="line.plays" :lone="line.lone" :bare="line.bare" :day="day" :grid="grid" :long="long" :height="heightOf(line)" :comes="comes" :stiff="stiff" :near="i < near" />
      </component>
      <p v-if="line.bare && notes.length" class="ranking-note"><Sentence v-for="note in notes" :key="note" :text="note" /></p>
    </li>
  </TransitionGroup>
</template>
<script lang="ts">
import type { RankRow } from '../../net/ranking.ts'
import type { Asked } from './boards.ts'

export interface Line {
  key: string
  rank: string
  /** Missing where nothing is known of the player. */
  row?: RankRow
  /** On a day: how hard his board is, and what it asks for. Before he has played it is the one that the game has for him. */
  rung?: number
  asked: Asked
  /** The first in the ranking: his tape is twice as high. */
  lead?: boolean
  /** Where the row leads to, and its words for a screen reader. */
  href?: string
  spoken?: string
  /** The player has no run yet, and the row leads to the board. */
  plays?: boolean
  /** Nobody else stands in this ranking: the row has the whole list, and its tape is the picture of the page. `bare`: it has no place in a ranking, and its words stand in the reading alone. */
  lone?: boolean
  bare?: boolean
}
/** Over the picture of a ranking without anybody so much stays free. */
const HEAD = 24
/** So many rows are added in one frame. */
const STEP = 8
</script>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { LEVEL_COUNT, placeOf } from '../../game/campaign.ts'
import { t } from '../../i18n/index.ts'
import { still, timeOf } from '../motion/still.ts'
import { useOnce } from '../motion/useOnce.ts'
import Sentence from '../parts/Sentence.vue'
import { marksIn } from './bend.ts'
import { travel, type Coming } from './moves.ts'
import Row from './Row.vue'
import Scale from './Scale.vue'
import { WORDS, fitRows, gridFor, layTape, reachedBy, type Fit, type Marks } from './tape.ts'
import { dateIn, recall, remember, type View } from './view.ts'
import { howOf, number } from './words.ts'

const props = defineProps<{
  lines: readonly Line[]
  /** What is counted. With another view the list begins at its top again. */
  view: View
  /** What was asked for is not here yet. */
  coming: boolean
  /** Why nobody stands here. */
  notes: readonly string[]
}>()
const group = useTemplateRef<{ $el: HTMLElement }>('group'), list = computed(() => group.value?.$el)
const day = computed(() => (dateIn(props.view) ? props.view : undefined)), lone = computed(() => Boolean(props.lines[0]?.lone)), rows = computed(() => props.lines.flatMap(line => line.row ?? []))
/**
 * The rows that can be seen stand at once. The others follow a few in each frame, when nothing moves any more, or as soon as the player scrolls: a hundred
 * tapes are too much for one frame of a slow phone.
 */
const count = ref(0), drawn = computed(() => props.lines.filter((line, i) => i < Math.max(count.value, near.value) || line.row?.me))
let wait = 0, frame = 0
const hurry = (): void => { clearTimeout(wait); cancelAnimationFrame(frame); if (count.value < props.lines.length) { count.value += STEP; frame = requestAnimationFrame(hurry) } }
watch(() => [props.view, props.lines.length > 0], () => { clearTimeout(wait); cancelAnimationFrame(frame); count.value = 0; wait = window.setTimeout(hurry, timeOf('grow') + timeOf('spread')) }, { immediate: true, flush: 'sync' })
function scrolls(): void { if (list.value!.scrollTop > 0 && count.value < props.lines.length) hurry() }
onBeforeUnmount(() => { clearTimeout(wait); cancelAnimationFrame(frame) })
/** The widest rank and the highest score, in signs, and the longest line about somebody's play: the columns of every row are made for them. A usual score leaves them as they are. */
const ranks = computed(() => Math.max(2, ...props.lines.map(line => line.rank.length))), scores = computed(() => Math.max(day.value ? 5 : 7, ...rows.value.map(row => number(row.score).length)))
const long = computed(() => rows.value.map(row => howOf(row, Boolean(day.value))).reduce((longest, one) => (one.length > longest.length ? one : longest), ''))

/* ----- the room, in pixels of the page */
const room = shallowRef<{ width: number; height: number; dpr: number } | null>(null), high = computed(() => room.value?.height ?? 0)
/** The window has another size: then nothing travels, and everything stands in its new place at once. */
const stiff = ref(false)
function measure() {
  const { clientWidth: width, clientHeight: height } = list.value!, dpr = devicePixelRatio
  if (!width || (room.value?.width === width && room.value.height === height && room.value.dpr === dpr)) return // a card is open, or nothing has changed
  stiff.value = true
  room.value = { width, height, dpr }
  void nextTick(() => { stiff.value = false })
}
let watcher: ResizeObserver | undefined, density: MediaQueryList | undefined
/** A window that is moved to another screen keeps its size and has other pixels. */
function follow() {
  density?.removeEventListener('change', follow)
  density = matchMedia(`(resolution: ${devicePixelRatio}dppx)`)
  density.addEventListener('change', follow)
  measure()
}
onMounted(() => { watcher = new ResizeObserver(measure); watcher.observe(list.value!); follow() })
onBeforeUnmount(() => { watcher?.disconnect(); density?.removeEventListener('change', follow) })
const fit = computed((): Fit => (room.value ? fitRows(high.value, room.value.width > 700 && innerHeight > 700 ? 44 : 32, room.value.dpr, props.lines.length) : { row: 72, tape: 32, lead: 64 }))
/** So many rows are in sight. */
const near = computed(() => Math.ceil(high.value / fit.value.row) + 1)
const heightOf = (line: Line): number => (line.lone ? high.value - (line.bare ? HEAD : WORDS) : line.lead ? fit.value.lead : fit.value.tape)
const rowOf = (line: Line): number => (line.lone ? high.value : line.lead ? fit.value.row - fit.value.tape + fit.value.lead : fit.value.row)
/** So much of the list is covered by one's own row when it waits at an edge. */
const own = computed(() => { const line = props.lines.find(line => line.row?.me); return line && !line.lone ? rowOf(line) : 0 })
/** The furthest level that somebody in this list has reached. While nothing is known it is that of the last time, so that the scale stands still. */
const reached = ref(Math.min(LEVEL_COUNT, Number(recall('reached')) || LEVEL_COUNT))
watch(rows, now => {
  if (day.value || lone.value || !now.length) return
  reached.value = Math.max(reachedBy(now.map(row => row.tape)), ...now.map(row => (row.now && placeOf(row.now.stage)?.level) || 1))
  remember('reached', String(reached.value))
}, { immediate: true })
const grid = computed(() => room.value && gridFor(room.value.width, room.value.dpr, lone.value ? LEVEL_COUNT : reached.value))

/* ----- how the tapes come */
const comes = shallowRef<Coming>(useOnce().value ? 'ticks' : undefined)
watch(() => props.lines.length, (now, before) => { if (now && !before) comes.value = 'ticks' })
watch(() => Boolean(drawn.value.length && grid.value) && comes.value, stands => { if (stands) comes.value = undefined }, { immediate: true, flush: 'post' })

/* ----- another view: whoever is there stands in his place at once, and his tape rises. One's own row alone sets out from where it was seen, also in the middle of its way */
const ownRow = () => list.value!.querySelector<HTMLElement>(':scope > [data-me]:not(:has(> [data-lone]))')
let seenAt: number | undefined, way: Animation | undefined
watch(() => props.view, () => { comes.value = 'rise'; seenAt = ownRow()?.getBoundingClientRect().top })
watch(() => props.view, () => {
  // The list goes back to its beginning when the new places stand, and before the way there is measured.
  way?.cancel()
  list.value!.scrollTop = 0
  const row = ownRow()
  way = row && seenAt !== undefined && !still() ? travel(row, seenAt - row.getBoundingClientRect().top) : undefined
}, { flush: 'post' })

/* ----- with a row in focus the arrows lead to its neighbours; and the way to the card of a player and back */
const links = (): HTMLElement[] => [...list.value!.querySelectorAll('a')], linkTo = (key: string) => links()[drawn.value.filter(line => line.href).findIndex(line => line.key === key)]
function walk(event: KeyboardEvent) {
  const all = links(), at = all.indexOf(document.activeElement as HTMLElement)
  const to = all[{ ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[event.key] ?? -1]
  if (at < 0 || !to) return
  event.preventDefault()
  to.focus()
}
let scrolled = 0, framed: false | undefined
defineExpose({
  /** Remembers where the list stands, and gives the tape of the player who was chosen, as it is seen in the window. A run of a day is no tape. */
  leave(key: string): Marks | null {
    const line = props.lines.find(line => line.key === key), link = linkTo(key), at = link?.querySelector('.tape')
    scrolled = list.value!.scrollTop
    framed = link?.matches(':focus-visible') ? undefined : false
    return line?.row && at && grid.value ? marksIn(at, layTape(line.row.tape, grid.value, heightOf(line)), grid.value.dpr) : null
  },
  /** The list stands where it stood, and the focus is on the row again. Its frame is for the keys: WebKit would draw it for a finger too. */
  back(key: string): void { list.value!.scrollTop = scrolled; linkTo(key)?.focus({ preventScroll: true, focusVisible: framed } as FocusOptions) },
})
</script>
<style>
/* Closer to its own lines than to the ink of the chosen field above it. */
.ranking-scale { position: relative; height: 24px; margin-top: 8px; }
/* Nothing has come after a moment: ticks run along the scale, under it, until the tapes stand there. */
.ranking-coming { --tick: var(--ag-ink) 0 1px, transparent 1px; position: absolute; z-index: 2; inset: 100% 0 auto; height: 8px; pointer-events: none; forced-color-adjust: none; background: repeating-linear-gradient(90deg, var(--tick) 8px) 0 0 / 100% 4px no-repeat, repeating-linear-gradient(90deg, var(--tick) 40px); }
.ranking-page > .ranking-list { flex: 1 1 0; min-height: 0; overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: none; }
/* Every row is a strip of paper, so that one that goes to another place passes over the others as a whole. One's own is an ink field and never leaves the list. */
.ranking-list > li { position: relative; background: var(--ag-paper); }
/* When Vue takes the class away in the middle of a journey, the journey has to end there. By default it would go on, and the next one begin beside it. */
.ranking-list > li:not(.ink-travel) { transition: none; }
.ranking-list > [data-me] { position: sticky; top: 0; bottom: 0; z-index: 1; background: var(--ag-ink); color: var(--ag-paper); }
.ranking-row { position: relative; display: block; height: 100%; outline-offset: -2px; -webkit-touch-callout: none; }
.ranking-row > svg { position: absolute; left: 0; bottom: 0; }
@media (hover: hover) {
  .ranking-row[href]:not([data-lone]):hover { background: var(--ag-hover); }
  [data-me] > .ranking-row[href]:not([data-lone]):hover { background: var(--ag-ink-hover); }
}
/* The own row is ink: its frame stands inside the field, or it would melt into the paper around. */
[data-me] > .ranking-row:focus-visible { outline-color: var(--ag-paper); outline-offset: -6px; }
/* The list scrolls so far that one's own row does not cover the one with the focus: it waits at the foot for all who stand before it, and at the top for those behind it. */
.ranking-row { scroll-margin: 0 0 var(--own); }
[data-me] ~ li > .ranking-row { scroll-margin: var(--own) 0 0; }
[data-me] > .ranking-row { scroll-margin: 0; }
.ranking-note { position: absolute; top: 16px; left: 16px; right: 16px; display: grid; pointer-events: none; font-size: 14px; line-height: 20px; font-weight: 600; }
@media (forced-colors: active) { .ranking-row { forced-color-adjust: none; color: CanvasText; } [data-me] > .ranking-row { background: Highlight; color: HighlightText; } }
</style>
