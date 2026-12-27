<template>
  <main class="screen daily" :data-zone="zoneOf(tierOf(day))">
    <h1 class="sr-only">{{ listed(t('daily'), dayInWords(day)) }}</h1>
    <Instrument ref="ring" :marks="marks" :at="at" :name="monthInWords(month)" :big="String(at + 1)" :shares="[workOn(dailyId(day)).share]" :left="[weekday, rank]" :right="[String(session.totals.daily), played]"
      :hub="hub" :words="weeks" :score="{ value: String(session.totals.daily), name: played, small: '' }" :label="listed(t('daily'), monthInWords(month))" :spoken="spoken" :opens="day !== today" :open-label="`${at + 1}. ${t('days.today')}`" ends
      @turn="turned = $event" @settle="seen = $event" @press="go(`/play/${dailyId(day)}`)" @name="toToday" @beyond="leaf">
      <template #figure><BoardFigure :shape="shape" :givens="board?.givens ?? ''" :written="work.written" :full="work.share === 1" :shut="hub.off" ticks /></template>
    </Instrument>
  </main>
</template>
<script lang="ts">
/** The ring has just been turned over the end of a month with its keys: the page of the other month gives it the focus back. */
let held = false
</script>
<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { FIRST_DAY, dailyBoard, type BoardFile } from '../../data/boards.ts'
import { levelText } from '../../data/levels.ts'
import type { ShapeKey } from '../../engine/shape.ts'
import { dailyId } from '../../game/campaign.ts'
import { listed, pick, t } from '../../i18n/index.ts'
import { go } from '../app/router.ts'
import { session, stateOf } from '../app/session.ts'
import BoardFigure from '../instrument/BoardFigure.vue'
import Instrument, { type HubWords } from '../instrument/Instrument.vue'
import type { RingMark } from '../instrument/ring.ts'
import { dayInWords, daysOf, monthBeside, monthInWords, monthOf, strengthOf, tierOf, today, weekdays, weekIn } from '../level/days.ts'
import { hubFor, timeOf, workOn } from '../level/stage.ts'
import { zoneOf } from '../level/zone.ts'

defineOptions({ parts: ['figure'] })
const props = defineProps<{ month?: string }>()
const month = computed(() => props.month ?? monthOf(today.value)), days = computed(() => daysOf(month.value))
const isOpen = (day: string) => day >= FIRST_DAY && day <= today.value
const marks = computed<RingMark[]>(() => days.value.map(day => ({ id: dailyId(day), group: weekIn(day), length: strengthOf(day) / 7, state: isOpen(day) ? stateOf(dailyId(day)) : 'locked', zone: zoneOf(tierOf(day)) })))
/** Round the wide ring stand the days of each week, from the first to the last. */
const weeks = computed(() => Array.from({ length: weekIn(days.value.at(-1)!) }, (_, i) => { const own = days.value.filter(day => weekIn(day) === i + 1).map(day => Number(day.slice(8))); return own.length > 1 ? `${own[0]}–${own.at(-1)}` : String(own[0]) }))

/** The needle stands on today; in another month on its last open day. */
const turned = ref<number | null>(null)
const at = computed(() => turned.value ?? Math.max(0, days.value.includes(today.value) ? days.value.indexOf(today.value) : days.value.findLastIndex(isOpen)))
const day = computed(() => days.value[at.value]!)
/** How hard its board is, in the words that the levels have for it. */
const weekday = computed(() => weekdays.value[strengthOf(day.value) - 1]!), rank = computed(() => pick(levelText(tierOf(day.value)).rank))
const played = computed(() => t('days.played', { n: session.totals.daily }))
/** Why a board cannot be played: its day has not come, or there was no game yet. */
const closedOn = (day: string) => (isOpen(day) ? '' : day < FIRST_DAY ? t('days.none') : listed(t('hub.closed'), t('days.opens', { day: dayInWords(day) })))
const spoken = computed(() => listed(dayInWords(day.value), weekday.value, rank.value, closedOn(day.value) || t(`state.${stateOf(dailyId(day.value))}`), timeOf(dailyId(day.value))))

/** The day of the figure and of the hub. While the ring turns, it is still the one before. */
const seen = ref(at.value), shown = computed(() => days.value[seen.value]!), work = computed(() => workOn(dailyId(shown.value)))
const hub = computed((): HubWords => {
  if (isOpen(shown.value)) return hubFor(dailyId(shown.value))
  return shown.value < FIRST_DAY ? { word: t('days.none'), line: '', off: true } : { word: t('hub.closed'), line: t('days.opens', { day: dayInWords(shown.value) }), off: true }
})
const board = shallowRef<BoardFile | null>(null)
watch(shown, async now => { const found = await dailyBoard(now).catch(() => null); if (now === shown.value) board.value = found }, { immediate: true })
const shape = computed(() => String(Math.sqrt(board.value?.givens.length ?? 81)) as ShapeKey)

function toToday(): void { if (month.value === monthOf(today.value)) turned.value = days.value.indexOf(today.value); else go('/daily') }
/** Pulled over its end, the ring leads to the month beside this one. The first month is that of the first board, the last one is now. */
function leaf(by: 1 | -1): void {
  const next = monthBeside(month.value, by)
  if (next < monthOf(FIRST_DAY) || next > monthOf(today.value)) return
  held = document.activeElement?.getAttribute('role') === 'slider'
  go(next === monthOf(today.value) ? '/daily' : `/daily/${next}`)
}
const ring = useTemplateRef('ring')
onMounted(async () => { if (!held) return; held = false; await nextTick(); ring.value?.focus() })
</script>
<style>
/* The hub reaches under the lower edge. The box must not scroll there when the hub gets the focus. */
.daily > .instrument { overflow: clip; }
</style>
