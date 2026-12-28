<template>
  <main class="page history">
    <h1 class="sr-only">{{ t('historyTitle') }}</h1>
    <article v-for="chapter in LEVEL_TEXTS" :id="`level-${chapter.level}`" :key="chapter.level" class="history-chapter" :data-zone="zoneOf(chapter.level)">
      <p v-sight class="history-year"><span class="ink-big ink-flood" data-edge="left" :style="emptySide(pick(chapter.year))">{{ pick(chapter.year) }}</span></p>
      <div class="history-text">
        <h2><a class="ink-press" :href="`/level/${chapter.level}`"><i aria-hidden="true" /><span class="ink-line">{{ chapter.level }} {{ pick(chapter.name) }}</span></a></h2>
        <p v-if="chapter.own && chapter.own.text !== pick(chapter.name)" class="history-own" :lang="chapter.own.lang">{{ chapter.own.text }}</p>
        <p class="reading">{{ pick(chapter.chapter) }}</p>
        <p class="history-sources"><a v-for="source in chapter.sources" :key="source.url" class="text-button" :href="source.url" target="_blank" rel="noopener">{{ source.label }}</a></p>
      </div>
      <div v-sight class="history-plate" :style="{ '--across': PLATES[chapter.level - 1]!.rows[0]!.length }"><Plate class="ink-ticks" :level="chapter.level" /></div>
    </article>
  </main>
</template>
<script setup lang="ts">
import { LEVEL_TEXTS } from '../../data/levels.ts'
import { pick, t } from '../../i18n/index.ts'
import Plate from '../learn/Plate.vue'
import { PLATES } from '../learn/plates.ts'
import { zoneOf } from '../level/zone.ts'
import { vSight } from '../motion/useOnce.ts'
import { bearings } from '../parts/bearing.ts'

/** The years that begin with a word: what stands empty before its first sign at 600, in em. bearing.ts knows the digits. */
const BEFORE: Readonly<Record<string, number>> = { c: 0.074, N: 0.078, 前: 0.048, 约: 0.026, 此: 0.036, 기: 0.05, 지: 0.038 }
const emptySide = (year: string) => ({ ...bearings(year), ...(year[0]! in BEFORE && { '--before': BEFORE[year[0]!] }) })
</script>
<style>
.history { max-width: 1040px; }
.history > .history-chapter { margin: 0; }
.history-chapter { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 48px; align-items: start; padding-block: 64px; border-top: 1px solid var(--ag-ink); }
.history > .sr-only + .history-chapter { border-top: 0; padding-top: 24px; }
/* Always on one line: the longest one is "10th century". */
.history-year { grid-column: 1 / -1; display: grid; justify-items: start; font-size: min(13vw, 128px); }
.history-text { display: grid; justify-items: start; gap: 8px; }
/* The capitals of the title begin where the square beside them does. */
.history-text h2 { margin-top: -16px; font-size: 20px; line-height: 28px; font-weight: 600; }
.history-text h2 > a { display: inline-flex; align-items: center; gap: 12px; min-height: 44px; margin-inline: -8px; padding-inline: 8px; }
.history-text h2 i { width: 8px; height: 8px; background: var(--ag-zone); }
.history-own { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
.history-text .reading { max-width: 52ch; font-size: 16px; line-height: 24px; text-wrap: pretty; }
.history-sources { display: grid; justify-items: start; }
.history-sources > a { justify-content: flex-start; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
/* The drawing has an empty rim of one of its units, 40 to a cell. It hangs outside, so that the square is as wide as the column. Its
   signs are Latin in every language. */
.history-plate { font-family: 'JetBrains Mono', ui-monospace, monospace; container-type: inline-size; justify-self: end; width: 100%; max-width: 360px; }
.history-plate > .plate { width: calc(100cqw * (1 + 1 / (20 * var(--across)))); margin: calc(-100cqw / (40 * var(--across))); }
@media (max-width: 767px) {
  .history-chapter { grid-template-columns: minmax(0, 1fr); row-gap: 24px; padding-block: 48px; }
  .history-text h2 { margin-top: 0; }
  .history-plate { justify-self: stretch; max-width: none; }
}
/* On paper a chapter is never torn from its year. */
@media print { .history-chapter { break-inside: avoid; padding-block: 24px; } .history-year { font-size: 72px; } .history-plate { max-width: 240px; } }
</style>
