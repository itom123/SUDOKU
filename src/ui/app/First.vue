<template>
  <!-- The first picture, until a page is here: the mark at its place, and on the ring the hub at its own. index.html draws the same before
       any script has come, and public/theme.js says there which page it will be. So nothing jumps, and a slow line shows no empty paper. -->
  <div class="first" aria-hidden="true"><AgMark v-if="mark" class="first-mark" :size="46" decorative /><i class="first-hub" /></div>
</template>
<script setup lang="ts">
import AgMark from '../brand/AgMark.vue'

/** `mark`: no top line has drawn it. */
defineProps<{ mark?: boolean }>()
</script>
<style>
/* Fixed, in the file and in the shell alike: a height that only a flex column gives is none for the units of a container in Chromium. */
.first { position: fixed; inset: 60px 0 0; container-type: size; }
.first-mark { position: absolute; left: 50%; top: -28px; translate: -50% -50%; fill: currentColor; }
@media (max-height: 520px) { .first { inset: 48px 0 0; } .first-mark { top: -22px; } }
/* A page with a line of its own has the mark in it. */
:root[data-first='line'] .first { inset: 0; }
:root[data-first='line'] .first-mark { top: 24px; }
@media (max-height: 559px) and (min-width: 560px) { :root[data-first='line'] .first-mark { top: 22px; } }
/* The places of Instrument.vue. */
.first-hub { display: none; position: absolute; left: 50%; translate: -50% 0; width: calc(408 * var(--s)); aspect-ratio: 1; border-radius: 50%; background: var(--ag-ink); --s: min(100cqw / 390, 100cqh * 0.43 / 300, 1.9px); bottom: calc(-260 * var(--s)); }
.first-hub::before { content: ''; position: absolute; inset: calc(-42 * var(--s)); border: 1px solid var(--ag-wall); border-radius: 50%; }
:root[data-first='ring'] .first-hub { display: block; }
@container (min-aspect-ratio: 1201 / 1000) and (min-width: 560px) { .first-hub { --s: min((100cqh - 40px) / 796, 100cqw / 1180); bottom: calc(24px + 194 * var(--s)); } }
@container (min-aspect-ratio: 1201 / 1000) and (min-width: 560px) and (max-height: 519.9px) { .first-hub { --s: min((100cqh - 12px) / 720, 100cqw / 1180); bottom: calc(6px + 156 * var(--s)); } }
/* Without scripts nothing would come of it. */
@media (scripting: none) { .first .first-hub { display: none; } }
.first-words { position: fixed; inset: 0; display: grid; place-content: center; gap: 16px; padding: 16px; font-size: 16px; line-height: 24px; text-align: center; }
</style>
