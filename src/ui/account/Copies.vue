<template>
  <!-- Two copies of one board that grew apart, side by side. A tap keeps one. What only that one has carries the colour of the level. -->
  <Sheet :title="t('copiesTitle', { board: boardName(conflict.stage) })" fixed :data-zone="level ? zoneOf(level) : undefined">
    <p class="sheet-text">{{ t('copiesAsk') }}</p>
    <div class="copies">
      <button v-for="copy in copies" :key="copy.which" class="ink-press" type="button" @click="keep(copy.which)">
        <svg v-if="copy.board" viewBox="0 0 360 360" aria-hidden="true"><path :d="copy.ink" /><path class="copies-dots" :d="copy.dots" /><path class="copies-only" :d="copy.only" /></svg>
        <strong>{{ t(copy.which === 'here' ? 'copyHere' : 'copyOther') }}</strong>
        <span v-if="copy.board">{{ t('copyFilled', { n: copy.filled, all: copy.board.shape.size }) }}</span>
        <span>{{ clock(copy.elapsed) }}</span>
        <span class="copies-when">{{ moment(copy.at) }}</span>
      </button>
    </div>
  </Sheet>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { dayOf, placeOf } from '../../game/campaign.ts'
import { splitRun } from '../../game/run.ts'
import { peek, type Saved } from '../../game/save.ts'
import { localeTag, t } from '../../i18n/index.ts'
import { clock } from '../app/format.ts'
import { chooseCopy, type Conflict } from '../app/session.ts'
import { zoneOf } from '../level/zone.ts'
import { boardName } from './names.ts'
import Sheet from './Sheet.vue'

const props = defineProps<{ conflict: Conflict }>()
const level = computed(() => placeOf(props.conflict.stage)?.level ?? dayOf(props.conflict.stage)?.rung)
const boardIn = (state: string) => peek(splitRun(state).game)
const boards = computed(() => ({ here: boardIn(props.conflict.here.state), other: boardIn(props.conflict.other.state) }))
const copies = computed(() => (['here', 'other'] as const).map(which => {
  const board = boards.value[which], { elapsed, at } = props.conflict[which]
  return { which, elapsed, at, board, filled: board?.digits.filter(Boolean).length ?? 0, ...(board && drawing(board, boards.value[which === 'here' ? 'other' : 'here'])) }
}))
/** Givens fill their cells, the player's digits are small squares, empty cells dots, as in all figures of the game. */
function drawing({ shape: { n, size }, givens, digits }: Saved, rival: Saved | null) {
  const side = 360 / n, out = { ink: '', dots: '', only: '' }
  const square = (cell: number, share: number) => { const s = side * share, inset = (side - s) / 2; return `M${cell % n * side + inset} ${Math.floor(cell / n) * side + inset}h${s}v${s}h${-s}z` }
  for (let cell = 0; cell < size; cell++) {
    if (givens[cell]) out.ink += square(cell, 0.97)
    else if (!digits[cell]) out.dots += square(cell, 0.07)
    else out[rival && rival.digits[cell] !== digits[cell] ? 'only' : 'ink'] += square(cell, 0.48)
  }
  return out
}
/** It comes by itself, perhaps under a thumb that plays. What is pressed in its first moment was meant for the board, and would delete a copy unread. */
const since = performance.now()
function keep(which: 'here' | 'other'): void { if (performance.now() - since > 500) void chooseCopy(props.conflict, which) }
const moment = (at: number) => new Intl.DateTimeFormat(localeTag.value, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(at)
</script>
<style>
.copies { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); padding-bottom: 16px; }
.copies > button { display: grid; justify-items: center; align-content: start; padding: 16px; font-size: 12px; line-height: 16px; }
@media (hover: hover) { .copies > button:hover { background: var(--ag-hover); } }
.copies > button:focus-visible { outline-offset: -4px; }
.copies svg { width: 100%; max-width: 200px; margin-bottom: 12px; fill: currentColor; }
.copies-dots { opacity: 0.6; }
.copies-only { fill: var(--ag-zone); }
.copies strong { font-size: 16px; line-height: 24px; font-weight: 600; }
.copies-when { color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
/* On a phone that lies on its side the words stand beside the figure. */
@media (max-height: 480px) and (min-width: 640px) {
  .copies > button { grid-template: 1fr repeat(4, auto) 1fr / minmax(0, 1fr) minmax(0, 1fr); column-gap: 16px; justify-items: start; }
  .copies > button > * { grid-column: 2; }
  .copies svg { grid-area: 1 / 1 / 7 / 2; justify-self: end; max-width: 160px; margin: 0; }
  .copies > button > strong { grid-row: 2; } .copies > button > span { grid-row: 3; } .copies > button > span + span { grid-row: 4; } .copies > button > span + span + span { grid-row: 5; }
}
</style>
