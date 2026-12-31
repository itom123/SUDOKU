<template>
  <!-- A month as a figure: a row for each week from Monday on, and each day as it stands on the ring. A played day is a full field, and one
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
/** A month has six weeks at most, and so many rows have room in the figure. They stand in its middle, however many there are. */
const cells = computed(() => {
  const days = daysOf(props.month), top = (6 - weekIn(days.at(-1)!)) / 2
  return days.map((date, at) => ({ date, at, x: weekdayOf(date) - 1, y: top + weekIn(date) - 1, is: isOpenDay(date) ? stateOfDay(date) : 'locked' }))
})
/** On the way back the figure stands at once. Every other month that comes turns over. */
const moves = ref(!cameBack())
watch(() => props.month, () => { moves.value = true }, { flush: 'sync' })
</script>
<style>
.month-figure { display: grid; place-items: center; width: 100%; height: 100%; container-type: size; }
/* From one field to the next it is a whole number of pixels, and none of them stands at a share of the width: so all fall on the pixels in the same way, with 1 between them.
   A field is never higher than wide. On a phone there is more room beside the figure than in it, and a thumb needs it: there the fields are wider than high (MonthsPage.vue). */
.month-figure > svg { --across: round(down, 100cqw / 7, 1px); --down: min(round(down, 100cqh / 6, 1px), var(--across)); width: calc(7 * var(--across)); height: calc(6 * var(--down)); overflow: visible; }
@supports not (width: round(33.3%, 1px)) { .month-figure > svg { --across: calc(100cqw / 7); --down: min(100cqh / 6, var(--across)); } }
.month-figure g { translate: calc(var(--x) * var(--across)) calc(var(--y) * var(--down)); }
/* The line of a field lies inside it, however thick it is. */
.month-figure rect { --line: 1px; width: calc(var(--across) - 1px - var(--line)); height: calc(var(--down) - 1px - var(--line)); translate: calc((1px + var(--line)) / 2) calc((1px + var(--line)) / 2); fill: none; stroke: currentColor; stroke-width: var(--line); shape-rendering: crispEdges; }
.month-figure .month-figure-room { width: var(--across); height: var(--down); translate: none; stroke: none; pointer-events: all; }
/* Its digits are 0.73 high, and stand in the middle by that. */
.month-figure text { translate: calc(var(--across) / 2) calc(var(--down) / 2); fill: currentColor; font-size: clamp(11px, 5cqw, 16px); font-weight: 600; text-anchor: middle; pointer-events: none; }
.month-figure :is([data-is='done'], [data-is='clean']) > rect + rect { fill: currentColor; }
.month-figure :is([data-is='done'], [data-is='clean']) > text { fill: var(--ground, var(--ag-paper)); }
.month-figure [data-is='started'] > rect + rect { --line: clamp(2px, round(1.3cqmin, 1px), 4px); stroke: var(--ag-zone); }
/* A closed day has the grey of a closed mark on the ring. A browser that cannot mix it keeps the ink, and not an empty place. */
@supports (color: color-mix(in srgb, red, red)) {
  .month-figure [data-is='locked'] > rect + rect { stroke: color-mix(in srgb, currentColor var(--ag-ink-off-share), transparent); }
  .month-figure [data-is='locked'] > text { fill: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
}
/* In the small ring of a low window there is room for the squares alone. */
@container (max-width: 139px) { .month-figure text { display: none; } .month-figure [data-is='started'] > rect + rect { fill: var(--ag-zone); } }
</style>
