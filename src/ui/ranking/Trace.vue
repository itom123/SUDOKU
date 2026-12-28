<template>
  <!-- One run of the daily board: a tick for each digit when it was written, a stroke in crimson for each slip, dots for the time that is left. Par stands in the middle.
       As in the tapes, solid is strict and half tone classic; guided is lighter still. -->
  <svg ref="at" class="trace" :class="prints" :data-arrive="prints && ''" aria-hidden="true" :width="width / dpr" :height="height" :viewBox="`0 0 ${width} ${tall}`" shape-rendering="crispEdges">
    <!-- As high as it has risen, and on its line. -->
    <g :transform="`translate(0 ${tall - risen})`">
      <path class="trace-ground" :d="drawing.ground" /><path class="trace-ground" :d="drawing.par" />
      <path v-if="mode === 'strict'" :d="drawing.bars" /><path v-else class="trace-tone" :d="drawing.lines" :stroke-width="bar" :stroke-dasharray="`${raster} ${mode === 'classic' ? raster : 3 * raster}`" />
      <path class="trace-slip" :d="drawing.slips" />
    </g>
  </svg>
</template>
<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'
import type { Mode } from '../../game/score.ts'
import type { Trace } from '../../net/ranking.ts'
import { inSight, usePrint, useRise, type Coming } from './moves.ts'
import { drawTrace } from './trace.ts'

const props = defineProps<{
  trace: Trace; /** Seconds. */ par: number; mode: Mode; width: number; dpr: number; height: number
  comes?: Coming
  /** Whatever changes, it stands there at once. */
  stiff?: boolean
  /** It is not in sight now, and will be. */
  near?: boolean
}>()
const at = useTemplateRef('at'), prints = usePrint(() => props.comes)
const tall = computed(() => Math.round(props.height * props.dpr)), raster = computed(() => Math.max(1, Math.round(props.dpr)))
/** A tick is a little more than a pixel of the page, on a wide line two. */
const bar = computed(() => Math.max(1, Math.round(props.dpr * (props.width / props.dpr > 700 ? 2 : 1.25))))
const up = useRise(() => at.value, props.comes === 'rise', () => Boolean(props.stiff) || !(props.near || inSight(at.value!))), risen = computed(() => Math.round(tall.value * up.value))
/** As long as par is not known, only the ground stands. */
const drawing = computed(() => drawTrace(props.par ? props.trace : [], props.par || 1, props.width, risen.value, bar.value, raster.value))
</script>
<style>
.trace { display: block; fill: currentColor; overflow: visible; }
.trace-ground { opacity: 0.5; }
.trace-tone { fill: none; stroke: currentColor; }
.trace-slip { fill: var(--ag-crit); }
/* On an ink field the crimson needs light. */
[data-me] .trace-slip { fill: color-mix(in srgb, var(--ag-crit) 60%, currentColor); }
</style>
