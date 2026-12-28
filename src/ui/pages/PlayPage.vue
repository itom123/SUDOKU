<template>
  <GameTable v-if="board" :givens="board.givens" :slot="stage" :effort="board.effort" :tier="board.tier" />
  <Halt v-else-if="halt" :name="halt.name" :word="halt.word" :href="halt.href" @press="load"><Gauge v-if="day" :value="halt.big" :shares="[workOn(stage).share]" /><template v-else>{{ halt.big }}</template></Halt>
  <OnItsWay v-else :name="day ? listed(dayNamed(day.date), t('days.level', { n: day.rung })) : stage" />
</template>
<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { stageOf, type BoardFile } from '../../data/boards.ts'
import { dayOf, placeOf } from '../../game/campaign.ts'
import { boardOf } from '../../game/daily.ts'
import { dayAfter } from '../../game/records.ts'
import { listed, t } from '../../i18n/index.ts'
import Halt from '../app/Halt.vue'
import { offline } from '../app/offline.ts'
import OnItsWay from '../app/OnItsWay.vue'
import { session, stateOf } from '../app/session.ts'
import { useAgain } from '../level/again.ts'
import { dayNamed, minutesLeft, spanInWords, today } from '../level/days.ts'
import '../level/passage.ts' // the page of the level has to know from which board the player comes, also when it is loaded only then
import { isOpenDay, lastSeen } from '../level/rung.ts'
import { wayTo, workOn } from '../level/stage.ts'
import Gauge from '../micro/Gauge.vue'
import GameTable from '../play/GameTable.vue'

defineOptions({ parts: ['figure'] })
const props = defineProps<{ stage: string }>()
const place = placeOf(props.stage), day = dayOf(props.stage)
const board = shallowRef<BoardFile | null>(null), failed = ref(false)
// The way back to the days leads to this one.
if (day) lastSeen.day = day.date

/** A closed board says how it is opened. Once it is on the table it stays there, whatever another device does. */
const closed = computed(() => (place ? stateOf(props.stage) === 'locked' : !day || !isOpenDay(day.date)))
/** While it tries once more, the page goes on saying what is wrong. */
async function load(): Promise<void> {
  if (closed.value) return
  if (place) { board.value = stageOf(props.stage) ?? null; return }
  try { board.value = await boardOf(props.stage); failed.value = false } catch { failed.value = true }
}
void load()
watch(closed, now => { if (!now && !board.value) void load() })
useAgain(() => failed.value, load)

const halt = computed(() => {
  const big = day ? String(Number(day.date.slice(8))) : '0'
  if (failed.value) return { big, name: t(offline.value ? 'play.offline' : 'play.loadFailed'), word: t('retry') }
  if (!closed.value) return null
  if (!place) {
    const name = !day || day.date < session.archive.first ? t('play.noDay') : day.date === dayAfter(today.value) ? t('play.opensIn', { time: spanInWords(minutesLeft.value) }) : t('play.opens', { day: dayNamed(day.date) })
    return { big, name, word: t('play.toDay'), href: '/daily' }
  }
  const { words, first } = wayTo(place)
  return { big: props.stage, name: words, word: t(session.games.has(first) ? 'level.goOn' : 'level.start', { id: first }), href: `/play/${first}` }
})
</script>
