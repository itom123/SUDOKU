<template>
  <svg class="board-edge" :width="plan.seenWidth" :height="plan.seenHeight" aria-hidden="true" focusable="false">
    <!-- The frame of a window that shows a part of a board. It lies over the ground, so that rounding never opens a gap between
         them, and it carries what stands on the edge: finished rows and columns, and the frame of a chosen cell. -->
    <path :d="frameOf(plan) + bars" />
    <g v-if="chosen.length" :clip-path="`url(#${id})`">
      <clipPath :id="id"><path clip-rule="evenodd" :d="block(-plan.thick, -plan.thick, plan.seenWidth + 2 * plan.thick, plan.seenHeight + 2 * plan.thick) + block(0, 0, plan.seenWidth, plan.seenHeight)" /></clipPath>
      <path class="board-chosen" :transform="`translate(${-plan.x[at.col]!} ${-plan.y[at.row]!})`" :d="contour(shape, plan, chosen, chosen.at(-1))" />
    </g>
  </svg>
</template>
<script setup lang="ts">
import { useId } from 'vue'
import type { Shape } from '../../engine/shape.ts'
import { block, contour, frameOf, type Corner, type Plan } from './geometry.ts'

defineProps<{ shape: Shape; plan: Plan; at: Corner; chosen: readonly number[]; bars: string }>()
const id = useId()
</script>
<style>
.board-edge { --board-mark: var(--ag-zone); position: absolute; top: 0; left: 0; overflow: visible; pointer-events: none; fill: var(--ag-ink); shape-rendering: crispEdges; }
@media (prefers-contrast: more) { .board-edge, [data-zone] .board-edge { --board-mark: var(--ag-ink); } }
@media (forced-colors: active) { .board-edge, [data-zone] .board-edge { --board-mark: Highlight; fill: CanvasText; } }
</style>
