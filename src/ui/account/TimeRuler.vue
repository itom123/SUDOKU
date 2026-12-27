<template>
  <!-- All the time that was played, laid end to end: one stretch for each level, in its colour, over ticks of time. It is drawn from left to right on arrival, where its page says so with data-arrive. -->
  <div ref="root" class="time-ruler" role="img" :aria-label="spoken">
    <svg v-if="width" class="ink-ticks" :width="width" height="30" aria-hidden="true">
      <path class="time-ruler-ticks" :d="ticks" />
      <g v-for="part in parts" :key="part.level" :data-zone="zoneOf(part.level)"><rect :x="part.from" y="0" :width="part.wide" height="4" /><text v-if="part.wide >= 16" :x="part.from + part.wide / 2" y="28">{{ part.level }}</text></g>
    </svg>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { zoneOf } from '../level/zone.ts'

const props = defineProps<{ times: readonly { level: number; ms: number }[]; spoken: string }>()
const root = ref<HTMLElement | null>(null), width = ref(0)
let eye: ResizeObserver | undefined
onMounted(() => { eye = new ResizeObserver(([entry]) => { width.value = Math.floor(entry!.contentRect.width) }); eye.observe(root.value!) })
onBeforeUnmount(() => eye?.disconnect())

const all = computed(() => props.times.reduce((sum, { ms }) => sum + ms, 0))
/** A gap of 1px parts two levels. */
const parts = computed(() => {
  let before = 0
  return props.times.filter(({ ms }) => ms > 0).map(({ level, ms }) => {
    const from = Math.round(before / all.value * width.value), to = Math.round((before += ms) / all.value * width.value)
    return { level, from, wide: Math.max(1, to - from - 1) }
  })
})
/** Ticks of 1, 5 or 15 minutes, 1, 5 or 10 hours, at least 4px apart; every fourth, fifth or sixth is long. */
const STEPS = [[60_000, 5], [300_000, 6], [900_000, 4], [3_600_000, 5], [18_000_000, 4], [36_000_000, 5]] as const
const ticks = computed(() => {
  if (!all.value) return `M0 6.5h${width.value}`
  const [step, long] = STEPS.find(([ms]) => ms / all.value * width.value >= 4) ?? STEPS.at(-1)!
  return Array.from({ length: Math.floor(all.value / step) + 1 }, (_, i) => `M${Math.min(width.value - 1, Math.round(i * step / all.value * width.value)) + 0.5} 6v${i % long ? 4 : 9}`).join('')
})
</script>
<style>
.time-ruler { height: 30px; }
.time-ruler-ticks { fill: none; stroke: var(--ag-ink); }
.time-ruler rect { fill: var(--ag-zone); }
.time-ruler text { fill: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), var(--ag-paper)); font-size: 12px; text-anchor: middle; }
</style>
