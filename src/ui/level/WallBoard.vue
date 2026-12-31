<template>
  <!-- One board of the wall. Ink rises in it with every cell that is filled: an untouched board is ink on paper, a finished one
       paper on ink, and one under way is both, cut at the height of its share. A closed board is only outlined. -->
  <component :is="closed ? 'button' : 'a'" class="tile" :class="{ 'ink-press': !closed }" v-bind="closed ? { type: 'button' } : { href: `/play/${stage.id}` }" :aria-label="spoken" :data-state="state" :style="{ '--n': n }">
    <span class="tile-face" :class="{ 'ink-gauge': inked }" :style="{ '--share': work.share.toFixed(3) }" aria-hidden="true">
      <svg class="tile-figure" :data-part="goes ? 'figure' : undefined" :viewBox="`0 0 ${n * 100} ${n * 100}`"><path v-for="(d, is) in dots" :key="is" class="tile-dots" :class="{ 'ink-gauge': !inked && is !== 'empty' }" :data-is="is" :d="d" /></svg>
      <span class="tile-foot" :data-long="time.length > 5 || undefined"><b>{{ stage.stage }}<i v-if="done" :data-clean="state === 'clean' || undefined" /></b><span>{{ time }}</span></span>
    </span>
    <template v-if="state === 'started'"><i v-for="corner in 4" :key="corner" class="tile-corner" :data-corner="corner" aria-hidden="true" /></template>
  </component>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import type { STAGES } from '../../data/boards.ts'
import { SHAPES } from '../../engine/shape.ts'
import { listed, t } from '../../i18n/index.ts'
import { stateOf } from '../app/session.ts'
import { timeOf, workOn } from './stage.ts'

/** `goes`: its figure goes along when the page changes. */
const props = defineProps<{ stage: (typeof STAGES)[number]; goes?: boolean }>()
const n = computed(() => SHAPES[props.stage.shape].n)
const state = computed(() => stateOf(props.stage.id)), closed = computed(() => state.value === 'locked'), done = computed(() => state.value === 'done' || state.value === 'clean'), inked = computed(() => done.value || state.value === 'started')
const work = computed(() => workOn(props.stage.id)), time = computed(() => timeOf(props.stage.id))
/**
 * A dot in the middle of each cell, set by a round pen: points without a length, whose size is the width of the line. So all dots of
 * one kind are one path, and still each of them can fill and shrink in its place. The ring of a closed board is a dot on a dot. A cell has
 * 100 units: with one, the browser draws the small dots as squares with round corners.
 */
const dots = computed(() => {
  let given = '', own = '', empty = ''
  const { written } = work.value
  Array.from(props.stage.givens, (sign, cell) => {
    const dot = `M${cell % n.value * 100 + 50} ${Math.floor(cell / n.value) * 100 + 50}h0`
    if (sign !== '.') given += dot; else if (written?.[cell]) own += dot; else empty += dot
  })
  return { empty, ...(own && { own }), given, ...(closed.value && { hole: given }) }
})
const spoken = computed(() => listed(props.stage.id, t(`state.${state.value}`), time.value))
</script>
<style>
.tile { position: relative; display: block; min-width: 0; min-height: 0; container-type: size; background: var(--ag-paper); color: var(--ag-ink); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: left; }
.tile:is([data-state='done'], [data-state='clean']) { color: var(--ag-paper); }
/* The number, the time and the outer cells stand on the same lines at the left and at the right. The column is as wide as the board, whatever
   stands at its foot. */
.tile-face { --ground: var(--ag-paper); --filled: var(--ag-ink); --inset: var(--edge); --top: 4px; --gap: 4px; --low: 4px; --lead: var(--ag-lead-caption); --side: min(100cqw - 2 * var(--inset), 100cqh - var(--top) - var(--gap) - var(--lead) - var(--low)); --cell: calc(var(--side) / var(--n));
  position: absolute; inset: 0; isolation: isolate; display: grid; grid-template: minmax(0, 1fr) var(--lead) / minmax(0, 1fr); row-gap: var(--gap); justify-items: center; align-items: center; padding: var(--top) var(--inset) var(--low); background: var(--ground); }
@container (min-height: 120px) { .tile-face { --top: 12px; --gap: 8px; --low: 12px; } }
.tile:is([data-state='done'], [data-state='clean']) > .tile-face { background: var(--filled); }
/* In a board under way the foot is ink from the first digit on; above it the ink climbs with the share. Its signs are white taken
   from the ground, which is ink on paper and paper on ink: so each of them turns over exactly where the ink ends. A finished board that
   arrives is the same, with ink that rises to the top. */
:is(.tile[data-state='started'], [data-arrive] .tile:is([data-state='done'], [data-state='clean'])) > .tile-face { --foot: calc(var(--gap) + var(--lead) + var(--low)); background: linear-gradient(to top, var(--filled) calc(var(--foot) + (100% - var(--foot)) * var(--share)), var(--ground) 0); }
:is(.tile[data-state='started'], [data-arrive] .tile:is([data-state='done'], [data-state='clean'])) > .tile-face > .tile-figure { color: #fff; mix-blend-mode: difference; }
.tile[data-state='started'] > .tile-face > .tile-foot { color: var(--ag-paper); }
.tile-figure { width: var(--side); aspect-ratio: 1; overflow: visible; }
/* The px are units of the drawing. Without them Safari before 16.4 takes the sum for nothing, and the board is empty. */
.tile-dots { --share: 1; fill: none; stroke: currentColor; stroke-linecap: round; stroke-width: calc(var(--share) * 10px); }
.tile-dots[data-is='own'] { stroke-width: calc(var(--share) * 40px); }
/* What is given rises out of the dots of an empty board. */
.tile-dots[data-is='given'] { stroke-width: max(10px, var(--share) * 77px); }
.tile[data-state='locked'] .tile-dots { stroke: var(--ag-off); transition: --share var(--ink-press) var(--ag-ease); }
.tile[data-state='locked'] .tile-dots[data-is='hole'] { stroke: var(--ground); stroke-width: calc(var(--share) * (0.77 * var(--cell) - 2px)); stroke-opacity: calc(var(--share) * 9); vector-effect: non-scaling-stroke; }
/* On arrival the boards follow each other in reading order: the ink rises in the finished ones and in the one under way, and in the others
   the dots fill. Figure, number and time stand from the first frame on. */
.tile .ink-gauge { --ink-shut: var(--ink-slide); }
[data-arrive] .tile .ink-gauge { animation-delay: calc(var(--wait) * var(--ink-spread)); }
/* Pressed, a closed board is not flooded: its dots turn to ink and shrink once. */
.tile[data-state='locked'][data-pressed] .tile-dots:not([data-is='hole']) { stroke: var(--ag-ink); }
.tile[data-state='locked'][data-pressed] .tile-dots { --share: 0.5; }
.tile-foot { display: flex; align-items: center; justify-content: space-between; width: 100%; }
.tile-foot > b { display: flex; align-items: center; gap: 8px; font-weight: 600; }
.tile[data-state='locked'] .tile-foot { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), var(--ag-paper)); }
.tile-foot i { width: 8px; height: 8px; border: 1.5px solid; border-radius: 50%; }
.tile-foot i[data-clean] { border-width: 4px; }
/* In a narrow board the ring stands closer to its number, and has no room beside a time with hours; beside any time where the words are large
   too. In one that is high as well, as six in a row beside the head of a low window, the time has a line of its own: there everything has
   room, and the figure is as wide as it can be. */
@container (max-width: 10.4em) { .tile-foot > b { gap: 4px; } }
@container (max-width: 9.7em) { .tile-foot[data-long] i { display: none; } }
@container (max-width: 7em) { .tile-foot i { display: none; } }
@container (max-width: 9.7em) and (max-aspect-ratio: 4 / 5) {
  .tile-face { --inset: 8px; --lead: calc(2 * var(--ag-lead-caption)); }
  .tile-foot { display: grid; grid-template-rows: 1fr 1fr; height: 100%; }
  .tile-foot > b { gap: 8px; }
  .tile-foot i, .tile-foot[data-long] i { display: block; }
}
@container (max-width: 5.2em) and (max-aspect-ratio: 4 / 5) { .tile-face { --inset: 4px; } }
@media (hover: hover) { .tile:hover > .tile-face { --ground: var(--ag-hover); --filled: var(--ag-ink-hover); } }
/* The flood of a press is ink on paper, paper on ink, and on a board that is both each where it belongs. */
.tile[data-state='started']::after { background: #fff; mix-blend-mode: difference; }
.tile:focus-visible { outline: none; }
.tile:focus-visible::before { content: ''; position: absolute; z-index: 1; inset: 3px; border: 3px double var(--ag-ink); outline: 3px solid var(--ag-paper); outline-offset: 0; }
.tile-corner { position: absolute; width: 20px; height: 20px; border: 0 solid var(--ag-zone); }
.tile-corner:is([data-corner='1'], [data-corner='2']) { top: 0; border-top-width: 4px; }
.tile-corner:is([data-corner='3'], [data-corner='4']) { bottom: 0; border-bottom-width: 4px; }
.tile-corner:is([data-corner='1'], [data-corner='3']) { left: 0; border-left-width: 4px; }
.tile-corner:is([data-corner='2'], [data-corner='4']) { right: 0; border-right-width: 4px; }
@media (forced-colors: active) { :is(.tile-face, .tile-corner) { forced-color-adjust: none; } }
</style>
