<template>
  <!-- One board of the wall. Ink rises in it with every cell that is filled: an untouched board is ink on paper, a finished one
       paper on ink, and one under way is both, cut at the height of its share. A closed board is only outlined. -->
  <component :is="closed ? 'button' : 'a'" class="tile" :class="{ 'ink-press': !closed }" v-bind="closed ? { type: 'button' } : { href: `/play/${stage.id}` }" :aria-label="spoken" :data-state="state" :style="{ '--n': n }">
    <span class="tile-face" :class="arrives && { 'ink-flood': done, 'ink-gauge': state === 'started' }" :style="{ '--share': work.share.toFixed(3) }" aria-hidden="true">
      <svg class="tile-figure" :data-part="goes ? 'figure' : undefined" :viewBox="`0 0 ${n} ${n}`"><path v-for="(d, is) in dots" :key="is" class="tile-dots" :class="{ 'ink-gauge': arrives && !done && state !== 'started' && is !== 'empty' }" :data-is="is" :d="d" /></svg>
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

/** `arrives`: it takes part in the movement of the wall on arrival, at its turn `--wait`. `goes`: its figure goes along when the page changes. */
const props = defineProps<{ stage: (typeof STAGES)[number]; arrives?: boolean; goes?: boolean }>()
const n = computed(() => SHAPES[props.stage.shape].n)
const state = computed(() => stateOf(props.stage.id)), closed = computed(() => state.value === 'locked'), done = computed(() => state.value === 'done' || state.value === 'clean')
const work = computed(() => workOn(props.stage.id)), time = computed(() => timeOf(props.stage.id))
/**
 * A dot in the middle of each cell, set by a round pen: points without a length, whose size is the width of the line. So all dots of
 * one kind are one path, and still each of them can fill and shrink in its place. The ring of a closed board is a dot on a dot.
 */
const dots = computed(() => {
  let given = '', own = '', empty = ''
  const { written } = work.value
  Array.from(props.stage.givens, (sign, cell) => {
    const dot = `M${cell % n.value + 0.5} ${Math.floor(cell / n.value) + 0.5}h0`
    if (sign !== '.') given += dot; else if (written?.[cell]) own += dot; else empty += dot
  })
  return { empty, ...(own && { own }), given, ...(closed.value && { hole: given }) }
})
const spoken = computed(() => listed(props.stage.id, t(`state.${state.value}`), time.value))
</script>
<style>
.tile { position: relative; display: block; min-width: 0; min-height: 0; container-type: size; background: var(--ag-paper); color: var(--ag-ink); font-size: 12px; line-height: 16px; text-align: left; }
.tile:is([data-state='done'], [data-state='clean']) { color: var(--ag-paper); }
/* The number, the time and the outer cells stand on the same lines at the left and at the right. */
.tile-face { --ground: var(--ag-paper); --filled: var(--ag-ink); --inset: var(--edge); --top: 4px; --gap: 4px; --low: 4px; --lead: 16px; --side: min(100cqw - 2 * var(--inset), 100cqh - var(--top) - var(--gap) - var(--lead) - var(--low)); --cell: calc(var(--side) / var(--n));
  position: absolute; inset: 0; isolation: isolate; display: grid; grid-template-rows: minmax(0, 1fr) var(--lead); row-gap: var(--gap); justify-items: center; align-items: center; padding: var(--top) var(--inset) var(--low); background: var(--ground); }
@container (min-height: 120px) { .tile-face { --top: 12px; --gap: 8px; --low: 12px; } }
.tile:is([data-state='done'], [data-state='clean']) > .tile-face { background: var(--filled); }
/* In a board under way the foot is ink from the first digit on; above it the ink climbs with the share. Its signs are white taken
   from the ground, which is ink on paper and paper on ink: so each of them turns over exactly where the ink ends. */
.tile[data-state='started'] > .tile-face { --foot: calc(var(--gap) + var(--lead) + var(--low)); background: linear-gradient(to top, var(--filled) calc(var(--foot) + (100% - var(--foot)) * var(--share)), var(--ground) 0); }
.tile[data-state='started'] > .tile-face > .tile-figure { color: #fff; mix-blend-mode: difference; }
.tile[data-state='started'] > .tile-face > .tile-foot { color: var(--ag-paper); }
.tile-figure { width: var(--side); aspect-ratio: 1; overflow: visible; }
.tile-dots { --share: 1; fill: none; stroke: currentColor; stroke-linecap: round; stroke-width: calc(var(--share) * 0.1); }
.tile-dots[data-is='own'] { stroke-width: calc(var(--share) * 0.4); }
/* What is given rises out of the dots of an empty board. */
.tile-dots[data-is='given'] { stroke-width: max(0.1, var(--share) * 0.77); }
.tile[data-state='locked'] .tile-dots { stroke: color-mix(in srgb, var(--ag-ink) var(--ag-ink-off-share), var(--ag-paper)); transition: --share var(--ink-press) var(--ag-ease); }
.tile[data-state='locked'] .tile-dots[data-is='hole'] { stroke: var(--ground); stroke-width: calc(var(--share) * (0.77 * var(--cell) - 2px)); stroke-opacity: calc(var(--share) * 9); vector-effect: non-scaling-stroke; }
/* On arrival the boards follow each other in reading order: the ink of a finished one rises from below, that of the one under way up to
   its share, and in the others the dots fill. */
.tile :is(.ink-flood, .ink-gauge) { --ink-shut: var(--ink-slide); }
[data-arrive] .tile .ink-gauge { animation-delay: calc(var(--wait) * var(--ink-spread)); }
/* Pressed, a closed board is not flooded: its dots turn to ink and shrink once. */
.tile[data-state='locked'][data-pressed] .tile-dots:not([data-is='hole']) { stroke: var(--ag-ink); }
.tile[data-state='locked'][data-pressed] .tile-dots { --share: 0.5; }
.tile-foot { display: flex; align-items: center; justify-content: space-between; width: 100%; }
.tile-foot > b { display: flex; align-items: center; gap: 8px; font-weight: 600; }
.tile[data-state='locked'] .tile-foot { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), var(--ag-paper)); }
.tile-foot i { width: 8px; height: 8px; border: 1.5px solid; border-radius: 50%; }
.tile-foot i[data-clean] { border-width: 4px; }
/* A narrow board has no room for the ring beside a time with hours. */
@container (max-width: 125px) { .tile-foot[data-long] i { display: none; } }
/* Nor has one on a small phone that lies on its side, between its camera and its other edge. */
@container (max-width: 79px) { .tile-face { --inset: 4px; } .tile-foot i { display: none; } }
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
@media (forced-colors: active) { .tile-face { forced-color-adjust: none; } .tile { --ag-ink: CanvasText; --ag-paper: Canvas; --ag-zone: Highlight; } }
</style>
