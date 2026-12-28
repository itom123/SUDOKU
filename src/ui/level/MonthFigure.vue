<template>
  <!-- A month as a figure: a row for each week from Monday on, and each day as it stands on the ring. A played day is a full square, and one
       with a board under way has a frame in the colour of its level. It is drawn in the pixels of the window, so that its lines are as fine and
       its numbers as large as anywhere else. A press finds its day in data-day, for which each has a room that reaches as far as the next one. -->
  <span class="month-figure" aria-hidden="true"><svg :key="month" :data-arrive="moves || undefined">
    <g v-for="day in cells" :key="day.date" class="ink-flip" :data-day="day.date" :data-is="day.is" :data-zone="day.is === 'started' ? zoneOf(rungFor(day.date).rung) : undefined" :style="{ '--wait': scatter(day.at).toFixed(2), '--x': day.x, '--y': day.y }"><rect class="month-figure-room" /><rect /><text dy="0.365em">{{ day.at + 1 }}</text></g>
  </svg></span>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { cameBack } from '../app/router.ts'
import { rungFor } from '../app/session.ts'
import { scatter } from '../motion/scatter.ts'
import { daysOf, weekdayOf, weekIn } from './days.ts'
import { isOpenDay, stateOfDay } from './rung.ts'
import { zoneOf } from './zone.ts'

const props = defineProps<{ month: string }>()
/** Seven squares are as wide as the figure, which is square itself. Its rows stand in the middle, however many there are. */
const cells = computed(() => {
  const days = daysOf(props.month), top = (7 - weekIn(days.at(-1)!)) / 2
  return days.map((date, at) => ({ date, at, x: weekdayOf(date) - 1, y: top + weekIn(date) - 1, is: isOpenDay(date) ? stateOfDay(date) : 'locked' }))
})
/** On the way back the figure stands at once. Every other month that comes turns over. */
const moves = ref(!cameBack())
watch(() => props.month, () => { moves.value = true }, { flush: 'sync' })
</script>
<style>
.month-figure { display: grid; place-items: center; width: 100%; height: 100%; container-type: size; }
/* From one square to the next it is a whole number of pixels, and none of them stands at a share of the width: so all fall on the pixels in the same way, with 1 between them. */
.month-figure > svg { --pitch: round(down, 100cqmin / 7, 1px); width: calc(7 * var(--pitch)); height: calc(7 * var(--pitch)); overflow: visible; }
.month-figure g { translate: calc(var(--x) * var(--pitch)) calc(var(--y) * var(--pitch)); }
/* The line of a square lies inside it, however thick it is. */
.month-figure rect { --line: 1px; width: calc(var(--pitch) - 1px - var(--line)); height: calc(var(--pitch) - 1px - var(--line)); translate: calc((1px + var(--line)) / 2) calc((1px + var(--line)) / 2); fill: none; stroke: currentColor; stroke-width: var(--line); shape-rendering: crispEdges; }
.month-figure .month-figure-room { width: var(--pitch); height: var(--pitch); translate: none; stroke: none; pointer-events: all; }
/* Its digits are 0.73 high, and stand in the middle by that. */
.month-figure text { translate: calc(var(--pitch) / 2) calc(var(--pitch) / 2); fill: currentColor; font-size: clamp(11px, 5cqw, 16px); font-weight: 600; text-anchor: middle; pointer-events: none; }
.month-figure :is([data-is='done'], [data-is='clean']) > rect + rect { fill: currentColor; }
.month-figure :is([data-is='done'], [data-is='clean']) > text { fill: var(--ground, var(--ag-paper)); }
.month-figure [data-is='started'] > rect + rect { --line: clamp(2px, round(1.3cqw, 1px), 4px); stroke: var(--ag-zone); }
/* A closed day has the grey of a closed mark on the ring. */
.month-figure [data-is='locked'] > rect + rect { stroke: color-mix(in srgb, currentColor var(--ag-ink-off-share), transparent); }
.month-figure [data-is='locked'] > text { fill: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
/* In the small ring of a low window there is room for the squares alone. */
@container (max-width: 139px) { .month-figure text { display: none; } .month-figure [data-is='started'] > rect + rect { fill: var(--ag-zone); } }
</style>
