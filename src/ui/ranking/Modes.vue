<template>
  <!-- How somebody plays: a bar of his runs, solid for strict, half tone for classic, an outline for guided. Of two players each has his name and his points in a line over his bar. -->
  <div class="modes" :data-two="bars.length > 1 || undefined">
    <template v-for="(bar, nth) in bars" :key="nth">
      <p v-if="bars.length > 1" class="modes-name"><component :is="bar.typed ? 'bdi' : 'span'">{{ bar.name }}</component><span>{{ bar.points }}</span><span class="sr-only">{{ listed(...bar.modes.map((count, i) => `${count} ${t(`rank.${MODES[i]!}`)}`)) }}</span></p>
      <p class="modes-bar" aria-hidden="true"><i v-for="(count, i) in bar.modes" :key="i" :data-mode="MODES[i]" :style="{ flexGrow: count }" :hidden="!count" /></p>
    </template>
    <p v-if="bars.length === 1" class="modes-words"><span v-for="(count, i) in bars[0]!.modes" :key="i">{{ count }} {{ t(`rank.${MODES[i]!}`) }}</span></p>
  </div>
</template>
<script setup lang="ts">
import { MODES } from '../../game/score.ts'
import { listed, t } from '../../i18n/index.ts'

/** `modes`: runs that count, strict, classic and guided. `typed`: the name is one that somebody has typed. */
defineProps<{ bars: readonly { name: string; typed?: boolean; points?: string; modes: readonly [number, number, number] }[] }>()
</script>
<style>
.modes { container-type: inline-size; display: grid; gap: 4px; width: 100%; }
.modes-bar { display: flex; gap: 2px; height: 16px; min-width: 0; }
.modes[data-two] > .modes-bar { height: 8px; }
.modes-bar > i { flex: 1 1 0; min-width: 4px; box-shadow: inset 0 0 0 1px currentColor; }
.modes-bar > [data-mode='strict'] { background: currentColor; }
/* A dot of the half tone is one pixel of the page, as in the tapes. */
.modes-bar > [data-mode='classic'] { box-shadow: none; background: repeating-conic-gradient(currentColor 0 25%, transparent 0 50%) 0 0 / 2px 2px; }
.modes-bar + .modes-name { margin-top: 4px; }
.modes-name { display: flex; justify-content: space-between; gap: 8px; white-space: nowrap; }
.modes-name > :first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.modes-name > :nth-child(2), .modes-words > :last-child { text-align: right; }
/* The one in the middle stands on the axis, whatever stands beside it. */
.modes-words { display: grid; grid-template-columns: 1fr auto 1fr; white-space: nowrap; }
@container (max-width: 250px) { .modes-words > span { grid-column: 1 / -1; text-align: right; } }
@media (forced-colors: active) { .modes-bar { forced-color-adjust: none; color: CanvasText; } }
</style>
