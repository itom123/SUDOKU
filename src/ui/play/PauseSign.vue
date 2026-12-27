<template>
  <!-- Two bars while the clock runs. Paused they run together into the arrow that goes on. -->
  <i class="play-sign" :data-on="paused || undefined" aria-hidden="true" />
</template>
<script setup lang="ts">
defineProps<{ paused: boolean }>()
</script>
<style>
.play-sign { flex: none; display: inline-block; width: 8px; height: 9px; background: currentColor; clip-path: polygon(0 0, 37.5% 0, 37.5% 50%, 62.5% 50%, 62.5% 0, 100% 0, 100% 100%, 62.5% 100%, 62.5% 50%, 37.5% 50%, 37.5% 100%, 0 100%); transition: clip-path var(--ink-small) var(--ag-ease); }
.play-sign[data-on] { clip-path: polygon(0 0, 50% 25%, 50% 25%, 50% 25%, 50% 25%, 100% 50%, 100% 50%, 50% 75%, 50% 75%, 50% 75%, 50% 75%, 0 100%); }
@media (forced-colors: active) { .play-sign { forced-color-adjust: none; background: CanvasText; } }
</style>
