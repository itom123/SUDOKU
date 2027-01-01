<template>
  <!-- A number as a vessel: each group of digits fills with ink from below by its share; above it stands a halftone in the outline.
       The drawing is larger than the digits, so it lets the pointer through to whatever lies there. -->
  <span v-if="plain" class="gauge"><span class="gauge-part ink-gauge" :style="{ '--share': inkOf(shares[0] ?? 1), '--rest': inkOf(shares[0] ?? 1) }"><span :data-shown="value">{{ value }}</span></span></span>
  <span v-else class="gauge"><span class="sr-only">{{ value }}</span><span v-for="(part, i) in parts" :key="`${parts.length}-${i}`" aria-hidden="true" :data-part="travels && !i ? 'number' : undefined"><span class="gauge-part ink-gauge" :data-sign="part.sign || undefined" :style="{ '--share': part.ink, '--rest': part.ink }"><GlitchValue :value="part.text" :runs="runs" /></span></span></span>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import GlitchValue from '../brand/GlitchValue.vue'

/** "3-6" with [0.42, 0.6]: the 3 is filled to 42 hundredths, the 6 to 60. A dash or a colon is a sign and no vessel. `runs`: see GlitchValue. `travels`: the first number, that of the level, goes from page to page. A number with more parts, as when 7 becomes 3:38, is a new one and never half of the old. `plain`: one whole number in a list, which stands at once and is no second text for a reader. */
const props = defineProps<{ value: string; shares: readonly number[]; runs?: boolean; travels?: boolean; plain?: boolean }>()
/** How much of the vessel is ink. The digits begin 40 thousandths of their size over its foot, and are 730 high. What has begun shows there, and only what is full reaches their head. */
const inkOf = (share: number): number => (share <= 0 ? 0 : share >= 1 ? 1 : (0.04 + 0.73 * Math.min(0.92, Math.max(0.08, share))) / 0.81)
const parts = computed(() => {
  let i = 0
  return props.value.split(/([-–:])/).filter(Boolean).map(text => { const sign = /[-–:]/.test(text); return { text, sign, ink: sign ? 1 : inkOf(props.shares[i++] ?? 1) } })
})
</script>
<style>
.gauge { position: relative; display: inline-flex; line-height: 0.73; pointer-events: none; }
/* A line of 0.73 is as high as the digits. The ground reaches a little further on all sides, as their ink does. Its dots stand whole pixels apart, so that all of
   them are alike, and the ink comes to rest between two rows of them, so that it cuts none: --rest is the share that will be, --share the one on the way to it. In
   'AG Digits' every sign has one outline; that of the text font crosses itself in the 3, the 5 and the 8. --vessel: its ink on a ground of ink. */
.gauge-part { --dot: max(3px, round(0.034em, 1px)); --free: calc(round((1 - var(--rest)) * 0.81em, var(--dot)) + (var(--rest) - var(--share)) * 0.81em); position: relative; display: inline-block; font-family: 'AG Digits', var(--ag-font); line-height: 0.73; padding: 0.04em 0.03em; margin: -0.04em -0.03em; color: transparent; -webkit-background-clip: text; background-clip: text;
  background-image: linear-gradient(transparent var(--free), var(--vessel, var(--ag-ink)) 0), radial-gradient(circle at center, var(--vessel, var(--ag-ink)) 34%, transparent 38%); background-size: 100% 100%, var(--dot) var(--dot); }
@supports not (width: round(33.3%, 1px)) { .gauge-part { --dot: max(3px, 0.034em); --free: calc((1 - var(--share)) * 0.81em); } }
.gauge-part[data-sign] { color: var(--ag-ink); background: none; }
/* The outline lies over it, as the same signs once more. As a part of the signs that cut the ground it would let the dots show at its outer edge. */
.gauge-part [data-shown]::after { content: attr(data-shown); position: absolute; top: 0.04em; left: 0.03em; color: transparent; -webkit-text-stroke: max(1px, 0.012em) var(--vessel, var(--ag-ink)); }
/* A sign that moves by itself has left the ground, and stands there empty. So a vessel slips as one whole thing, and throws no shadow. */
.gauge-part:has(> [data-kind='slice']) { transform: translateX(2px); }
.gauge-part:has(> [data-kind='slice-back']) { transform: translateX(-2px); }
.gauge-part > .glitch-value[data-kind] > [data-shown] { transform: none; text-shadow: none; }
@media (forced-colors: active) { .gauge-part { forced-color-adjust: none; color: CanvasText; background: none; } }
@media print { .gauge-part { color: #000; background: none; } }
@media print, (forced-colors: active) { .gauge-part [data-shown]::after { content: none; } }
</style>
