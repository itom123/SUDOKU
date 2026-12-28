<template>
  <!-- A sign over a small word, without a box. What can be switched on has both of them twice, in ink and in paper: the ink runs over the
       field from the touched point, and they turn over exactly where it has come. -->
  <button type="button" class="play-tool ink-press" :data-on="on || undefined" :data-again="again || undefined" @pointerdown="again = Boolean(on)">
    <span class="play-tool-face"><slot /><span>{{ word }}</span></span>
    <span v-if="on !== undefined" class="play-tool-face play-tool-ink" data-copy aria-hidden="true"><slot /><span>{{ word }}</span></span>
  </button>
</template>
<script setup lang="ts">
import { ref } from 'vue'

/** `on` is left out where nothing can be switched. */
withDefaults(defineProps<{ word: string; on?: boolean }>(), { on: undefined })
/** The finger came down on ink. Then the answer to it is paper, and stays that until the next one, also when the ink runs out meanwhile. */
const again = ref(false)
</script>
<style>
.play-tool { display: grid; min-width: 0; color: inherit; font-size: var(--word); line-height: var(--lead); white-space: nowrap; }
.play-tool-face { grid-area: 1 / 1; display: grid; justify-items: center; align-content: center; gap: 4px; min-width: 0; padding-top: var(--sink); }
/* The ink lies over the line of the focus as well, so it has the same line once more, in paper: that turns over with the words. */
.play-tool-ink { background: var(--ag-ink); color: var(--ag-paper); outline: inherit; outline-color: currentcolor; outline-offset: inherit; clip-path: circle(0px at var(--press-x, 50%) var(--press-y, 50%)); transition: clip-path var(--ink-small) var(--ag-ease); }
.play-tool[data-on] > .play-tool-ink { clip-path: circle(calc(var(--press-r, 100%) + 1px) at var(--press-x, 50%) var(--press-y, 50%)); }
.play-tool[data-again]::after { background: var(--ag-paper); }
.play-tool[aria-disabled] { cursor: default; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-off-share), var(--ag-paper)); }
@media (hover: hover) { .play-tool:not([aria-disabled], [data-on]):hover { background: var(--ag-hover); } }
.play-tool:focus-visible { outline-offset: -4px; }
@media (forced-colors: active) { .play-tool-ink { forced-color-adjust: none; background: Highlight; color: HighlightText; } }
</style>
