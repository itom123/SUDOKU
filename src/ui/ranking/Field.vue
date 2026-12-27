<template>
  <!-- The one tape of a ranking in which nobody else stands. It has the whole list, and it is a gauge like the large numbers: a vessel full of dots for each level, or for a day the
       run at par, and ink in it as far as the player has come. -->
  <svg ref="at" class="rank-field" :class="coming" :data-arrive="coming && ''" :style="coming && turnOf(coming)" aria-hidden="true" :width="grid.width / grid.dpr" :height="height" :viewBox="`0 0 ${grid.width} ${tall}`" shape-rendering="crispEdges">
    <pattern :id="id" :width="mesh" :height="mesh" patternUnits="userSpaceOnUse" :patternTransform="`translate(0 ${tall % mesh})`"><circle :cx="mesh / 2" :cy="mesh / 2" :r="mesh * 0.34" shape-rendering="auto" /></pattern>
    <path :d="vessels.dots" :fill="`url(#${id})`" /><path class="rank-field-edge" :d="vessels.edge" :stroke-width="raster" />
    <template v-if="run"><path class="trace-ground" :d="run.ground" /><path :d="run.under" /><path class="trace-slip" :d="run.slips" /></template><path v-else :d="drawInk(ink, grid, tall)" />
  </svg>
</template>
<script setup lang="ts">
import { computed, useId, useTemplateRef } from 'vue'
import type { RankRow } from '../../net/ranking.ts'
import { drawInk, drawLevels, drawPace, layInk } from './field.ts'
import { turnOf, useComing, useGlide, type Coming } from './moves.ts'
import { rasterOf, type Grid } from './tape.ts'
import { drawTrace } from './trace.ts'

const props = defineProps<{
  row?: RankRow; day: boolean; /** Seconds. */ par: number; /** So many digits the board of the day asks for. */ digits: number
  grid: Grid; height: number
  comes?: Coming
  /** Whatever changes, it stands there at once. */
  stiff?: boolean
}>()
const id = useId(), at = useTemplateRef('at'), coming = useComing(props.comes)
const tall = computed(() => Math.round(props.height * props.grid.dpr)), raster = computed(() => rasterOf(props.grid))
/** The half tone of the design: four pixels of the page from dot to dot, as in the large numbers. */
const mesh = computed(() => 4 * props.grid.dpr)
const vessels = computed(() => (props.day ? drawPace(props.digits, props.grid.width, tall.value, raster.value) : drawLevels(props.grid, tall.value, raster.value)))
const run = computed(() => (props.day ? drawTrace(props.par ? props.row?.trace ?? [] : [], props.par || 1, props.grid.width, tall.value, raster.value, raster.value) : null))
const full = computed(() => layInk(props.row?.tape ?? '')), ink = useGlide(() => at.value, () => full.value, () => Boolean(props.stiff))
</script>
<style>
.rank-field { display: block; fill: currentColor; }
.rank-field-edge { fill: none; stroke: currentColor; }
</style>
