<template>
  <!-- The players from the first to the last. In another view everybody stands in his place at once, with rank, name and score: only the ink in the digits rises or falls, and one's
       own row slides to its new place. Whoever is overtaken while the player looks goes to his new place as well. -->
  <div class="ranking-head"><i v-if="coming" class="ranking-coming ink-coming" aria-hidden="true" /></div>
  <TransitionGroup ref="group" tag="ol" class="ranking-list" :css="false" :move-class="stiff || turns ? 'ranking-still' : 'ink-travel'" :aria-label="t('rank.title')" :aria-busy="coming" :style="{ '--ranks': ranks, '--lead': `${heights.lead}px`, '--own': `${own}px` }" @keydown="walk" @scroll.passive="scrolls">
    <li v-for="line in drawn" :key="line.key" :data-me="(line.row?.me && !line.bare) || undefined" :data-size="sizeOf(line)" :style="{ '--high': `${heights[sizeOf(line) ?? 'row']}px` }">
      <component :is="line.href ? 'a' : 'div'" class="ranking-row" :class="{ 'ink-press': line.href }" :href="line.href" :aria-label="line.href && line.spoken" :aria-hidden="!line.row || undefined">
        <Row :row="line.row" :rank="line.rank" :share="line.share" :rung="line.rung" :board="line.board" :plays="line.plays" :bare="line.bare" :next="line.next" :day="day" :room="roomOf(line)" />
      </component>
      <!-- The way to the card of the next player lies over the words that say how far it is. -->
      <a v-if="line.next && !sizeOf(line)" class="rank-to" :href="line.next.href" :aria-label="line.next.spoken" />
      <p v-if="line.bare && notes.length" class="ranking-note"><Sentence v-for="note in notes" :key="note" :text="note" /></p>
    </li>
  </TransitionGroup>
</template>
<script lang="ts">
import type { RankRow } from '../../net/ranking.ts'

export interface Line {
  key: string
  rank: string
  /** Missing where nothing is known of the player. */
  row?: RankRow
  /** Of the score of the first player, 0 to 1: so full are the digits. */
  share: number
  /** On a day: how hard his board is. Before he has played it is the one that the game has for him. */
  rung?: number
  /** The board of the campaign that waits for him. */
  board?: string
  /** Where the row leads to, and its words for a screen reader. */
  href?: string
  spoken?: string
  /** The player has no run yet, and the row leads to the board. */
  plays?: boolean
  /** In one's own row: how far it is to the next rank, and the card of the player who has it. */
  next?: { far: string; word: string; href: string; spoken: string }
  /** Nobody stands in this ranking: the words of the player stand in the reading alone, and here is room for the reason. */
  bare?: boolean
}
/** So many rows are added in one frame. */
const STEP = 8
</script>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { t } from '../../i18n/index.ts'
import { still, timeOf } from '../motion/still.ts'
import Sentence from '../parts/Sentence.vue'
import { heightsFor, LONE, type Heights } from './bar.ts'
import { travel } from './moves.ts'
import Row from './Row.vue'
import { dateIn, type View } from './view.ts'
import { number, widthOf } from './words.ts'

const props = defineProps<{
  lines: readonly Line[]
  /** What is counted. With another view the list begins at its top again. */
  view: View
  /** What was asked for is not here yet. */
  coming: boolean
  /** Others are ranked, and the first three stand out. */
  podium: boolean
  /** Why nobody stands here. */
  notes: readonly string[]
}>()
const group = useTemplateRef<{ $el: HTMLElement }>('group'), list = computed(() => group.value?.$el)
const day = computed(() => (dateIn(props.view) ? props.view : undefined))

/* ----- the room, in pixels of the page */
const room = shallowRef<{ width: number; height: number; dpr: number; wide: boolean } | null>(null)
const heights = computed((): Heights => (!props.podium ? { lead: LONE, next: LONE, row: LONE } : heightsFor(room.value?.height ?? 0, room.value ?? { dpr: 1, wide: false })))
/** The first three have a place of their own. Nothing else has: not one's own row without a rank, and nobody in a ranking without others. */
const sizeOf = ({ row }: Line): 'lead' | 'next' | undefined => (!props.podium || !row?.boards || row.rank > 3 ? undefined : row.rank === 1 ? 'lead' : 'next')
/** The window has another size: then nothing travels, and everything stands in its new place at once. */
const stiff = ref(false)
function measure() {
  const { clientWidth: width, clientHeight: height } = list.value!, dpr = devicePixelRatio, page = list.value!.closest('.ranking')!, wide = page.clientWidth >= 1.2 * page.clientHeight
  if (!width || (room.value?.width === width && room.value.height === height && room.value.dpr === dpr && room.value.wide === wide)) return // a card is open, or nothing has changed
  stiff.value = true
  room.value = { width, height, dpr, wide }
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
/** So many rows are in sight. */
const near = computed(() => Math.ceil((room.value?.height ?? 0) / heights.value.row) + 1)
/** So much of the list is covered by one's own row when it waits at an edge. */
const own = computed(() => (props.lines.some(line => line.row?.me && !line.bare && !sizeOf(line)) ? heights.value.row : 0))
/** The widest rank, in signs: the digits of every row are made for it. */
const ranks = computed(() => Math.max(2, ...props.lines.map(line => line.rank.length)))
/** What a row has free for its small line, in px: in the half or the quarter of the second and third, and in one's own row beside the score and the way to the next rank. */
function roomOf(line: Line): number | undefined {
  const at = room.value, size = sizeOf(line), { lead, next } = heights.value
  if (!at || size === 'lead' || (!size && (!line.next || at.width >= 880))) return undefined
  return size ? at.width * (at.wide ? 0.25 : 0.5) - 40 - 0.5 * 0.82 * next : at.width - 64 - Math.max(56, 0.46 * lead) - Math.max(widthOf(`${line.next!.far} ${line.next!.word}`), 12 * number(line.row!.score).length)
}

/** The rows that can be seen stand at once. The others follow a few in each frame, when nothing moves any more, or as soon as the player scrolls: a hundred are too much for one frame of a slow phone. */
const count = ref(0), drawn = computed(() => props.lines.filter((line, i) => i < Math.max(count.value, near.value) || line.row?.me))
let wait = 0, frame = 0
const hurry = (): void => { clearTimeout(wait); cancelAnimationFrame(frame); if (count.value < props.lines.length) { count.value += STEP; frame = requestAnimationFrame(hurry) } }
watch(() => [props.view, props.lines.length > 0], () => { clearTimeout(wait); cancelAnimationFrame(frame); count.value = 0; wait = window.setTimeout(hurry, timeOf('grow') + timeOf('spread')) }, { immediate: true, flush: 'sync' })
function scrolls(): void { if (list.value!.scrollTop > 0 && count.value < props.lines.length) hurry() }
onBeforeUnmount(() => { clearTimeout(wait); cancelAnimationFrame(frame) })

/* ----- another view: whoever is there stands in his place at once. One's own row alone sets out from where it was seen, also in the middle of its way */
const ownRow = () => list.value!.querySelector<HTMLElement>(':scope > [data-me]'), turns = ref(false)
let seenAt: number | undefined, way: Animation | undefined
watch(() => props.view, () => { turns.value = true; seenAt = ownRow()?.getBoundingClientRect().top })
watch(turns, now => { if (now) turns.value = false }, { flush: 'post' })
watch(() => props.view, () => {
  // The list goes back to its beginning when the new places stand, and before the way there is measured.
  way?.cancel()
  list.value!.scrollTop = 0
  const row = ownRow()
  way = row && seenAt !== undefined && !still() ? travel(row, seenAt - row.getBoundingClientRect().top) : undefined
}, { flush: 'post' })

/* ----- with a row in focus the arrows lead to its neighbours; and the way to the card of a player and back */
const links = (): HTMLElement[] => [...list.value!.querySelectorAll<HTMLElement>('a.ranking-row')], linkTo = (key: string) => links()[drawn.value.filter(line => line.href).findIndex(line => line.key === key)]
function walk(event: KeyboardEvent) {
  const all = links(), at = all.indexOf(document.activeElement as HTMLElement)
  const to = all[{ ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[event.key] ?? -1]
  if (at < 0 || !to) return
  event.preventDefault()
  to.focus()
}
let scrolled = 0, framed: false | undefined
defineExpose({
  /** Remembers where the list stands, and whether the player has come with the keys. */
  leave(key: string): void {
    scrolled = list.value!.scrollTop
    framed = linkTo(key)?.matches(':focus-visible') ? undefined : false
  },
  /** The list stands where it stood, and the focus is on the row again. Its frame is for the keys: WebKit would draw it for a finger too. */
  back(key: string): void { list.value!.scrollTop = scrolled; linkTo(key)?.focus({ preventScroll: true, focusVisible: framed } as FocusOptions) },
})
</script>
<style>
.ranking-head { position: relative; height: 0; margin-top: 8px; }
/* Nothing has come after a moment: ticks run along the head of the list until the players stand there. */
.ranking-coming { --tick: var(--ag-ink) 0 1px, transparent 1px; position: absolute; z-index: 2; inset: 100% 0 auto; height: 8px; pointer-events: none; forced-color-adjust: none; background: repeating-linear-gradient(90deg, var(--tick) 8px) 0 0 / 100% 4px no-repeat, repeating-linear-gradient(90deg, var(--tick) 40px); }
.ranking-page > .ranking-list { flex: 1 1 0; display: flex; flex-wrap: wrap; align-content: flex-start; min-height: 0; overflow: hidden auto; scrollbar-width: none; }
/* Before the first answer it is no more than an empty place. */
.ranking-list:empty { visibility: hidden; }
/* Every row is a strip of paper, so that one that goes to another place passes over the others as a whole. One's own is an ink field and never leaves the list. */
.ranking-list > li { container: rank / inline-size; position: relative; flex: 0 0 100%; height: var(--high); background: var(--ag-paper); }
/* The second and the third stand beside each other, and on a wide window beside the first. Where one of them is missing, the other has the room. */
.ranking-list > [data-size='next'] { flex: 1 0 50%; }
@container (min-aspect-ratio: 6 / 5) { .ranking-list > [data-size='lead'] { flex: 1 0 50%; } .ranking-list > [data-size='next'] { flex: 1 0 25%; } }
/* When Vue takes the class away in the middle of a journey, the journey has to end there. By default it would go on, and the next one begin beside it. */
.ranking-list > li:not(.ink-travel) { transition: none; }
.ranking-list > [data-me] { position: sticky; top: 0; bottom: 0; z-index: 1; --vessel: var(--ag-paper); background: var(--ag-ink); color: var(--ag-paper); }
/* Among the first three it stays in its place: it is half a line, and would cover its neighbours. */
.ranking-list > [data-me][data-size] { position: relative; }
/* As wide as its words at most are, and as high as the row. */
.rank-to { position: absolute; inset: 0 0 0 auto; width: 144px; outline-offset: -6px; }
.rank-to:focus-visible { outline-color: var(--ag-paper); }
.ranking-row { position: relative; display: block; height: 100%; outline-offset: -2px; }
@media (hover: hover) {
  .ranking-row[href]:hover { background: var(--ag-hover); }
  [data-me] > .ranking-row[href]:hover { background: var(--ag-ink-hover); }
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
