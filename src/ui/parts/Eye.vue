<template>
  <!-- Open while the password is seen. The upper lid comes down over the pupil until it lies on the lower one; then the lashes hang from it.
       It stands at the end of its field, and its corner touches that edge, as the ink of an Icon with flush does. -->
  <svg class="eye" width="20" height="20" viewBox="0.6 2 20 20" :data-open="open || undefined" aria-hidden="true" focusable="false">
    <path class="eye-lid" d="M4 12L7 8L10 6.5H14L17 8L20 12" /><path d="M4 12L7 16L10 17.5H14L17 16L20 12" /><circle class="eye-pupil" cx="12" cy="12" r="2.5" /><path class="eye-lashes" d="M7 16L5.5 18.5M12 17.5V20.5M17 16L18.5 18.5" />
  </svg>
</template>
<script setup lang="ts">
defineProps<{ open: boolean }>()
</script>
<style>
.eye { display: block; flex: none; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linejoin: miter; }
.eye > :is(.eye-lid, .eye-pupil) { vector-effect: non-scaling-stroke; transform-origin: 12px 12px; transition: transform var(--ink-small) var(--ag-ease), visibility 0s; }
.eye > .eye-pupil { transform-origin: 12px 17px; }
.eye:not([data-open]) > .eye-lid { transform: scaleY(-1); }
/* The lid presses the pupil flat, and only then it is gone and the lashes are seen. */
.eye:not([data-open]) > .eye-pupil { transform: scaleY(0); visibility: hidden; transition-delay: 0s, var(--ink-small); }
.eye > .eye-lashes { transition: visibility 0s var(--ink-small); }
.eye[data-open] > .eye-lashes { visibility: hidden; transition-delay: 0s; }
</style>
