<template>
  <GameTable v-if="board" :givens="board.givens" :slot="stage" :effort="board.effort" :tier="board.tier" />
  <Halt v-else-if="halt" :name="halt.name" :word="halt.word" :href="halt.href" @press="load">{{ halt.big }}</Halt>
  <main v-else class="screen"><h1 class="sr-only">{{ date ? listed(t('markDaily'), dayInWords(date)) : stage }}</h1></main>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { FIRST_DAY, dailyBoard, stageOf, type BoardFile } from '../../data/boards.ts'
import { dateOf, placeOf } from '../../game/campaign.ts'
import { listed, t } from '../../i18n/index.ts'
import Halt from '../app/Halt.vue'
import { session, stateOf } from '../app/session.ts'
import { dayInWords, today } from '../level/days.ts'
import '../level/passage.ts' // the page of the level has to know from which board the player comes, also when it is loaded only then
import { wayTo } from '../level/stage.ts'
import GameTable from '../play/GameTable.vue'

defineOptions({ parts: ['figure'] })
const props = defineProps<{ stage: string }>()
const place = placeOf(props.stage), date = dateOf(props.stage)
const board = shallowRef<BoardFile | null>(null), failed = ref(false)

/** A closed board says how it is opened. Once it is on the table it stays there, whatever another device does. */
const closed = computed(() => (place ? stateOf(props.stage) === 'locked' : date === null || date < FIRST_DAY || date > today.value))
async function load(): Promise<void> {
  failed.value = false
  if (closed.value) return
  if (place) { board.value = stageOf(props.stage) ?? null; return }
  try { board.value = await dailyBoard(date!) } catch { failed.value = true }
}
void load()
watch(closed, now => { if (!now && !board.value) void load() })

const halt = computed(() => {
  if (failed.value) return { big: String(Number(date!.slice(8))), name: t('play.loadFailed'), word: t('retry') }
  if (!closed.value) return null
  if (!place) return { big: date ? String(Number(date.slice(8))) : '0', name: date && date > today.value ? t('play.opens', { day: dayInWords(date) }) : t('play.noDay'), word: t('play.toDay'), href: '/daily' }
  const { words, first } = wayTo(place)
  return { big: props.stage, name: words, word: t(session.games.has(first) ? 'level.goOn' : 'level.start', { id: first }), href: `/play/${first}` }
})
</script>
