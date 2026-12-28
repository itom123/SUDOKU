<template>
  <!-- A player as a tape: a mark for each of the 144 boards, as tall as the run was strong. Solid is strict, half tone classic, an outline guided, a dot not done yet. -->
  <svg ref="at" class="tape" :class="prints" :data-arrive="prints && ''" aria-hidden="true" :width="grid.width / grid.dpr" :height="height" :viewBox="`0 0 ${grid.width} ${Math.round(height * grid.dpr)}`" shape-rendering="crispEdges">
    <pattern v-if="checked" :id="id" :width="2 * raster" :height="2 * raster" patternUnits="userSpaceOnUse"><path :d="block(0, 0, raster, raster) + block(raster, raster, raster, raster)" /></pattern>
    <path class="tape-none" :d="drawing.none" /><path :d="drawing.strict" /><path :d="drawing.guided" />
    <path v-if="checked" :d="drawing.classic" :fill="`url(#${id})`" /><path v-else class="tape-half" :d="drawing.classic" :stroke-width="grid.bar" :stroke-dasharray="raster" />
    <path v-if="live" class="tape-now" :data-zone="live.zone" :d="live.d" />
  </svg>
</template>
<script setup lang="ts">
import { computed, shallowRef, useId, useTemplateRef, watch } from 'vue'
import { STAGE_COUNT, placeOf } from '../../game/campaign.ts'
import { zoneOf } from '../level/zone.ts'
import { inSight, useGlide, usePrint, useRise, type Coming } from './moves.ts'
import { BOARDS, EMPTY, block, drawMarks, inHeight, isChecked, layTape, modesOf, rasterOf, type Grid } from './tape.ts'

const props = defineProps<{
  tape: string; grid: Grid; height: number; now?: { stage: string; share: number | null } | null
  comes?: Coming
  /** Whatever changes, it stands there at once. */
  stiff?: boolean
  /** It is not in sight now, and will be. */
  near?: boolean
}>()
const id = useId(), at = useTemplateRef('at'), raster = computed(() => rasterOf(props.grid)), checked = computed(() => isChecked(props.grid))
const prints = usePrint(() => props.comes), goal = computed(() => layTape(props.tape, props.grid, props.height))
const stiff = (): boolean => Boolean(props.stiff) || !(props.near || inSight(at.value!)), rises = props.comes === 'rise'
/** A new tape begins as one on which nothing is done, and every mark rises out of its dot. So does the one that is being played. */
const marks = useGlide(() => at.value, () => goal.value, { stiff, line: () => (rises ? layTape(EMPTY, props.grid, props.height) : undefined), fit: (now, to) => inHeight(now, to[3 * BOARDS]!) })
const up = useRise(() => at.value, rises && Boolean(props.now), stiff)
/** A mark that goes keeps its density until it has sunk into the line. */
const fresh = computed(() => modesOf(props.tape)), last = shallowRef(fresh.value)
watch(fresh, (_, before) => { last.value = before.map((mode, i) => mode ?? last.value[i]!) })
const modes = computed(() => fresh.value.map((mode, i) => mode ?? (marks.value[3 * i + 2]! > goal.value[3 * i + 2]! ? last.value[i]! : null)))
const drawing = computed(() => drawMarks(marks.value, modes.value, props.grid))
/** The board that is being played stands in the colour of its level, as tall as it is full. */
const live = computed(() => {
  const place = props.now ? placeOf(props.now.stage) : null
  if (!place) return null
  const { bar, dpr } = props.grid, x = Math.round(marks.value[3 * ((place.level - 1) * STAGE_COUNT + place.stage - 1)]!), base = Math.round(marks.value[3 * BOARDS]!), high = Math.max(Math.round(3 * dpr), Math.round(props.height * dpr * (props.now!.share ?? 0) * up.value))
  return { zone: zoneOf(place.level), d: block(x, base - high, bar, high) }
})
</script>
<style>
.tape { display: block; fill: currentColor; overflow: visible; }
.tape-none { opacity: 0.5; }
.tape-half { fill: none; stroke: currentColor; }
.tape-now { fill: var(--ag-zone); }
</style>
