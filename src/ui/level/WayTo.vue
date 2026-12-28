<template>
  <!-- A way to a day that the scale does not show, with its arrow in the direction in which it lies. -->
  <button type="button" class="way-to" :data-side="side" data-free :aria-label="listed(dayNamed(date), t(word))" :title="dayNamed(date)"><Icon v-if="side === 'left'" class="ink-go" data-to="back" name="chevronLeft" flush="left" /><span class="ink-line">{{ t(word) }}</span><Icon v-if="side === 'right'" class="ink-go" name="chevronRight" flush="right" /></button>
</template>
<script setup lang="ts">
import { listed, t, type Key } from '../../i18n/index.ts'
import Icon from '../parts/Icon.vue'
import { dayNamed } from './days.ts'

defineProps<{ date: string; word: Key; side: 'left' | 'right' }>()
</script>
<style>
.way-to { display: flex; align-items: center; gap: 4px; min-width: 44px; height: 44px; padding-inline: 16px; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); white-space: nowrap; pointer-events: auto; }
.way-to:focus-visible { outline-offset: -4px; }
/* In the columns of a wide window its ink stands on their edge. */
:is(.instrument-reading, .instrument-score) > .way-to { margin-inline: -16px; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
</style>
