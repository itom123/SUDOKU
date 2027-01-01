<template>
  <main class="screen daily" :data-zone="zoneOf(shown.rung)">
    <h1 ref="title" class="sr-only" tabindex="-1">{{ listed(t('daily'), dayNamed(day)) }}</h1>
    <Instrument ref="ring" :marks="marks" :at="at" :name="monthInWords(month)" :big="String(at + 1)" :shares="[workOn(board.id).share]" :left="[weekdays[weekdayOf(day) - 1]!, isOpenDay(day) ? size : '']" :right="[String(played), playedWord]"
      :hub="hub" :words="weeks" :score="{ value: String(played), name: playedWord, small: '', href: archive, label: listed(played, playedWord, t('days.archive')) }" :label="listed(t('daily'), monthInWords(month))" :spoken="spoken" opens :open-label="`${at + 1}. ${t('days.archive')}`" ends :holds="HOLDS"
      @turn="turned = $event" @settle="seen = $event" @press="press" @name="go(archive)" @beyond="leaf">
      <template #figure><BoardFigure :shape="figure?.board.shape ?? RUNGS[shown.rung - 1]!.shape" :givens="figure?.board.givens ?? ''" :written="work?.written" :full="work?.share === 1" :shut="hub.off" ticks /></template>
      <!-- Under the reading of a wide window, and on a phone between the figure and the ring. -->
      <template #under>
        <RungLine v-if="isOpenDay(settled)" v-bind="shown" tall @turn="turn(settled, $event)" />
        <WayTo v-for="way in ways.filter(({ side }) => side === 'left')" :key="way.word" v-bind="way" @click="turnTo(way.date)" />
      </template>
      <template #beside><WayTo v-for="way in ways.filter(({ side }) => side === 'right')" :key="way.word" v-bind="way" @click="turnTo(way.date)" /></template>
      <button v-if="day !== last" type="button" class="daily-month" :aria-label="t('days.today')" :title="t('days.today')" data-free @click="turnTo(last)" />
      <a class="daily-played" :href="archive" :aria-label="listed(played, playedWord, t('days.archive'))" data-free />
      <RungLine v-if="isOpenDay(settled)" v-bind="shown" class="daily-rung" @turn="turn(settled, $event)" />
      <WayTo v-for="way in ways" :key="way.word" v-bind="way" class="daily-way" @click="turnTo(way.date)" />
    </Instrument>
    <KeysSheet v-if="listing" about="days" :letters="session.settings.shortcuts" @close="listing = false" />
  </main>
</template>
<script lang="ts">
/** The ring has just been turned over the end of a month with its keys: the page of the other month gives it the focus back. */
let held = false
</script>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { RUNGS, type DayBoard } from '../../data/days.ts'
import { SHAPES } from '../../engine/shape.ts'
import { boardOf } from '../../game/daily.ts'
import { listed, t, type Key } from '../../i18n/index.ts'
import { offline } from '../app/offline.ts'
import { cameBack, go, recalled } from '../app/router.ts'
import { rungFor, session, stateOf } from '../app/session.ts'
import BoardFigure from '../instrument/BoardFigure.vue'
import Instrument, { type HubWords } from '../instrument/Instrument.vue'
import type { RingMark } from '../instrument/ring.ts'
import { useAgain } from '../level/again.ts'
import { dayIn, dayInWords, dayNamed, daysOf, monthBeside, monthInWords, monthOf, weekdayOf, weekdays, weekIn } from '../level/days.ts'
import { useRingKeys } from '../level/ringKeys.ts'
import { isOpenDay, lastSeen, leftBefore, stateOfDay, useMoved, useRungs } from '../level/rung.ts'
import RungLine from '../level/RungLine.vue'
import { hubFor, timeOf, workOn } from '../level/stage.ts'
import WayTo from '../level/WayTo.vue'
import { zoneOf } from '../level/zone.ts'
import KeysSheet from '../play/KeysSheet.vue'

defineOptions({ parts: ['figure'] })
const props = defineProps<{ month?: string; day?: string }>()
/** The day of today, as far as there are boards. */
const last = computed(() => session.archive.last)
/** The page is that of one month, also when the next one begins while it is open. */
const month = props.month ?? monthOf(last.value), days = daysOf(month), archive = `/daily/months/${month}`
const { shownOn, turn } = useRungs()
/** Each mark is as long as the board of its day is hard: his own one, also while he looks at another board of that day. A day that nobody can play has a stub. */
const marks = computed<RingMark[]>(() => days.map(date => {
  if (!isOpenDay(date)) return { id: date, group: weekIn(date), length: 0, state: 'locked' }
  const { rung } = rungFor(date)
  return { id: date, group: weekIn(date), length: rung / RUNGS.length, state: stateOfDay(date), zone: zoneOf(rung) }
}))
/** Round the wide ring stand the days of each week, from the first to the last. */
const weeks = Array.from({ length: weekIn(days.at(-1)!) }, (_, i) => { const own = days.filter(day => weekIn(day) === i + 1).map(day => Number(day.slice(8))); return own.length > 1 ? `${own[0]}–${own.at(-1)}` : String(own[0]) })

/** On the way back the needle stands where the player left it, else on the day of the address or on today; in another month on its last open day. */
const start = cameBack() && monthOf(lastSeen.day) === month ? lastSeen.day : props.day ?? null
const turned = ref<number | null>(start === null ? null : days.indexOf(start))
const at = computed(() => turned.value ?? Math.max(0, days.includes(last.value) ? days.indexOf(last.value) : days.findLastIndex(isOpenDay)))
const day = computed(() => days[at.value]!)
watch(day, now => { lastSeen.day = now }, { immediate: true })
/** Who has today under the needle when midnight passes has the new day there, also in another month. Whoever looks at another day stays there. */
watch(last, (now, before) => {
  if (days[turned.value ?? days.indexOf(before)] !== before) return
  if (monthOf(now) === month) turned.value = null; else go(`/daily/${monthOf(now)}`, { replace: true })
})
const board = computed(() => shownOn(day.value)), size = computed(() => { const { n } = SHAPES[RUNGS[board.value.rung - 1]!.shape]; return `${n} × ${n}` })
const played = computed(() => session.totals.daily), playedWord = computed(() => t('days.played', { n: played.value }))
/** Why a board cannot be played: its day has not come, or there was no game yet. */
const closedOn = (date: string) => (isOpenDay(date) ? '' : date < session.archive.first ? t('days.none') : listed(t('hub.closed'), t('days.opens', { day: dayInWords(date) })))
const spoken = computed(() => listed(dayNamed(day.value), weekdays.value[weekdayOf(day.value) - 1]!, ...(closedOn(day.value) ? [closedOn(day.value)] : [t('days.level', { n: board.value.rung }), t(board.value.why), size.value, t(`state.${stateOf(board.value.id)}`), timeOf(board.value.id)])))

/** The day of the figure, of the hub and of the reading of the level. While the ring turns, it is still the one before. */
const seen = ref(at.value), settled = computed(() => days[seen.value]!), shown = computed(() => shownOn(settled.value))
/** The board itself, from the file of its day, and what he has done on it. The figure of the one before stays until it is here, but no longer than one can take it for a delay. */
interface Drawn { id: string; board: DayBoard }
const figure = shallowRef<Drawn | null>(null), work = computed(() => figure.value && workOn(figure.value.id)), trouble = ref(false), LATE = 400
/** The figure is large and black. However fast the level is changed, two pictures stand as far apart as on a ring that turns (Instrument.vue): that is less than three in a second. */
const APART = 350
let putAt = -APART, next: ReturnType<typeof setTimeout> | undefined
function put(now: Drawn | null): void {
  clearTimeout(next)
  if (now?.id === figure.value?.id) return
  const wait = putAt + APART - performance.now()
  if (wait > 0) { next = setTimeout(put, wait, now); return }
  putAt = performance.now()
  figure.value = now
}
async function draw(): Promise<void> {
  clearTimeout(next)
  const date = settled.value, { id } = shown.value, still = () => id === shown.value.id
  if (!isOpenDay(date)) { put(null); return }
  const late = setTimeout(() => { if (still()) put(null) }, LATE)
  const board = await boardOf(id).catch(() => null)
  clearTimeout(late)
  if (!still()) return
  put(board && { id, board })
  trouble.value = board === null
}
onBeforeUnmount(() => { clearTimeout(next) })

const moved = useMoved(() => settled.value === last.value && !trouble.value)
const hub = computed((): HubWords => {
  const date = settled.value
  if (!isOpenDay(date)) return date < session.archive.first ? { word: t('days.none'), line: '', off: true } : { word: t('hub.closed'), line: t('days.opens', { day: dayInWords(date) }), off: true }
  if (trouble.value) return { word: t('retry'), line: t(offline.value ? 'days.offline' : 'play.loadFailed') }
  const says = hubFor(shown.value.id)
  return date === last.value && moved.value && shown.value.why === 'days.fits' ? { ...says, line: moved.value > 0 ? t('days.up', { n: moved.value }) : t('days.down') } : says
})
watch(() => shown.value.id, () => { trouble.value = false; void draw() }, { immediate: true })
useAgain(() => trouble.value, draw)
function press(): void { if (trouble.value) void draw(); else go(`/play/${board.value.id}`) }

/** So many marks to each side can be seen on a phone, with a little less than the outermost ones. */
const SIGHT = 7
const isFar = (date: string): boolean => monthOf(date) !== month || Math.abs(days.indexOf(date) - at.value) > SIGHT
/** What the scale does not show has a way at its end: before this day the last one that he has not played, and after it today. */
interface Way { date: string; word: Key; side: 'left' | 'right' }
const ways = computed(() => {
  const now: Way = { date: last.value, word: 'days.now', side: day.value < last.value ? 'right' : 'left' }, left = day.value > last.value ? null : leftBefore(day.value)
  return [...(left ? [{ date: left, word: 'days.left', side: 'left' } satisfies Way] : []), ...(day.value === last.value ? [] : [now])].filter(({ date }) => isFar(date))
})

/** The weekday with the size, the level and a way, with the space over them. The way has its room also while there is none, so that the number stays where it is while the ring turns. */
const HOLDS = 24 + 52 + 44

function turnTo(date: string): void { if (monthOf(date) === month) turned.value = days.indexOf(date); else goTo(date === last.value && props.month ? '/daily' : `/daily/${date}`) }
/** The mark on top bears the date of today, and leads there from any other day of this page as well. As after a change of page the focus goes to the title, from where the keys of the ring work. */
const title = useTemplateRef('title')
watch(recalled, async () => {
  if (props.month) return
  turnTo(last.value)
  await nextTick()
  title.value?.focus({ preventScroll: true })
})
function goTo(path: string): void {
  held = document.activeElement?.getAttribute('role') === 'slider'
  go(path)
}
const hasBoards = (month: string): boolean => month >= monthOf(session.archive.first) && month <= monthOf(last.value)
/** Pulled over its end, the ring leads to the month beside this one, and goes on there. The first month is that of the first board, the last one is now. */
function leaf(by: 1 | -1): void {
  const next = monthBeside(month, by)
  if (hasBoards(next)) goTo(by > 0 ? `/daily/${next}-01` : `/daily/${next}`)
}

/** The same day of another month. */
function leap(by: 1 | -1): void { const next = monthBeside(month, by); if (hasBoards(next)) goTo(`/daily/${dayIn(next, day.value)}`) }
const harder = (by: 1 | -1) => (): void => { if (isOpenDay(settled.value)) turn(settled.value, by) }
const listing = ref(false)
useRingKeys({ PageUp: () => leap(-1), PageDown: () => leap(1) }, {
  '+': harder(1), '=': harder(1), '-': harder(-1), '?': () => { listing.value = true },
  t: () => turnTo(last.value), l: () => { const { unplayed } = session.archive; if (unplayed) turnTo(unplayed) }, m: () => goTo(archive),
})
const ring = useTemplateRef('ring')
onMounted(async () => { if (!held) return; held = false; await nextTick(); ring.value?.focus() })
</script>
<style>
/* The hub reaches under the lower edge. The box must not scroll there when the hub gets the focus.
   On an upright window the level is a line under the figure, 16 high with 8 over and under it, and the figure gives it the room. Its arrows lie over the corners of the ways beside the needle. */
.daily > .instrument { --figure: calc(var(--top) * 0.765 - 76px); overflow: clip; }
.daily .instrument-figure { bottom: calc(100% - var(--top) + 32px); }
.daily-rung { position: absolute; z-index: 1; top: calc(var(--top) - 38px); left: 50%; transform: translateX(-50%); }
.instrument-reading[data-wide] ~ :is(.daily-rung, .daily-way, .daily-played) { display: none; }
/* The name of the month leads to today, and the days that were played to the months. Both words stand in the reading, so these two hold none. */
.daily-month { position: absolute; top: 0; left: 50%; width: min(200px, 60vw); height: 44px; transform: translateX(-50%); }
.instrument-reading[data-wide] ~ .daily-month { top: calc(var(--foot) + 10px); left: var(--edge); width: min(var(--side), 260px); transform: none; }
.daily-played { position: absolute; top: calc(14px + var(--high) / 2); right: 8px; width: 104px; height: 44px; }
@media (min-width: 600px) { .daily-played { right: auto; left: calc(50% + var(--figure) / 2 - 8px); } }
.daily :is(.instrument-twin[data-side='right'] > span, .instrument-score > .instrument-name) { text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); text-underline-offset: 3px; }
.daily a.instrument-count::before { content: ''; position: absolute; inset: 100% 0 calc(-16px - 1.25 * var(--name)); }
/* The ways to what the scale does not show stand at its ends, beside the needle: under the line of the level, over the arc of the marks. */
.daily-way { position: absolute; top: calc(var(--top) - 6px); }
.daily-way[data-side='left'] { left: 0; }
.daily-way[data-side='right'] { right: 0; }
</style>
