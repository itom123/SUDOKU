<template>
  <!-- How the time will count: a tick for each tenth of par, a long one at par in the middle. Ink runs along it with the clock. -->
  <svg class="play-tempo ink-ticks" height="10" aria-hidden="true" focusable="false">
    <template v-if="par">
      <line v-for="i in 21" :key="i" :x1="`${(i - 1) * 5}%`" :x2="`${(i - 1) * 5}%`" y1="0" :y2="i === 11 ? 10 : 5" :data-past="share * 20 >= i - 1 || i === 11 || undefined" />
      <rect :width="`${share * 100}%`" height="2" />
    </template>
  </svg>
</template>
<script setup lang="ts">
import { computed } from 'vue'

/** Both in ms; `par` is 0 while nobody knows how hard the board is. */
const props = defineProps<{ elapsed: number; par: number }>()
const share = computed(() => (props.par ? Math.min(1, props.elapsed / props.par / 2) : 0))
</script>
<style>
.play-tempo { display: block; width: 100%; height: 10px; overflow: visible; shape-rendering: crispEdges; }
.play-tempo > line { stroke: color-mix(in srgb, var(--ag-ink) 34%, var(--ag-paper)); }
.play-tempo > line[data-past] { stroke: var(--ag-ink); }
.play-tempo > rect { fill: var(--ag-ink); }
</style>
