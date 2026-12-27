<template>
  <svg class="plate" :viewBox="`-1 -1 ${across * S + 2} ${down * S + 2}`" aria-hidden="true">
    <path class="plate-tell" :d="tell" /><path class="plate-lines" :d="lines" /><path v-if="plate.box" class="plate-walls" :d="rule(plate.box)" />
    <template v-for="(row, y) in plate.rows" :key="y"><text v-for="(sign, x) in row" v-show="sign !== '.'" :key="x" :x="(x + 0.5) * S" :y="(y + 0.53) * S" :font-size="S * (sign.length > 1 ? 0.46 : 0.62)" :data-tell="plate.tell?.includes(y * across + x) || undefined">{{ sign }}</text></template>
  </svg>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { PLATES } from './plates.ts'

const props = defineProps<{ level: number }>()
const S = 40
const plate = computed(() => PLATES[props.level - 1]!)
const down = computed(() => plate.value.rows.length), across = computed(() => plate.value.rows[0]!.length)
const rule = (every: [number, number]) => {
  const out: string[] = []
  for (let y = 0; y <= down.value; y += every[0]) out.push(`M0 ${y * S}H${across.value * S}`)
  for (let x = 0; x <= across.value; x += every[1]) out.push(`M${x * S} 0V${down.value * S}`)
  return out.join('')
}
const lines = computed(() => rule([1, 1]))
const tell = computed(() => (plate.value.tell ?? []).map(i => `M${i % across.value * S} ${Math.floor(i / across.value) * S}h${S}v${S}h${-S}z`).join(''))
</script>
<style>
/* The square grows with its room, its lines do not. */
.plate { display: block; width: 100%; height: auto; overflow: visible; }
.plate text { font-weight: 600; text-anchor: middle; dominant-baseline: central; fill: var(--ag-ink); }
.plate-tell { fill: var(--ag-ink); }
.plate text[data-tell] { fill: var(--ag-paper); }
.plate-lines { fill: none; stroke: color-mix(in srgb, var(--ag-ink) 40%, var(--ag-paper)); stroke-width: 1; vector-effect: non-scaling-stroke; }
.plate-walls { fill: none; stroke: var(--ag-ink); stroke-width: 2; vector-effect: non-scaling-stroke; }
</style>
