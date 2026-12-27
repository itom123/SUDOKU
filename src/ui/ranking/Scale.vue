<template>
  <!-- What the marks below stand for: the twelve levels, or on a day the time in tenths of par. Each player has the par of his own board there. So only where a single one stands under it, the scale can say the time. -->
  <svg class="scale" :data-stiff="stiff || undefined" aria-hidden="true" :width="width" height="24" :viewBox="`0 0 ${width} 24`" shape-rendering="crispEdges">
    <template v-if="day">
      <path :d="tenths" /><text x="4" y="12">0</text><text :x="width / 2" y="12" text-anchor="middle">{{ par ? t('rank.par', { time: clock(par * 1000) }) : t('rank.parOnly') }}</text><text :x="width - 4" y="12" text-anchor="end">{{ par ? clock(par * PARS * 1000) : t('rank.pars', { n: PARS }) }}</text>
    </template>
    <template v-else>
      <g v-for="level in levels" :key="level.n" class="scale-level" :data-zone="level.zone" :style="{ transform: `translateX(${level.x}px)` }"><text v-if="level.said" :x="level.w / (level.said === 'end' ? 1 : 2)" y="12" :text-anchor="level.said">{{ level.n }}</text><rect y="20" height="2" :width="level.w" :style="{ width: `${level.w}px` }" /></g>
    </template>
  </svg>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { LEVEL_COUNT, STAGE_COUNT } from '../../game/campaign.ts'
import { t } from '../../i18n/index.ts'
import { clock } from '../app/format.ts'
import { zoneOf } from '../level/zone.ts'
import type { Grid } from './tape.ts'
import { PARS } from './trace.ts'

const props = defineProps<{ grid: Grid; day: boolean; /** Seconds, of the one board that is measured. */ par?: number; /** The levels stand in new places at once. */ stiff?: boolean }>()
const width = computed(() => props.grid.width / props.grid.dpr)
const levels = computed(() => Array.from({ length: LEVEL_COUNT }, (_, i) => {
  const { at, bar, dpr, far, reached } = props.grid, x = at[i * STAGE_COUNT]! / dpr, w = (at[i * STAGE_COUNT + STAGE_COUNT - 1]! + (i < reached ? bar : far)) / dpr - x
  // Where the levels stand close together, only the last one has its number, and it ends at the edge.
  return { n: i + 1, x, w, zone: zoneOf(i + 1), said: w >= 16 ? 'middle' : i === LEVEL_COUNT - 1 ? 'end' : '' }
}))
const tenths = computed(() => Array.from({ length: PARS * 10 + 1 }, (_, i) => `M${Math.min(width.value - 1, Math.round(i / (PARS * 10) * width.value))} 24v${i % 10 ? -5 : -8}h1v${i % 10 ? 5 : 8}z`).join(''))
</script>
<style>
.scale { display: block; fill: currentColor; }
.scale text { font-size: 11px; }
.scale rect { fill: var(--ag-zone); }
/* When somebody has come further, the levels go to their new places, together with the marks below them. */
.scale-level, .scale rect { transition: transform var(--ink-shut) var(--ag-ease), width var(--ink-shut) var(--ag-ease); }
.scale[data-stiff] :is(.scale-level, rect) { transition: none; }
</style>
