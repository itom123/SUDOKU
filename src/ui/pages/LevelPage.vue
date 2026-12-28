<template>
  <main ref="page" class="screen level" :data-zone="zoneOf(level)">
    <nav class="level-line" :aria-label="t('level.beside')">
      <a class="ink-press" data-same="before" :href="`/level/${levelBeside(level, -1)}`"><Icon class="ink-go" data-to="back" name="chevronLeft" :size="20" flush="left" /><span>{{ pick(levelText(levelBeside(level, -1)).name) }}</span></a>
      <a class="level-home ink-press" href="/" :aria-label="t('toHome')" :title="t('toHome')"><AgMark :size="46" decorative /></a>
      <a class="ink-press" data-same="next" :href="`/level/${levelBeside(level, 1)}`"><span>{{ pick(levelText(levelBeside(level, 1)).name) }}</span><Icon class="ink-go" name="chevronRight" :size="20" flush="right" /></a>
    </nav>
    <!-- The head hangs on the columns of the wall and is equally high in all twelve levels; everything in it hangs from its top or stands on its foot. So whoever walks through the levels sees only what changes. -->
    <header class="level-head" :data-two="level > 9 || undefined">
      <strong class="level-number ink-big" data-edge="left" :style="bearings(String(level))" aria-hidden="true"><Gauge :value="String(level)" :shares="[levelShare(level)]" travels /></strong>
      <div class="level-title">
        <h1><span class="sr-only">{{ listed(t('level.name', { n: level }), pick(text.name)) }}</span><span class="level-name" data-part="name" :data-beside="passage.beside || undefined" aria-hidden="true">{{ pick(text.name) }}</span></h1>
        <p><span class="level-rank"><b>{{ pick(text.rank) }}</b><span>{{ size }} × {{ size }}</span></span><strong>{{ finishedIn(session.records, level) }} / {{ stages.length }}</strong></p>
      </div>
      <a class="level-chapter ink-press" :href="`/history#level-${level}`">
        <span class="level-plate"><SmallPlate :level="level" :room="room.plate" /></span>
        <span class="level-words"><b class="ink-line">{{ listed(pick(text.place), pick(text.year)) }}</b><Sentence :text="words" /></span>
      </a>
    </header>
    <ol class="level-wall" :data-arrive="arriving || undefined"><li v-for="(stage, i) in stages" :key="stage.id" :style="{ '--wait': inOrder(i, stages.length).toFixed(3) }"><WallBoard :stage="stage" :goes="stage.id === passage.figure" @click="stateOf(stage.id) === 'locked' && (asked = stage)" /></li></ol>
    <nav class="level-foot" :aria-label="t('level.asks')" :data-two="asks.two || undefined" :style="{ '--count': asks.names.length + 1, '--beside': `${asks.beside}px` }"><a class="ink-press" href="/lessons" :aria-label="t('lessonAll')" :title="t('lessonAll')"><LessonMark :size="20" /></a><a v-for="(name, i) in asks.names" :key="asks.ids[i]" class="ink-press" :href="`/lessons/${asks.ids[i]}`"><span class="ink-line"><span v-for="half in name" :key="half">{{ half }}</span></span></a></nav>
    <Sheet v-if="asked" :title="asked.id" says @close="asked = null">
      <p class="sheet-text"><Sentence :text="way.words" /></p>
      <template #foot><div class="sheet-foot"><button type="button" @click="asked = null">{{ t('cancel') }}</button><button type="button" data-ink @click="go(`/play/${way.first}`)">{{ t(stateOf(way.first) === 'started' ? 'level.goOn' : 'level.start', { id: way.first }) }}</button></div></template>
    </Sheet>
  </main>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef, useTemplateRef } from 'vue'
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
import { opening, rowOf } from '../level/lines.ts'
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
import Sentence from '../parts/Sentence.vue'
import { byWords } from '../parts/words.ts'

defineOptions({ parts: LEVEL_PARTS })
const props = defineProps<{ level: number }>()
const text = computed(() => levelText(props.level))
const stages = computed(() => STAGES.filter(stage => stage.level === props.level)), size = computed(() => SHAPES[stages.value[0]!.shape].n)
const arriving = useOnce(), passage = usePassage(props.level)

/**
 * The chapter tells as much as has room, in whole sentences, and the rest stands in the history; the foot names as many lessons as stand
 * beside each other. The page is watched and not these parts: how large they are is up to the window alone, so that the words which are
 * chosen here never lead to another measuring.
 */
const page = useTemplateRef<HTMLElement>('page'), room = shallowRef({ width: 176, size: 11, lines: 4, plate: 72, foot: 390, note: 11, names: 4 })
/** The size of the words, with the space that a reader has put between the letters. */
const sizeOf = ({ fontSize, letterSpacing }: CSSStyleDeclaration) => parseFloat(fontSize) + (parseFloat(letterSpacing) || 0) / 0.6
function measure(): void {
  const part = (name: string) => page.value!.querySelector<HTMLElement>(`.level-${name}`)!, head = part('head'), words = part('words'), foot = part('foot'), plate = part('plate')
  const style = getComputedStyle(words), most = (name: string) => Number(style.getPropertyValue(name)), air = (part: Element) => parseFloat(getComputedStyle(part).paddingBottom)
  // From under place and year down to the air that the head keeps over the wall.
  const high = head.getBoundingClientRect().bottom - air(head) - air(words.parentElement!) - words.firstElementChild!.getBoundingClientRect().bottom
  const next = {
    width: words.clientWidth, size: sizeOf(style), lines: Math.min(most('--lines'), Math.floor(high / parseFloat(style.lineHeight) + 0.01)), plate: plate.clientWidth || room.value.plate,
    foot: foot.clientWidth, note: sizeOf(getComputedStyle(foot)), names: most('--names'),
  }
  if (Object.entries(next).some(([key, value]) => room.value[key as keyof typeof next] !== value)) room.value = next
}
const words = computed(() => opening(byWords(pick(text.value.chapter)), room.value.size, room.value.width - 1, room.value.lines))
/** The techniques of the level by their names. On a phone the last and hardest four. */
const asks = computed(() => {
  const ids = asksFor(props.level), row = rowOf(ids.map(id => byWords(t(`technique.${id}`))), room.value.note, room.value.foot, room.value.names)
  return { ...row, ids: ids.slice(-row.names.length) }
})
let sight: ResizeObserver | undefined
onMounted(() => { measure(); sight = new ResizeObserver(measure); sight.observe(page.value!) })
onBeforeUnmount(() => sight?.disconnect())

const asked = shallowRef<(typeof STAGES)[number] | null>(null)
const way = computed(() => wayTo(asked.value!))
</script>
<style>
/* The page hangs on the columns of its wall: the parts of the head begin in their columns where the numbers of the boards begin in theirs.
   Beside a camera the page ends, and what is left of its margin is --edge. --lines and --names: so much of the chapter and so many lessons
   at most, if there is room for them. */
.level { margin-inline: var(--ag-notch); --edge: max(0px, var(--ag-margin) - var(--ag-notch)); --columns: 3; --digit: 192px; --head: 168px; --plate: 64px; --lines: 4; --names: 4; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
@media (min-width: 768px) { .level { --names: 9; } }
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
.level-title > p { display: flex; flex-wrap: wrap; justify-content: space-between; column-gap: 8px; white-space: nowrap; }
.level-rank { display: flex; flex-wrap: wrap; column-gap: 8px; }
.level-rank > b, .level-title strong { font-weight: 600; }
.level-rank > span { color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
.level-title strong { margin-left: auto; }
.level-chapter { align-self: start; display: grid; grid-template-columns: var(--plate) minmax(0, 1fr); column-gap: 12px; align-items: start; min-height: 44px; margin-inline: -8px; padding: 8px; }
/* The square begins at the height of the letters beside it. */
.level-plate { width: var(--plate); padding-top: 4px; }
.level-words { display: grid; justify-items: start; }
.level-words > b { font-weight: 600; }
.level-chapter:focus-visible { outline-offset: -2px; }

.level-wall { flex: 1 1 auto; min-height: 0; display: grid; grid-template: repeat(4, minmax(0, 1fr)) / repeat(var(--columns), minmax(0, 1fr)); gap: 1px; border-block: 1px solid var(--ag-ink); background: var(--ag-wall); }
.level-wall > li { display: grid; min-width: 0; min-height: 0; }
/* The names of the lessons, behind the mark that they have on every page: a row of fields like the marks on top, as equal as their names let
   them be. A name has two lines at most, each a block of its own, so that the line under it is as wide as its words (lines.ts). */
.level-foot { flex: none; display: grid; grid-template-columns: repeat(var(--count), minmax(min-content, 1fr)); padding-bottom: env(safe-area-inset-bottom); font-size: var(--ag-type-note); line-height: var(--ag-lead-note); }
.level-foot > a { display: grid; place-content: center; min-width: 44px; min-height: 44px; padding: 8px var(--beside); font-weight: 600; text-align: center; white-space: nowrap; }
.level-foot[data-two] .ink-line > span { display: block; }
.level-foot > a:focus-visible { outline-offset: -4px; }
/* Forced colours lay a ground under every word; that of the large number would cover the line above it. */
@media (forced-colors: active) { .level-number { forced-color-adjust: none; } }

/* Small phones: smaller words, so that the wall keeps two thirds of the window. The smallest has no room for the square. */
@media (max-width: 389px), (max-height: 700px) { .level { --digit: min(166px, 55vw); --head: 140px; --plate: 56px; } .level-head { padding-block: 4px 8px; font-size: var(--ag-type-note); line-height: var(--ag-lead-note); } }
@media (max-width: 359px) { .level-plate { display: none; } .level-chapter { grid-template-columns: minmax(0, 1fr); } .level-line { font-size: var(--ag-type-note); } }
@media (max-width: 279px) { .level-title > h1 { font-size: 16px; line-height: 24px; } }
@media (min-width: 600px) and (min-height: 560px) {
  .level { --digit: 264px; --head: 232px; --plate: 128px; --lines: 5; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
  .level-head { padding-bottom: 24px; }
  .level-title > h1 { font-size: 28px; line-height: 36px; }
  /* The words stand in the next column of the wall. */
  .level-chapter { grid-template-columns: calc((100% + 2 * var(--edge)) / (var(--columns) - 1)) minmax(0, 1fr); column-gap: 0; }
  .level-words { max-width: 62ch; }
  .level-foot { display: flex; justify-content: center; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
  .level-foot > a { min-height: 56px; }
}
/* Wide: two rows of six. In a low window the words stand left of them, without the square. */
@media (min-width: 900px) and (min-aspect-ratio: 11/10), (max-height: 559px) and (min-width: 560px) { .level { --columns: 6; } .level-wall { grid-template-rows: repeat(2, minmax(0, 1fr)); } }
/* There the count stands on the line of the number, over the right end of the wall. The wall goes to both edges of the window, and the margin
   of the other pages would be taken from the figures of all its boards: so it is 24 here. */
@media (min-width: 900px) and (min-aspect-ratio: 11/10) and (min-height: 560px) { .level { --edge: 24px; } .level-title strong { position: absolute; right: var(--edge); bottom: 24px; font-size: 28px; line-height: 0.73; } }
/* Beside so wide a square there is room for the line more that this can need in Safari, and no word stands alone in the last one. */
@media (min-width: 900px) and (min-height: 560px) { .level-words > span { text-wrap: pretty; } }
/* The head is never narrower than the longest name, of fourteen signs. The boards beside it do not hang under anything: they keep 16. */
@media (max-height: 559px) and (min-width: 560px) {
  .level { --digit: 112px; --head: auto; --lines: 6; display: grid; grid-template: 44px minmax(0, 1fr) auto / minmax(calc(168px + var(--edge) + var(--ag-margin)), 30%) minmax(0, 1fr); }
  .level-line, .level-foot { grid-column: 1 / -1; }
  .level-line { height: 44px; }
  .level-head { grid-template: auto auto minmax(0, 1fr) / minmax(0, 1fr); padding: 0 var(--ag-margin) 8px var(--edge); overflow: hidden; }
  .level-head[data-two] { --digit: 112px; }
  .level-number { grid-row: auto; place-self: start; margin-block: 4px 8px; }
  .level-chapter { grid-template-columns: minmax(0, 1fr); }
  .level-plate { display: none; }
  .level-wall { --edge: 16px; border-left: 1px solid var(--ag-wall); }
}
@media (max-height: 340px) and (min-width: 560px) { .level { --digit: 88px; --lines: 4; } .level-head[data-two] { --digit: 88px; } }
</style>
