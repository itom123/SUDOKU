<template>
  <!-- The historical square of a chapter, small. Signs that would be too small to read become dots, each as large as its number. -->
  <svg class="small-plate" :width="square.width" :height="square.height" :viewBox="`0 0 ${square.width} ${square.height}`" aria-hidden="true">
    <path class="small-plate-tell" :d="square.tell" /><path class="small-plate-lines" :d="square.lines" /><path v-if="square.walls" class="small-plate-walls" :d="square.walls" />
    <path v-if="square.dots" :d="square.dots" />
    <text v-for="sign in square.signs" :key="sign.i" :data-tell="sign.tell || undefined" :font-size="square.size" :x="sign.x" :y="sign.y" text-anchor="middle" dy="0.365em">{{ sign.text }}</text>
  </svg>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { PLATES } from '../learn/plates.ts'

/** `room`: the width it may take, in px. */
const props = defineProps<{ level: number; room: number }>()
const plate = computed(() => PLATES[props.level - 1]!)
const LEAST = 11
const square = computed(() => {
  const { rows, box, tell = [] } = plate.value, down = rows.length, across = rows[0]!.length, cell = Math.floor((props.room - 1) / across)
  const width = across * cell + 1, height = down * cell + 1, longest = Math.max(...rows.flat().map(sign => sign.length)), empty = rows.flat().every(sign => sign === '.'), readable = empty || cell >= longest * LEAST * 0.6 + 3
  const grid = (rowStep: number, colStep: number) => {
    let d = ''
    for (let y = 0; y <= down; y += rowStep) d += `M0 ${y * cell + 0.5}H${width}`
    for (let x = 0; x <= across; x += colStep) d += `M${x * cell + 0.5} 0V${height}`
    return d
  }
  const cells = rows.flatMap((row, y) => row.map((text, x) => ({ i: y * across + x, text, x: (x + 0.5) * cell + 0.5, y: (y + 0.5) * cell + 0.5, tell: tell.includes(y * across + x) }))).filter(sign => sign.text !== '.')
  const values = cells.map(sign => parseInt(sign.text, 10)), most = Math.max(...values), least = Math.min(...values)
  return {
    width, height, size: Math.max(LEAST, Math.min(cell * 0.62, (cell - 3) / (longest * 0.6))), signs: readable ? cells : [],
    tell: cells.filter(sign => sign.tell).map(sign => `M${sign.x - cell / 2} ${sign.y - cell / 2}h${cell}v${cell}h${-cell}z`).join(''),
    lines: readable || !box ? grid(1, 1) : grid(...box), walls: readable && box ? grid(...box) : '',
    // The area of a dot grows with its number.
    dots: readable ? '' : cells.map((sign, i) => { const r = cell * 0.47 * Math.sqrt(0.04 + 0.96 * (values[i]! - least + 1) / (most - least + 1)); return `M${sign.x - r} ${sign.y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0` }).join(''),
  }
})
</script>
<style>
/* Its signs are Latin in every language. */
.small-plate { display: block; fill: var(--ag-ink); font-family: 'JetBrains Mono', ui-monospace, monospace; }
.small-plate text { font-weight: 400; }
.small-plate text[data-tell] { fill: var(--ag-paper); font-weight: 600; }
.small-plate-lines { fill: none; stroke: color-mix(in srgb, var(--ag-ink) var(--ag-ink-off-share), var(--ag-paper)); }
.small-plate-walls { fill: none; stroke: var(--ag-ink); }
</style>
