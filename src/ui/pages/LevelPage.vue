<template>
  <main class="screen level" :data-zone="zoneOf(level)">
    <nav class="level-line" :aria-label="t('level.beside')">
      <a class="ink-press" :href="`/level/${levelBeside(level, -1)}`"><Icon class="ink-go" data-to="back" name="chevronLeft" :size="20" flush="left" /><span>{{ pick(levelText(levelBeside(level, -1)).name) }}</span></a>
      <a class="level-home ink-press" href="/" :aria-label="t('toHome')" :title="t('toHome')"><AgMark :size="46" decorative /></a>
      <a class="ink-press" :href="`/level/${levelBeside(level, 1)}`"><span>{{ pick(levelText(levelBeside(level, 1)).name) }}</span><Icon class="ink-go" name="chevronRight" :size="20" flush="right" /></a>
    </nav>
    <!-- The head hangs on the columns of the wall and is equally high in all twelve levels; everything in it hangs from its top or stands on its foot. So whoever walks through the levels sees only what changes. -->
    <header ref="head" class="level-head" :data-two="level > 9 || undefined">
      <strong class="level-number ink-big" data-edge="left" :style="bearings(String(level))" aria-hidden="true"><Gauge :value="String(level)" :shares="[levelShare(level)]" travels /></strong>
      <div class="level-title">
        <h1><span class="sr-only">{{ listed(t('level.name', { n: level }), pick(text.name)) }}</span><span class="level-name" data-part="name" :data-beside="passage.beside || undefined" aria-hidden="true">{{ pick(text.name) }}</span></h1>
        <p><span class="level-rank"><b>{{ pick(text.rank) }}</b><span>{{ size }} × {{ size }}</span></span><strong>{{ finishedIn(session.records, level) }} / {{ stages.length }}</strong></p>
      </div>
      <a class="level-chapter ink-press" :href="`/history#level-${level}`">
        <span class="level-plate"><SmallPlate :level="level" :room="room.plate" /></span>
        <span class="level-words"><b class="ink-line">{{ listed(pick(text.place), pick(text.year)) }}</b><span>{{ words }}</span></span>
      </a>
    </header>
    <ol class="level-wall" :data-arrive="arriving || undefined"><li v-for="(stage, i) in stages" :key="stage.id" :style="{ '--wait': inOrder(i, stages.length).toFixed(3) }"><WallBoard :stage="stage" :arrives="stage.id !== brought" :goes="stage.id === passage.figure" @click="stateOf(stage.id) === 'locked' && (asked = stage)" /></li></ol>
    <nav class="level-foot" :aria-label="t('level.asks')" :style="{ '--count': asks.length + 1 }"><a class="ink-press" href="/lessons" :aria-label="t('lessonAll')" :title="t('lessonAll')"><LessonMark :size="20" /></a><a v-for="id in asks" :key="id" class="ink-press" :href="`/lessons/${id}`"><span class="ink-line">{{ t(`technique.${id}`) }}</span></a></nav>
    <Sheet v-if="asked" :title="asked.id" @close="asked = null">
      <p class="sheet-text">{{ way.words }}</p>
      <template #foot><div class="sheet-foot"><button type="button" @click="asked = null">{{ t('cancel') }}</button><button type="button" data-ink @click="go(`/play/${way.first}`)">{{ t(stateOf(way.first) === 'started' ? 'level.goOn' : 'level.start', { id: way.first }) }}</button></div></template>
    </Sheet>
  </main>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { STAGES } from '../../data/boards.ts'
import { levelText } from '../../data/levels.ts'
import { SHAPES } from '../../engine/shape.ts'
import { finishedIn } from '../../game/campaign.ts'
import { listed, pick, t } from '../../i18n/index.ts'
import Sheet from '../account/Sheet.vue'
import { go } from '../app/router.ts'
import { session, stateOf } from '../app/session.ts'
import AgMark from '../brand/AgMark.vue'
import LessonMark from '../learn/LessonMark.vue'
import { asksFor } from '../level/asks.ts'
import { opening } from '../level/lines.ts'
import { LEVEL_PARTS, usePassage } from '../level/passage.ts'
import SmallPlate from '../level/SmallPlate.vue'
import { levelBeside, levelShare, wayTo } from '../level/stage.ts'
import WallBoard from '../level/WallBoard.vue'
import { zoneOf } from '../level/zone.ts'
import Gauge from '../micro/Gauge.vue'
import { inOrder } from '../motion/scatter.ts'
import { useOnce } from '../motion/useOnce.ts'
import { bearings } from '../parts/bearing.ts'
import Icon from '../parts/Icon.vue'

defineOptions({ parts: LEVEL_PARTS })
const props = defineProps<{ level: number }>()
const text = computed(() => levelText(props.level))
const stages = computed(() => STAGES.filter(stage => stage.level === props.level)), size = computed(() => SHAPES[stages.value[0]!.shape].n)
/** The wall moves once, on arrival; not the board whose figure has come along from the page before. */
const arriving = useOnce(), passage = usePassage(props.level), brought = passage.value.figure

/**
 * The chapter tells as much as has room, in whole sentences; the rest stands in the history. The page is watched and not the head:
 * its size comes from the window alone, so that the words which are chosen here never lead to another measuring.
 */
const head = ref<HTMLElement | null>(null), room = shallowRef({ width: 176, size: 11, lines: 4, plate: 72 })
function measure(): void {
  const words = head.value?.querySelector<HTMLElement>('.level-words'), plate = head.value?.querySelector<HTMLElement>('.level-plate')
  if (!words || !plate) return
  const style = getComputedStyle(words), next = { width: words.clientWidth, size: parseFloat(style.fontSize), lines: Number(style.getPropertyValue('--lines')) || 4, plate: plate.clientWidth || room.value.plate }
  if (Object.entries(next).some(([key, value]) => room.value[key as keyof typeof next] !== value)) room.value = next
}
const words = computed(() => opening(pick(text.value.chapter), room.value.size, room.value.width - 1, room.value.lines))
let sight: ResizeObserver | undefined
onMounted(() => { measure(); sight = new ResizeObserver(measure); sight.observe(head.value!.parentElement!) })
onBeforeUnmount(() => sight?.disconnect())

const narrow = matchMedia('(max-width: 767px)'), few = ref(narrow.matches), follow = () => { few.value = narrow.matches }
narrow.addEventListener('change', follow)
onBeforeUnmount(() => narrow.removeEventListener('change', follow))
/** On a phone there is room for four names, the last and hardest ones. */
const asks = computed(() => asksFor(props.level).slice(few.value ? -4 : -9))

const asked = shallowRef<(typeof STAGES)[number] | null>(null)
const way = computed(() => wayTo(asked.value!))
</script>
<style>
/* The page hangs on the columns of its wall: the parts of the head begin in their columns where the numbers of the boards begin in theirs. */
.level { --edge: 16px; --columns: 3; --digit: 192px; --head: 168px; --plate: 64px; --lines: 4; padding-inline: env(safe-area-inset-left) env(safe-area-inset-right); font-size: 12px; line-height: 16px; }
.level-line { flex: none; display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); height: 48px; }
.level-line > a { display: flex; align-items: center; min-width: 0; padding-inline: var(--edge) 0; }
.level-line > a:last-child { justify-content: flex-end; padding-inline: 0 var(--edge); text-align: right; }
.level-line > .level-home { padding-inline: 4px; }
.level-line > a:focus-visible { outline-offset: -4px; }

.level-head { flex: none; position: relative; display: grid; grid-template: auto minmax(0, 1fr) / calc((100% + 2 * var(--edge)) / var(--columns)) minmax(0, 1fr); height: var(--head); padding: 8px var(--edge) 12px; }
/* Two digits reach no further than the first line of the wall. */
.level-head[data-two] { --digit: min(216px, 100vw / var(--columns) - var(--edge) - 2px); }
/* The outline of the vessel lies half outside the digit. The number lets the pointer through to what lies under its empty corners. */
.level-number { grid-row: 1 / 3; place-self: end start; position: relative; left: 0.006em; font-size: var(--digit); pointer-events: none; }
.level-title > h1 { font-size: 20px; line-height: 28px; font-weight: 600; white-space: nowrap; }
/* What travels to another page is the word alone; between two levels it is its whole line, which keeps its place. */
.level-name { display: block; width: fit-content; }
.level-name[data-beside] { width: auto; }
.level-title > p { display: flex; justify-content: space-between; column-gap: 8px; white-space: nowrap; }
.level-rank { display: flex; gap: 8px; }
.level-rank > b, .level-title strong { font-weight: 600; }
.level-rank > span { color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
.level-title strong { text-align: right; }
.level-chapter { align-self: start; display: grid; grid-template-columns: var(--plate) minmax(0, 1fr); column-gap: 12px; align-items: start; min-height: 44px; margin-inline: -8px; padding: 8px; }
/* The square begins at the height of the letters beside it. */
.level-plate { width: var(--plate); padding-top: 4px; }
.level-words { display: grid; justify-items: start; }
.level-words > b { font-weight: 600; }
.level-chapter:focus-visible { outline-offset: -2px; }

.level-wall { flex: 1 1 auto; min-height: 0; display: grid; grid-template: repeat(4, minmax(0, 1fr)) / repeat(var(--columns), minmax(0, 1fr)); gap: 1px; border-block: 1px solid var(--ag-ink); background: var(--ag-wall); }
.level-wall > li { display: grid; min-width: 0; min-height: 0; }
/* The names of the lessons, behind the mark that they have on every page: a row of equal fields, like the marks on top. */
.level-foot { flex: none; display: grid; grid-template-columns: repeat(var(--count), minmax(min-content, 1fr)); padding-bottom: env(safe-area-inset-bottom); font-size: 11px; line-height: 14px; }
.level-foot > a { display: grid; place-content: center; min-width: 44px; min-height: 44px; padding-inline: 8px; font-weight: 600; text-align: center; text-wrap: balance; }
.level-foot > a:focus-visible { outline-offset: -4px; }
/* Forced colours lay a ground under every word; that of the large number would cover the line above it. */
@media (forced-colors: active) { .level-number { forced-color-adjust: none; } }

/* Small phones: smaller words, so that the wall keeps two thirds of the window. The smallest has no room for the square. */
@media (max-width: 389px), (max-height: 700px) { .level { --digit: 166px; --head: 140px; --plate: 56px; } .level-head { padding-block: 4px 8px; font-size: 11px; line-height: 14px; } }
@media (max-width: 359px) { .level-plate { display: none; } .level-chapter { grid-template-columns: minmax(0, 1fr); } .level-line { font-size: 11px; } .level-title > p { flex-wrap: wrap; } .level-title strong { margin-left: auto; } }
@media (min-width: 600px) and (min-height: 560px) {
  .level { --edge: 24px; --digit: 264px; --head: 232px; --plate: 128px; --lines: 7; font-size: 14px; line-height: 20px; }
  .level-head { padding-bottom: 24px; }
  .level-title > h1 { font-size: 28px; line-height: 36px; }
  /* The words stand in the next column of the wall. */
  .level-chapter { grid-template-columns: calc((100% + 2 * var(--edge)) / (var(--columns) - 1)) minmax(0, 1fr); column-gap: 0; }
  .level-words { max-width: 62ch; }
  .level-foot { display: flex; justify-content: center; font-size: 12px; line-height: 16px; }
  .level-foot > a { min-height: 56px; padding-inline: 16px; }
}
/* Wide: two rows of six. In a low window the words stand left of them, without the square. */
@media (min-width: 900px) and (min-aspect-ratio: 11/10), (max-height: 559px) and (min-width: 560px) { .level { --columns: 6; } .level-wall { grid-template-rows: repeat(2, minmax(0, 1fr)); } }
/* There the count stands on the line of the number, over the right end of the wall. */
@media (min-width: 900px) and (min-aspect-ratio: 11/10) and (min-height: 560px) { .level-title strong { position: absolute; right: var(--edge); bottom: 24px; font-size: 28px; line-height: 0.73; } }
@media (max-height: 559px) and (min-width: 560px) {
  .level { --digit: 112px; --head: auto; --lines: 6; display: grid; grid-template: 44px minmax(0, 1fr) 44px / minmax(200px, 30%) minmax(0, 1fr); }
  .level-line, .level-foot { grid-column: 1 / -1; }
  .level-line { height: 44px; }
  .level-head { grid-template: auto auto minmax(0, 1fr) / minmax(0, 1fr); padding: 0 var(--edge) 8px; overflow: hidden; }
  .level-head[data-two] { --digit: 112px; }
  .level-number { grid-row: auto; place-self: start; margin-block: 4px 8px; }
  .level-title > p { flex-wrap: wrap; }
  .level-chapter { grid-template-columns: minmax(0, 1fr); }
  .level-plate { display: none; }
  .level-wall { border-left: 1px solid var(--ag-wall); }
}
@media (max-height: 340px) and (min-width: 560px) { .level { --digit: 88px; --lines: 4; } .level-head[data-two] { --digit: 88px; } }
</style>
