<template>
  <!-- The board as it comes out of a printer: black on white, its givens and nothing else, with room to write. -->
  <div class="play-paper" aria-hidden="true">
    <p class="play-paper-head"><b>{{ id }}</b><span>{{ name }}</span><span>{{ rank }}</span></p>
    <svg :viewBox="`-0.06 -0.06 ${shape.n + 0.12} ${shape.n + 0.12}`"><path class="play-paper-thin" :d="lines.thin" /><path class="play-paper-thick" :d="lines.thick" />
      <text v-for="sign in signs" :key="sign.cell" :x="sign.x" :y="sign.y">{{ sign.text }}</text></svg>
    <p class="play-paper-foot">sudoku.a-v-a-n-t-g-a-r-d-e.com</p>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { symbol } from '../../engine/codec.ts'
import type { Shape } from '../../engine/shape.ts'

const props = defineProps<{ shape: Shape; givens: ArrayLike<number>; id: string; name: string; rank: string }>()
const lines = computed(() => {
  const { n, r, c } = props.shape, out = { thin: '', thick: '' }
  for (let i = 0; i <= n; i++) { out[i % c ? 'thin' : 'thick'] += `M${i} 0V${n}`; out[i % r ? 'thin' : 'thick'] += `M0 ${i}H${n}` }
  return out
})
const signs = computed(() => Array.from(props.givens, (digit, cell) => ({ cell, text: symbol(digit), x: cell % props.shape.n + 0.5, y: Math.floor(cell / props.shape.n) + 0.5 + 0.62 * 0.365 })).filter(sign => sign.text))
</script>
<style>
.play-paper { display: none; }
@media print {
  @page { margin: 16mm; }
  /* Paper is white, whatever the screen shows, and nothing but the board goes onto it. */
  html:has(.play-paper) { color-scheme: light; background: #fff; }
  html:has(.play-paper) body { min-height: 0; background: #fff; }
  .app:has(.play-paper) { display: block; height: auto; min-height: 0; padding: 0; overflow: visible; }
  .app:has(.play-paper) > :not(.play, :has(.play-paper)) { display: none; }
  .app :has(> .play) { position: static; overflow: visible; background: none; }
  main.play[data-layout] { display: block; height: auto; padding: 0; background: none; }
  .play > :not(.play-paper) { display: none !important; }
  .play > .play-paper { display: grid; justify-items: center; gap: 6mm; color: #000; break-inside: avoid; }
  .play-paper-head { display: flex; gap: 4mm; font-size: 12pt; line-height: 16pt; white-space: nowrap; }
  .play-paper > svg { width: min(100%, 178mm); height: auto; }
  .play-paper path { fill: none; stroke: #000; stroke-width: 0.012; }
  .play-paper .play-paper-thin { stroke: #888; }
  .play-paper .play-paper-thick { stroke-width: 0.045; stroke-linecap: square; }
  .play-paper text { font-size: 0.62px; font-weight: 700; text-anchor: middle; fill: #000; }
  .play-paper-foot { font-size: 9pt; white-space: nowrap; }
}
</style>
