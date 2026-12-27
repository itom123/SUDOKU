<template>
  <!-- What a pen writes, in one cell: a digit, notes in the places of the box, notes in a line, or a colour. -->
  <svg class="play-pen-sign" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path v-if="pen === 'digit'" d="M8 6.5L12.5 4V20M7.5 20H17.5" class="play-pen-stroke" />
    <path v-else-if="pen === 'corner'" :d="dots" />
    <path v-else-if="pen === 'centre'" d="M5 10.5h3v3h-3zM10.5 10.5h3v3h-3zM16 10.5h3v3h-3zM2 2h5v1.5h-3.5v3.5h-1.5zM22 22h-5v-1.5h3.5v-3.5h1.5zM22 2v5h-1.5v-3.5h-3.5v-1.5zM2 22v-5h1.5v3.5h3.5v1.5z" />
    <template v-else><path d="M3 3h5v18h-5z" /><path d="M10 3h11v18h-11z" opacity="0.28" /></template>
  </svg>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import type { Shape } from '../../engine/shape.ts'
import type { Pen } from '../../game/game.ts'

const props = defineProps<{ pen: Pen; shape: Shape }>()
/** As many dots as the box has cells, in its form. */
const dots = computed(() => {
  const { r, c } = props.shape, size = c > 4 ? 2 : 3, x = (at: number) => 3 + at * (18 - size) / (c - 1), y = (at: number) => 3 + at * (18 - size) / (r - 1)
  return Array.from({ length: r * c }, (_, i) => `M${x(i % c)} ${y(Math.floor(i / c))}h${size}v${size}h${-size}z`).join('')
})
</script>
<style>
.play-pen-sign { display: block; flex: none; fill: currentColor; }
.play-pen-stroke { fill: none; stroke: currentColor; stroke-width: 2.5; }
</style>
