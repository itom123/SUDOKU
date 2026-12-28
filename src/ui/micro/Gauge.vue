<template>
  <!-- A number as a vessel: each group of digits fills with ink from below by its share; above it stands a halftone in the outline.
       The drawing is larger than the digits, so it lets the pointer through to whatever lies there. -->
  <span class="gauge"><span class="sr-only">{{ value }}</span><span v-for="(part, i) in parts" :key="`${parts.length}-${i}`" aria-hidden="true" :data-part="travels && !i ? 'number' : undefined"><span class="gauge-part ink-gauge" :data-sign="part.sign || undefined" :style="{ '--share': part.share }"><GlitchValue :value="part.text" :runs="runs" /></span></span></span>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import GlitchValue from '../brand/GlitchValue.vue'

/** "3-6" with [0.42, 0.6]: the 3 is filled to 42 hundredths, the 6 to 60. A dash or a colon is a sign and no vessel. `runs`: see GlitchValue. `travels`: the first number, that of the level, goes from page to page. */
const props = defineProps<{ value: string; shares: readonly number[]; runs?: boolean; travels?: boolean }>()
const parts = computed(() => {
  let i = 0
  return props.value.split(/([-–:])/).filter(Boolean).map(text => { const sign = /[-–:]/.test(text); return { text, sign, share: sign ? 1 : Math.min(1, Math.max(0, props.shares[i++] ?? 1)) } })
})
</script>
<style>
.gauge { position: relative; display: inline-flex; line-height: 0.73; pointer-events: none; }
/* A line of 0.73 is as high as the digits. The ground reaches a little further on all sides, as their ink does. So the ink stands at their foot with the first
   hundredth, and at their head when they are full. */
.gauge-part { display: inline-block; line-height: 0.73; padding: 0.04em 0.03em; margin: -0.04em -0.03em; color: transparent; -webkit-text-stroke: max(1px, 0.012em) var(--gauge-ink, var(--ag-ink)); -webkit-background-clip: text; background-clip: text;
  background-image: linear-gradient(to top, var(--gauge-ink, var(--ag-ink)) calc(min(var(--share) * 100, 1) * 0.055em + var(--share) * 0.755em), transparent 0), radial-gradient(circle at center, var(--gauge-ink, var(--ag-ink)) 34%, transparent 38%); background-size: 100% 100%, max(3px, 0.034em) max(3px, 0.034em); }
.gauge-part[data-sign] { color: var(--gauge-ink, var(--ag-ink)); background: none; }
@media (forced-colors: active) { .gauge-part { forced-color-adjust: none; color: CanvasText; -webkit-text-stroke: 0; background: none; } }
@media print { .gauge-part { color: #000; background: none; } }
</style>
