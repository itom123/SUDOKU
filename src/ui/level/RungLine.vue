<template>
  <!-- How hard the board is and why the player gets it, between the ways to an easier and a harder one. Left and right belong to the days, so these go down and up, as the mark on the ring does. -->
  <div class="rung-line" role="group" :aria-label="listed(t('days.level', { n: rung }), t(why))" :data-tall="tall || undefined" data-free @click.stop @focusout="asked = false">
    <button type="button" class="ink-press" :aria-disabled="rung <= 1 || undefined" :aria-label="t('days.easier')" :title="t('days.easier')" @click="turn(-1)"><Icon name="chevronDown" :size="20" :flush="tall ? 'left' : undefined" /></button>
    <p :aria-live="asked ? 'polite' : undefined"><b><GlitchValue :value="t('days.level', { n: rung })" /></b><span>{{ t(why) }}</span></p>
    <button type="button" class="ink-press" :aria-disabled="rung >= RUNGS.length || undefined" :aria-label="t('days.harder')" :title="t('days.harder')" @click="turn(1)"><Icon name="chevronUp" :size="20" /></button>
  </div>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { RUNGS } from '../../data/days.ts'
import { listed, t, type Key } from '../../i18n/index.ts'
import GlitchValue from '../brand/GlitchValue.vue'
import Icon from '../parts/Icon.vue'

/** `tall`: beside the ring of a wide window. There it hangs on the edge of its column, in two lines. */
const props = defineProps<{ rung: number; why: Key; tall?: boolean }>()
const emit = defineEmits<{ turn: [by: 1 | -1] }>()
/** A screen reader hears the new level when a press here has changed it. While the ring turns, the ring says it. */
const asked = ref(false)
/** At the first and at the last level an arrow has nothing to do, but it keeps the focus. */
function turn(by: 1 | -1): void { if (!RUNGS[props.rung - 1 + by]) return; asked.value = true; emit('turn', by) }
</script>
<style>
.rung-line { display: flex; align-items: center; justify-content: center; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); white-space: nowrap; cursor: default; }
.rung-line b { font-weight: 600; }
/* As wide as its longest words in this language, so that no arrow moves away from the finger that presses it once more. */
.rung-line > p { display: flex; justify-content: center; gap: 8px; min-width: calc(15ch + 8px); }
.rung-line > p:lang(zh) { min-width: 12.5ch; }
.rung-line > p:lang(ko) { min-width: 17ch; }
.rung-line > p > span { color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
.rung-line > button { flex: none; display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; }
.rung-line > button[aria-disabled] { color: color-mix(in srgb, currentColor var(--ag-ink-off-share), transparent); cursor: default; }
.rung-line > button:focus-visible { outline-offset: -4px; }
@media (hover: hover) { .rung-line > button:not([aria-disabled]):hover { background: var(--ag-hover); } }
.rung-line[data-tall] { width: max-content; margin: 8px 0 0 -12px; justify-content: flex-start; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); pointer-events: auto; }
.rung-line[data-tall] > button:first-child { justify-content: flex-start; padding-left: 12px; }
.rung-line[data-tall] > p { display: grid; justify-content: start; gap: 0; min-width: 8ch; }
.rung-line[data-tall] > p:lang(zh) { min-width: 6.5ch; }
.rung-line[data-tall] > p:lang(ko) { min-width: 9.5ch; }
</style>
