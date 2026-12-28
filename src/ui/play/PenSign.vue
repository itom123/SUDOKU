<template>
  <!-- A digit, a pencil for both kinds of notes, or a colour. The pencil is filled and reaches from 3 to 21 both ways: a lower one leaves sign and word below the middle of their tool. -->
  <svg class="play-pen-sign" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path v-if="pen === 'digit'" d="M8 6.5L12.5 4V20M7.5 20H17.5" class="play-pen-stroke" />
    <path v-else-if="pen === 'corner' || pen === 'centre'" d="M3 21L4 16L14 6L18 10L8 20ZM15.5 4.5L17 3H18L21 6V7L19.5 8.5Z" />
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
