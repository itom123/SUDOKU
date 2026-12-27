<template>
  <div class="locator" role="group" :aria-label="say('viewMove')" :style="{ '--reach': `${Math.max(0, 44 - height)}px` }" @mousedown.prevent>
    <!-- The strip under the close view: four ways to move without dragging, and a map of the board in its middle. The keyboard
         moves the view with the cursor, so the strip adds no tab stops. -->
    <i v-for="line in 4" :key="line" class="locator-line" :style="{ gridColumn: line + 1 }" />
    <button v-for="(way, i) in WAYS.slice(0, 2)" :key="way.word" type="button" tabindex="-1" :style="{ gridArea: `1 / ${i + 1}` }" :aria-label="say(way.word)" :aria-disabled="!can(way) || undefined" @click="go(way)"><Icon :name="way.icon" /></button>
    <div class="locator-map" role="img" :aria-label="say('viewNow', { top: row + 1, bottom: row + down, left: col + 1, right: col + across })">
      <svg :width="map.width" :height="map.height" aria-hidden="true" focusable="false"><rect v-for="box in map.boxes" :key="box.key" :data-state="box.state" :x="box.x" :y="box.y" :width="map.wide" :height="map.high" /></svg>
    </div>
    <button v-for="(way, i) in WAYS.slice(2)" :key="way.word" type="button" tabindex="-1" :style="{ gridArea: `1 / ${i + 4}` }" :aria-label="say(way.word)" :aria-disabled="!can(way) || undefined" @click="go(way)"><Icon :name="way.icon" /></button>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import type { Shape } from '../../engine/shape.ts'
import Icon from '../parts/Icon.vue'
import { floorTo, roundTo, rulesAt, stopsOf, windowOf } from './geometry.ts'
import { say } from './words.ts'

/** `col` and `row` are the first ones in the window, `chosen` the cell with the focus, `height` the room for the strip in CSS pixels. */
const props = withDefaults(defineProps<{ shape: Shape; col: number; row: number; chosen?: number; height: number; dpr?: number }>(), { chosen: -1, dpr: 1 })
const emit = defineEmits<{ move: [col: number, row: number] }>()

const WAYS = [
  { word: 'viewLeft', icon: 'chevronLeft', x: -1, y: 0 }, { word: 'viewUp', icon: 'chevronUp', x: 0, y: -1 },
  { word: 'viewDown', icon: 'chevronDown', x: 0, y: 1 }, { word: 'viewRight', icon: 'chevronRight', x: 1, y: 0 },
] as const
type Way = typeof WAYS[number]
const across = computed(() => windowOf(props.shape).across), down = computed(() => windowOf(props.shape).down)
const stops = computed(() => stopsOf(props.shape))
const next = ({ x, y }: Way) => ({ col: stops.value.across[stops.value.across.indexOf(props.col) + x], row: stops.value.down[stops.value.down.indexOf(props.row) + y] })
const can = (way: Way) => { const { col, row } = next(way); return col !== undefined && row !== undefined }
function go(way: Way) { const { col, row } = next(way); if (col !== undefined && row !== undefined) emit('move', col, row) }

/** One bar for each box: ink for those in view, and the zone's ink for the one with the cursor when it is out of view. */
const map = computed(() => {
  const { n, r, c, boxOf } = props.shape, cols = n / c, rows = n / r, gap = rulesAt(props.dpr).thin, side = props.height - 12
  const high = floorTo((side - (rows - 1) * gap) / rows, props.dpr), height = rows * (high + gap) - gap, wide = roundTo((height + gap) / cols - gap, props.dpr)
  const boxes = Array.from({ length: n }, (_, box) => {
    const x = box % cols, y = Math.floor(box / cols), seen = x * c >= props.col && x * c < props.col + across.value && y * r >= props.row && y * r < props.row + down.value
    return { key: box, x: x * (wide + gap), y: y * (high + gap), state: seen ? 'seen' : props.chosen >= 0 && boxOf[props.chosen] === box ? 'chosen' : undefined }
  })
  return { boxes, wide, high, width: cols * (wide + gap) - gap, height }
})
</script>
<style>
.locator { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); }
.locator > * { position: relative; display: grid; place-items: center; }
.locator-map { grid-area: 1 / 3; }
/* Hairlines between the columns, as on the pad */
.locator > .locator-line { grid-row: 1; width: var(--ag-line); margin-block: var(--ag-space-03) var(--ag-space-02); background: var(--ag-wall); }
/* The strip is as low as the board needs it. A thumb meets the arrows over the free paper below, too. */
.locator > button::after { content: ''; position: absolute; inset: 0 0 calc(-1 * var(--reach)); }
@media (hover: hover) { .locator > button:not([aria-disabled]):hover { background: var(--ag-hover); } }
.locator > button[data-pressed] { background: var(--ag-ink); color: var(--ag-paper); }
.locator > button[aria-disabled] { cursor: default; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-off-share), var(--ag-paper)); }
.locator-map rect { fill: var(--ag-wall); shape-rendering: crispEdges; }
.locator-map [data-state='seen'] { fill: var(--ag-ink); }
.locator-map [data-state='chosen'] { fill: var(--ag-zone); }
@media (forced-colors: active) {
  .locator > .locator-line { background: GrayText; }
  .locator-map rect { fill: GrayText; }
  .locator-map [data-state='seen'] { fill: CanvasText; }
  .locator-map [data-state='chosen'] { fill: Highlight; }
}
</style>
