<template>
  <main class="screen months">
    <h1 class="sr-only">{{ listed(t('days.archive'), monthInWords(month)) }}</h1>
    <!-- The instrument of the days with the months as its marks: each is as long as the share of its days that were played. So one certain day of last year is a turn and a press on its square away. -->
    <Instrument :marks="marks" :at="at" :name="monthInWords(month)" :big="String(Number(month.slice(5)))" :shares="[shareOf(month)]" :left="open ? [String(done), t('days.of', { n: open })] : ['', '']" :right="[String(played), playedWord]"
      :hub="hub" :score="{ value: String(played), name: playedWord, small: '' }" :label="t('days.archive')" :spoken="spoken" ends @turn="turned = $event" @settle="seen = $event" @press="press">
      <template #figure><MonthFigure :month="settled" /></template>
    </Instrument>
  </main>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { listed, t } from '../../i18n/index.ts'
import { cameBack, go } from '../app/router.ts'
import { session } from '../app/session.ts'
import Instrument, { type HubWords } from '../instrument/Instrument.vue'
import type { RingMark } from '../instrument/ring.ts'
import { daysOf, monthInWords, monthOf, monthsOf } from '../level/days.ts'
import MonthFigure from '../level/MonthFigure.vue'
import { useRingKeys } from '../level/ringKeys.ts'
import { isOpenDay, lastSeen } from '../level/rung.ts'

const props = defineProps<{ month?: string }>()
const months = computed(() => monthsOf(session.archive.first, session.archive.last))
/** The days of a month that can be played, and those that he has played. */
const openIn = (month: string): string[] => daysOf(month).filter(isOpenDay), doneIn = (month: string): string[] => openIn(month).filter(date => session.archive.played.has(date))
const shareOf = (month: string): number => doneIn(month).length / Math.max(1, openIn(month).length)
/** A month of which every day was played has a short line over its mark, as a board without help has. */
const marks = computed<RingMark[]>(() => months.value.map(month => { const share = shareOf(month); return { id: month, group: Number(month.slice(0, 4)), length: share, state: !openIn(month).length ? 'locked' : share === 1 ? 'clean' : share ? 'done' : 'open' } }))

/** On the way back the needle stands on the month of the day that he looked at last. */
const start = cameBack() && lastSeen.day ? monthOf(lastSeen.day) : props.month ?? '', turned = ref<number | null>(months.value.includes(start) ? months.value.indexOf(start) : null)
const at = computed(() => turned.value ?? months.value.indexOf(monthOf(session.archive.last))), month = computed(() => months.value[at.value]!)
const open = computed(() => openIn(month.value).length), done = computed(() => doneIn(month.value).length), played = computed(() => session.totals.daily), playedWord = computed(() => t('days.played', { n: played.value }))
const spoken = computed(() => listed(monthInWords(month.value), open.value ? t('days.spoken', { n: done.value, all: open.value }) : t('days.none')))

/** The month of the figure and of the hub. While the ring turns, it is still the one before. */
const seen = ref(at.value), settled = computed(() => months.value[seen.value]!)
const hub = computed((): HubWords => {
  const left = openIn(settled.value).length - doneIn(settled.value).length
  if (!openIn(settled.value).length) return { word: t(settled.value < monthOf(session.archive.first) ? 'days.none' : 'hub.closed'), line: '', off: true }
  return { word: t('days.open'), line: left ? t('days.toPlay', { n: left }) : t('days.full') }
})
/** A month opens on the day of the calendar that was pressed, else on the last one that was not played yet. */
function press(event?: MouseEvent): void {
  const { last, played } = session.archive, pressed = (event?.target as Element | undefined)?.closest<SVGElement>('[data-day]')?.dataset.day
  const day = pressed ?? openIn(month.value).findLast(date => !played.has(date)) ?? (month.value === monthOf(last) ? last : month.value)
  go(day === last ? '/daily' : `/daily/${day}`)
}
/** As on the ring of the days. */
useRingKeys({}, { t: () => go('/daily'), l: () => go(session.archive.unplayed ? `/daily/${session.archive.unplayed}` : '/daily') })
</script>
<style>
/* The hub reaches under the lower edge. The box must not scroll there when the hub gets the focus. */
.months > .instrument { overflow: clip; }
/* The days are pressed with a thumb: each is as wide as that, or as the window allows. */
.months .instrument-figure { width: max(var(--figure), min(7 * 44px, 100vw - 32px)); }
</style>
