<template>
  <!-- The mark of the lessons: four corners joined to one figure. -->
  <svg class="lesson-mark" :width="size" :height="size" viewBox="0 0 24 24" aria-hidden="true"><path d="M1 1h7v7h-7zM16 16h7v7h-7z" fill="currentColor" /><path d="M16.75 1.75h5.5v5.5h-5.5zM1.75 16.75h5.5v5.5h-5.5zM9.5 4.5h6M9.5 19.5h6M4.5 9.5v6M19.5 9.5v6" fill="none" stroke="currentColor" stroke-width="1.5" /></svg>
</template>
<script setup lang="ts">
withDefaults(defineProps<{ size?: number }>(), { size: 24 })
</script>
<style>.lesson-mark { display: block; flex: none; }</style>
