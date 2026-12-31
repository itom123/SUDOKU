<template>
  <main class="screen record">
    <h1 class="sr-only">{{ t('record') }}</h1>
    <div class="record-top">
      <p class="record-big" :style="{ '--digits': String(session.totals.done).length }"><strong class="ink-big" :style="bearings(String(session.totals.done))"><Gauge :value="String(session.totals.done)" :shares="[session.totals.done / STAGES.length]" /></strong> <span>{{ t('recordOf', { all: STAGES.length }) }}</span></p>
      <dl class="record-twins"><div v-for="{ name, value } in readings.slice(0, 2)" :key="name"><dt>{{ name }}</dt><dd>{{ value }}</dd></div></dl>
    </div>
    <!-- The great board: a row for each level, a column for each stage. A finished stage has written its sign, strong when it
         was done without help; a square is under way, a dot is still to come. With all 144 it turns to ink. -->
    <ol class="record-board" :data-full="session.totals.done === STAGES.length || undefined" :data-arrive="arriving || undefined" :aria-label="t('greatBoard')">
      <li v-for="row in rows" :key="row.level" :data-zone="zoneOf(row.level)">
        <a class="ink-press" :href="`/level/${row.level}`" :aria-label="listed(row.level, pick(levelText(row.level).name), t('recordLevelSpoken', { n: row.done }))">
          <span class="record-level" :data-whole="row.complete || undefined">{{ row.level }}<em>{{ pick(levelText(row.level).name) }}</em></span>
          <svg viewBox="0 0 1200 100" aria-hidden="true"><path data-is="locked" :d="row.locked" /><path data-is="open" :d="row.open" /><path data-is="started" :d="row.started" /><text v-for="sign in row.signs" :key="sign.id" :class="{ 'ink-flip': sign.id === latest }" :x="sign.x" y="50" :data-clean="sign.clean || undefined">{{ sign.text }}</text></svg>
          <span class="record-count">{{ row.done || '' }}</span>
        </a>
      </li>
    </ol>
    <div class="record-time" :data-arrive="arriving || undefined">
      <dl class="record-twins"><div v-for="{ name, value } in readings.slice(2)" :key="name"><dt>{{ name }}</dt><dd>{{ value }}</dd></div></dl>
      <TimeRuler class="record-ruler" :times="times" :spoken="listed(t('recordTime'), longTime(session.totals.time))" />
    </div>
    <p class="record-acts"><a class="text-button" href="/certificate">{{ t('certificate') }}</a><button class="text-button" type="button" @click="saveFile">{{ t('fileSave') }}</button></p>
  </main>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { STAGES } from '../../data/boards.ts'
import { greatSign } from '../../data/great-board.ts'
import { levelText } from '../../data/levels.ts'
import { LEVEL_COUNT, STAGE_COUNT, placeOf, stageId } from '../../game/campaign.ts'
import { levelTotals } from '../../game/records.ts'
import { listed, pick, t } from '../../i18n/index.ts'
import { saveFile } from '../account/file.ts'
import { longTime } from '../account/names.ts'
import TimeRuler from '../account/TimeRuler.vue'
import { session } from '../app/session.ts'
import { lastDone } from '../level/stage.ts'
import { zoneOf } from '../level/zone.ts'
import Gauge from '../micro/Gauge.vue'
import { useOnce } from '../motion/useOnce.ts'
import { bearings } from '../parts/bearing.ts'

const arriving = useOnce()
/** The drawing of a row has 100 units for each cell. What is still to come is a point, set by a square pen; on paper a line without any length would leave none. */
const rows = computed(() => Array.from({ length: LEVEL_COUNT }, (_, i) => {
  const level = i + 1, row = { level, ...levelTotals(session.records, level), locked: '', open: '', started: '', signs: [] as { id: string; x: number; text: string; clean: boolean }[] }
  for (let stage = 1; stage <= STAGE_COUNT; stage++) {
    const id = stageId(level, stage), state = session.states.get(id)!, x = stage * 100 - 50
    if (state === 'done' || state === 'clean') row.signs.push({ id, x, text: greatSign(id), clean: state === 'clean' })
    else row[state] += `M${x} 50h.1`
  }
  return row
}))
/** Only the sign that is new flips in; all others stand. */
const latest = computed(lastDone)
/** Best times of the finished boards and the clocks of those under way, level by level. */
const times = computed(() => {
  const all = Array.from({ length: LEVEL_COUNT }, (_, i) => ({ level: i + 1, ms: 0 }))
  for (const { stage, ms } of [...Array.from(session.records.values(), r => ({ stage: r.stage, ms: r.best })), ...Array.from(session.underWay.values(), g => ({ stage: g.stage, ms: g.elapsed }))]) {
    const place = placeOf(stage)
    if (place) all[place.level - 1]!.ms += ms
  }
  return all
})
/** The level with the most boards done without help; of two the higher one. */
const best = computed(() => rows.value.filter(row => row.clean).sort((a, b) => b.clean - a.clean || b.level - a.level)[0]?.level)
const readings = computed(() => {
  const { clean, days, time } = session.totals
  return [{ name: t('recordClean'), value: String(clean) }, { name: t('recordDays', { n: days }), value: String(days) }, { name: t('recordTime'), value: longTime(time) }, { name: t('recordBestLevel'), value: String(best.value ?? '–') }]
})
</script>
<style>
/* Twelve rows of 24px and what stands round them need so much, over the bar of a phone. In a lower window, as when the page is enlarged, it scrolls over that. */
@media (max-height: 567px) and (max-width: 559px) { .app:has(> .screen.record:not(.play)) { height: calc(568px + env(safe-area-inset-bottom)); } }
@media (max-height: 357px) and (min-width: 560px) { .app:has(> .screen.record:not(.play)) { height: calc(358px + env(safe-area-inset-bottom)); } }
.record { container-type: size; position: relative; justify-content: space-between; padding-bottom: env(safe-area-inset-bottom); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
/* A cell is as wide as the page allows, and a row is a target: never lower than 24px where there is any room for it. --side: beside the
   board, for the number of a row at the one edge of the page and its count at the other. --rest: what all but the large number needs, with more air in a higher window. */
.record > * { flex: none; --edge: var(--ag-edge); --ticks: 16px; --fits: min((100cqw - 2 * var(--edge) - 44px) / 12, (100cqh - max(250px, 45cqh)) / 12, 52px); --cell: round(down, var(--fits), 1px); --row: max(24px, var(--cell)); --side: calc((100cqw - 12 * var(--cell)) / 2 - var(--edge)); --rest: calc(12 * var(--row) + 2 * var(--ticks) + 196px + clamp(0px, (100cqh - 604px) * 0.58, 50px)); }
@supports not (width: round(33.3%, 1px)) { .record > * { --cell: var(--fits); } }
.record-top { display: grid; justify-items: center; row-gap: 12px; margin-top: clamp(8px, (100cqh - 556px) / 4.5, 48px); }
.record-big { display: contents; }
.record-big > strong, .record-top > .record-twins { grid-area: 1 / 1; }
.record-big > strong { align-self: center; font-size: clamp(48px, (100cqh - var(--rest)) / 0.73, min(176px, (100cqw - 192px) / var(--digits) / 0.54)); }
.record-big > span { color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
.record-twins { display: flex; justify-content: space-between; padding-inline: var(--edge); }
.record-top > .record-twins { place-self: center stretch; }
.record-twins > div { display: grid; }
.record-twins > div:last-child { text-align: right; }
.record-twins dd { order: -1; font-size: 20px; line-height: 24px; font-weight: 600; }
.record-twins dt { color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }

.record-board { position: relative; padding-block: var(--ticks); }
/* Ticks on the edges, long ones where the boxes meet. */
.record-board::before, .record-board::after { content: ''; position: absolute; left: calc(var(--edge) + var(--side)); width: calc(12 * var(--cell) + 1px); height: 10px; pointer-events: none; background:
  repeating-linear-gradient(to right, currentColor 0 1px, transparent 1px calc(4 * var(--cell))) 0 0 / 100% 10px no-repeat, repeating-linear-gradient(to right, currentColor 0 1px, transparent 1px var(--cell)) 0 var(--short, 6px) / 100% 4px no-repeat; }
.record-board::before { top: 0; }
.record-board::after { bottom: 0; --short: 0; }
/* The row reaches a little over the edges of its words. */
.record-board > li { height: var(--row); padding-inline: calc(var(--edge) - 8px); }
.record-board a { display: grid; grid-template-columns: var(--side) auto var(--side); align-items: center; height: 100%; padding-inline: 8px; }
@media (hover: hover) { .record-board a:hover { background: var(--ag-hover); } }
.record-board a:focus-visible { outline-offset: 0; }
.record-board svg { width: calc(12 * var(--cell)); height: 100%; }
.record-board text { fill: currentColor; font-size: 68px; font-weight: 300; text-anchor: middle; dominant-baseline: central; }
.record-board text[data-clean] { font-weight: 700; }
.record-board path { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: square; vector-effect: non-scaling-stroke; }
.record-board path[data-is='locked'] { opacity: var(--ag-ink-off-share); }
.record-board path[data-is='started'] { stroke: var(--ag-zone); stroke-width: 36; vector-effect: none; }
.record-level, .record-count { white-space: nowrap; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), var(--ag-paper)); }
.record-level[data-whole] { color: var(--ag-ink); font-weight: 600; }
.record-level > em { display: none; font-style: normal; }
.record-count { text-align: right; }
.record-board[data-full] svg { background: var(--ag-ink); color: var(--ag-paper); }
@media (forced-colors: active) { .record-board svg { forced-color-adjust: none; color: CanvasText; } .record-board[data-full] svg { background: none; color: CanvasText; } }

@container (max-height: 640px) { .record-top { row-gap: 8px; } }
/* The lowest phones have no room for the ticks. */
@container (max-height: 539px) { .record > * { --ticks: 0px; } .record-board::before, .record-board::after { display: none; } .record-top { row-gap: 4px; } }
/* Narrower than any phone: there the numbers stand closer to the board, so that its signs can still be read. */
@media (max-width: 319px) { .record > * { --fits: calc((100cqw - 2 * var(--edge) - 36px) / 12); } }
@media (max-width: 319px) and (min-height: 560px) { .app:has(> .screen.record:not(.play)) { height: 100dvh; } }
/* The narrowest of the low windows has no room for the acts beside the last row, so there they stand under it. */
@media (min-width: 560px) and (max-width: 619px) and (max-height: 374px) { .app:has(> .screen.record:not(.play)) { height: 375px; } }

.record-time { display: grid; grid-template-columns: minmax(0, 1fr); row-gap: 8px; }
.record-ruler { margin-inline: var(--edge); }
/* In a low window this line lies over the last row of the board. Only its two acts take a press, not the paper between them. */
.record-acts { display: flex; justify-content: space-between; padding-inline: var(--edge); pointer-events: none; }
.record-acts > * { pointer-events: auto; }
/* A word begins or ends at the edge, however short it is. */
.record-acts > :first-child { justify-content: flex-start; }
.record-acts > :last-child { justify-content: flex-end; }

/* Where the board stands far from the edges of the page, the numbers of the rows hang beside it (--beside: the room for them, on both sides
   the same), and in an upright window all other parts are as wide as the board. */
@container (min-width: 600px) { .record-level { padding-right: 8px; text-align: right; } .record-count { padding-left: 8px; text-align: left; } }
@container (min-width: 600px) and (not (min-aspect-ratio: 6 / 5)) { .record-twins, .record-ruler, .record-acts { width: calc(12 * var(--cell)); margin-inline: auto; padding-inline: 0; } }
@container (min-width: 600px) or (min-aspect-ratio: 6 / 5) {
  .record > * { --beside: 32px; }
  .record-board > li { width: calc(12 * var(--cell) + 2 * var(--beside)); margin-inline: auto; padding: 0; }
  .record-board a { grid-template-columns: calc(var(--beside) - 8px) auto calc(var(--beside) - 8px); }
}
/* Wide: the board on the axis and in the middle of the height, the number left of it, the readings right. The time of all levels is the
   ruler on which the board stands. */
@container (min-aspect-ratio: 6 / 5) {
  .record > * { --fits: min((100cqw - clamp(240px, 42cqw, 420px)) / 12, (100cqh - 112px) / 12, 72px); --row: var(--cell); }
  .record-top, .record-time { display: contents; }
  .record-big { display: grid; justify-items: start; row-gap: 16px; position: absolute; left: var(--edge); top: 50%; translate: 0 -50%; }
  .record-big > strong { position: relative; left: 0.006em; margin-inline: calc(var(--before) * -1em) 0; font-size: min(176px, (var(--side) - var(--beside) - 24px) / max(2, var(--digits)) / 0.54); }
  .record-twins { display: grid; row-gap: 16px; position: absolute; right: var(--edge); padding: 0; text-align: right; }
  .record-top > .record-twins { bottom: calc(50% + 8px); }
  .record-time > .record-twins { top: calc(50% + 8px); }
  .record > .record-board { margin-top: auto; padding-bottom: 24px; }
  .record-board::after { display: none; }
  .record-ruler { width: calc(12 * var(--cell)); margin: 0 auto auto; }
  .record-acts { position: absolute; inset: auto 0 env(safe-area-inset-bottom); }
}
@container (min-aspect-ratio: 6 / 5) and (min-width: 1200px) { .record > * { --beside: calc(12 * var(--ag-type-caption)); } .record-level { display: flex; flex-direction: row-reverse; gap: 8px; } .record-level > em { display: inline; } }
/* Low, as on a phone on its side: the board takes the whole height, and the ruler stands under the number. */
@container (min-aspect-ratio: 6 / 5) and (max-height: 440px) {
  .record > * { --fits: min((100cqw - clamp(240px, 42cqw, 420px)) / 12, (100cqh - 32px) / 12); --row: max(min(24px, (100cqh - 24px) / 12), var(--cell)); }
  .record-big { top: 36%; row-gap: 12px; }
  .record > .record-board { margin-block: auto; padding-bottom: 0; }
  .record-ruler { position: absolute; left: var(--edge); bottom: calc(48px + env(safe-area-inset-bottom)); width: calc(var(--side) - 48px); margin: 0; }
  .record-twins { row-gap: 8px; }
  .record-top > .record-twins { bottom: calc(56% + 4px); }
  .record-time > .record-twins { top: calc(44% + 4px); }
  /* It begins right under the marks: what is left of the height parts its last row from the acts. */
  .record > .record-board { margin-top: 4px; }
}
</style>
