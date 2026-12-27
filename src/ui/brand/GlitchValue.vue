<template>
  <span class="glitch-value" :data-kind="frame?.kind"><span class="sr-only">{{ value }}</span><span aria-hidden="true"><template v-if="frame"><span v-for="(cell, i) in frame.cells" :key="i" :class="{ 'glitch-noise': cell.noise }">{{ cell.char }}</span></template><template v-else>{{ value }}</template></span></span>
</template>
<script setup lang="ts">
import { onBeforeUnmount, shallowRef, watch } from 'vue'
import { glitchFrames, landingFrames, type GlitchFrame } from './glitchValue.ts'

/**
 * A value that changes with a quarter of a second of ASCII noise. The words themselves never change for a screen reader.
 * `runs`: one value follows the other faster than that, as while a ring is turned. Then each of them stands at once and can
 * be read, and the last one slips into its place.
 */
const props = defineProps<{ value: string; runs?: boolean }>()
const frame = shallowRef<GlitchFrame | null>(null)
let timer = 0, turn = 0, ran = false
function play(frames: GlitchFrame[]) {
  clearTimeout(timer)
  if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { frame.value = null; return }
  const show = (i: number) => { frame.value = frames[i] ?? null; if (frames[i]) timer = window.setTimeout(show, frames[i]!.ms, i + 1) }
  show(0)
}
watch(() => props.value, (next, before) => { ran = Boolean(props.runs); play(ran ? [] : glitchFrames(before, next, turn++)) })
watch(() => props.runs, runs => { if (!runs && ran) { ran = false; play(landingFrames(props.value)) } })
onBeforeUnmount(() => clearTimeout(timer))
</script>
<style>
.glitch-value { display: inline-block; white-space: pre; }
.glitch-value > span:last-child { display: inline-block; }
.glitch-value[data-kind='slice'] > span:last-child { transform: translateX(2px); text-shadow: -2px 0 var(--ag-zone-money), 2px 0 var(--ag-zone-connect); }
.glitch-value[data-kind='slice-back'] > span:last-child { transform: translateX(-2px); text-shadow: 2px 0 var(--ag-zone-money), -2px 0 var(--ag-zone-connect); }
</style>
