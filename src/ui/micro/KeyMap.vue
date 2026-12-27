<template>
  <!-- Beside a digit on the pad: the boxes of the board in their places. Full where the box has the digit, a dot where it is missing. -->
  <svg class="key-map" :viewBox="`0 0 ${across * 6} ${down * 6}`" :width="across * 6" :height="down * 6" aria-hidden="true"><path :d="path" /></svg>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import type { Shape } from '../../engine/shape.ts'

/** `boxes`: a bit mask of the boxes that hold the digit. */
const props = defineProps<{ shape: Shape; boxes: number }>()
const across = computed(() => props.shape.n / props.shape.c), down = computed(() => props.shape.n / props.shape.r)
const path = computed(() => Array.from({ length: props.shape.n }, (_, box) => {
  const x = box % across.value * 6, y = Math.floor(box / across.value) * 6
  return props.boxes & (1 << box) ? `M${x} ${y}h5v5h-5z` : `M${x + 2} ${y + 2}h1v1h-1z`
}).join(''))
</script>
<style>.key-map { display: block; fill: currentColor; shape-rendering: crispEdges; }</style>
