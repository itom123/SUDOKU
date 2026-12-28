<template>
  <svg class="icon" :width="size" :height="size" :viewBox="`${from} 2 20 20`" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    <path :d="iconPaths[name]" />
  </svg>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { iconPaths, inkOf, type IconName } from './iconPaths.ts'

/** `flush`: the icon stands at the edge of a page, or begins a line that is centred, and it is its ink that touches the edge of its box on this side, not the air round it. */
const props = withDefaults(defineProps<{ name: IconName; size?: number; flush?: 'left' | 'right' }>(), { size: 16 })
const from = computed(() => (props.flush === 'left' ? inkOf(props.name)[0] : props.flush === 'right' ? inkOf(props.name)[1] - 20 : 2))
</script>
<style>.icon { display: block; flex: none; }</style>
