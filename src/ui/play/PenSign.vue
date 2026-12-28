<template>
  <!-- What a pen writes, in one cell: a digit, notes in the places of the box, notes in a line, or a colour. -->
  <svg class="play-pen-sign" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path v-if="pen === 'digit'" d="M8 6.5L12.5 4V20M7.5 20H17.5" class="play-pen-stroke" />
    <path v-else-if="pen === 'corner' || pen === 'centre'" d="M4 17.5L4 20L6.5 19.5L18.5 7.5L15.5 4.5L4 16ZM14 6L18 10" />
    <template v-else><path d="M3 3h5v18h-5z" /><path d="M10 3h11v18h-11z" opacity="0.28" /></template>
  </svg>
</template>
<script setup lang="ts">
import type { Pen } from '../../game/game.ts'

defineProps<{ pen: Pen }>()
</script>
<style>
.play-pen-sign { display: block; flex: none; fill: currentColor; }
.play-pen-stroke { fill: none; stroke: currentColor; stroke-width: 2.5; }
</style>
