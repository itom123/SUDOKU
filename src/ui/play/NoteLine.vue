<template>
  <!-- Under a large board on a small phone: the notes of the chosen cell in a size that can be read, each sign in a place of its own. -->
  <p class="play-note-line" :style="{ '--signs': shape.n }" aria-hidden="true"><span v-for="digit in shape.n" :key="digit" :data-on="has(notes, digit) || undefined" :data-barred="has(barred, digit) || undefined" :class="{ 'ink-shake': has(barred, digit) }">{{ has(notes, digit) ? symbol(digit) : '·' }}</span></p>
</template>
<script setup lang="ts">
import { symbol } from '../../engine/codec.ts'
import type { Shape } from '../../engine/shape.ts'
import { has } from './news.ts'

/** `barred`: those of the notes that are struck at this moment, because a digit on the board rules them out. */
defineProps<{ shape: Shape; notes: number; barred: number }>()
</script>
<style>
.play-note-line { flex: none; display: grid; grid-template-columns: repeat(var(--signs), minmax(0, 1fr)); height: 24px; margin-inline: 8px; font-size: 16px; line-height: 24px; text-align: center; }
.play-note-line > span { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), var(--ag-paper)); }
.play-note-line > [data-on] { color: var(--ag-ink); font-weight: 600; }
.play-note-line > [data-barred] { color: var(--ag-crit-ink); text-decoration: line-through; }
</style>
