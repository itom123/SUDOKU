<template>
  <!-- The one tape of a ranking in which nobody else stands. It has the whole list, and it is a gauge like the large numbers: a vessel full of dots for each level, or for a day the
       run at par, and ink in it as far as the player has come. In another view the vessels stand there at once, and the ink rises in them. -->
  <svg ref="at" class="rank-field" :class="prints" :data-arrive="prints && ''" aria-hidden="true" :width="grid.width / grid.dpr" :height="height" :viewBox="`0 0 ${grid.width} ${tall}`" shape-rendering="crispEdges">
    <pattern :id="id" :width="mesh" :height="mesh" patternUnits="userSpaceOnUse" :patternTransform="`translate(0 ${tall % mesh})`"><circle :cx="mesh / 2" :cy="mesh / 2" :r="mesh * 0.34" shape-rendering="auto" /></pattern>
    <path :d="vessels.dots" :fill="`url(#${id})`" /><path class="rank-field-edge" :d="vessels.edge" :stroke-width="raster" />
    <g v-if="run" :transform="`translate(0 ${tall - risen})`"><path class="trace-ground" :d="run.ground" /><path :d="run.under" /><path class="trace-slip" :d="run.slips" /></g><path v-else :d="drawInk(ink, grid, tall)" />
  </svg>
</template>
<script setup lang="ts">
import { computed, useId, useTemplateRef } from 'vue'
import type { RankRow } from '../../net/ranking.ts'
import { drawInk, drawLevels, drawPace, layInk } from './field.ts'
import { useGlide, usePrint, useRise, type Coming } from './moves.ts'
import { rasterOf, type Grid } from './tape.ts'
import { drawTrace } from './trace.ts'

const props = defineProps<{
  row?: RankRow; day: boolean; /** Seconds. */ par: number; /** So many digits the board of the day asks for. */ digits: number
  grid: Grid; height: number
  comes?: Coming
  /** Whatever changes, it stands there at once. */
  stiff?: boolean
}>()
const id = useId(), at = useTemplateRef('at'), prints = usePrint(() => props.comes)
const tall = computed(() => Math.round(props.height * props.grid.dpr)), raster = computed(() => rasterOf(props.grid))
/** The half tone of the design: four pixels of the page from dot to dot, as in the large numbers. */
const mesh = computed(() => 4 * props.grid.dpr)
const vessels = computed(() => (props.day ? drawPace(props.digits, props.grid.width, tall.value, raster.value) : drawLevels(props.grid, tall.value, raster.value)))
const stiff = (): boolean => Boolean(props.stiff), rises = props.comes === 'rise'
const full = computed(() => layInk(props.row?.tape ?? '')), ink = useGlide(() => at.value, () => full.value, { stiff, line: () => (rises ? full.value.map(() => 0) : undefined) })
/** The run of a day is one shape, and rises as one. */
const up = useRise(() => at.value, rises && props.day, stiff), risen = computed(() => Math.round(tall.value * up.value))
const run = computed(() => (props.day ? drawTrace(props.par ? props.row?.trace ?? [] : [], props.par || 1, props.grid.width, risen.value, raster.value, raster.value) : null))
</script>
<style>
.rank-field { display: block; fill: currentColor; }
.rank-field-edge { fill: none; stroke: currentColor; }
</style>
