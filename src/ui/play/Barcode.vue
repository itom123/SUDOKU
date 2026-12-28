<template>
  <!-- The run from its first second to its last: a bar for each digit when it was written, the last one in the colour of the level.
       Under the line a ruler of minutes, par as its longest tick, and a short stroke for each slip. -->
  <svg ref="root" class="play-barcode ink-ticks" height="48" aria-hidden="true" focusable="false">
    <template v-if="width"><path :d="drawing.bars" /><path class="play-barcode-last" :d="drawing.last" /><path class="play-barcode-ruler" :d="drawing.ruler" /><path :d="drawing.par" /><path class="play-barcode-slip" :d="drawing.slips" /></template>
  </svg>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { slipsOf, type Run } from '../../game/run.ts'

const props = defineProps<{ run: Run; solution: ArrayLike<number>; elapsed: number; /** Ms; 0 when nobody knows it. */ par: number }>()
const root = ref<SVGSVGElement | null>(null), width = ref(0)
let eye: ResizeObserver | undefined
onMounted(() => { eye = new ResizeObserver(([entry]) => { width.value = Math.floor(entry!.contentRect.width) }); eye.observe(root.value!) })
onBeforeUnmount(() => eye?.disconnect())

const TALL = 32, BAR = 2, MINUTE = 60_000
const drawing = computed(() => {
  const { run: { log, mode }, solution, elapsed, par } = props, block = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`
  /** Where the mark of a moment stands. One that is wider than a bar reaches back at the end of the run, and not over the edge. */
  const at = (ms: number, wide = BAR) => Math.min(Math.round(ms / Math.max(1, elapsed) * (width.value - BAR)), width.value - wide)
  const written = log.filter(({ digit }) => digit), last = written.at(-1), step = [1, 2, 5, 10, 30, 60].find(step => at(step * MINUTE) >= 5) ?? 60
  let ruler = ''
  for (let i = 0; i * step * MINUTE <= elapsed; i++) ruler += block(at(i * step * MINUTE), TALL + 3, 1, i % 5 ? 3 : 6)
  return {
    bars: written.slice(0, -1).map(entry => block(at(entry.at), 0, BAR, TALL)).join(''), last: last ? block(at(last.at, BAR + 1), 0, BAR + 1, TALL) : '', ruler,
    par: par && par < elapsed ? block(at(par), TALL + 3, 1, 9) : '', slips: slipsOf(log, solution, mode).map(entry => block(at(entry.at, BAR + 1), TALL + 3, BAR + 1, 9)).join(''),
  }
})
</script>
<style>
.play-barcode { display: block; width: 100%; height: 48px; overflow: visible; fill: currentColor; shape-rendering: crispEdges; }
.play-barcode-last { fill: var(--ag-zone); }
.play-barcode-ruler { opacity: 0.6; }
.play-barcode-slip { fill: var(--ag-zone-money); }
</style>
