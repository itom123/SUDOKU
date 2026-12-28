<template>
  <!-- A board as a figure: givens are full squares, the player's digits small ones, empty cells dots. It changes cell by cell, also from one page to the next. -->
  <svg ref="drawing" class="board-figure" :viewBox="`${-edge} ${-edge} ${SIDE + 2 * edge} ${SIDE + 2 * edge}`" aria-hidden="true">
    <path v-if="ticks" class="board-figure-ticks" :d="edges" />
    <rect v-for="(is, i) in shown" :key="`${n}-${i}`" class="ink-flip" :x="(i % n) * size" :y="Math.floor(i / n) * size" :width="size" :height="size" :data-is="is" :style="{ '--wait': alone ? 0 : scatter(i).toFixed(2) }" />
  </svg>
</template>
<script lang="ts">
/** `closed`: a given of a board that cannot be played yet. So the tone goes with the cell, and turns with it, also from one page to the next. */
type Cell = 'given' | 'closed' | 'written' | 'faint' | 'empty'
/** The figure of the instrument as it stands at this moment. Another one that comes, on the next page or on the other ground of the hub, turns over from it. */
let standing = null as readonly Cell[] | null, many = 0
</script>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { SHAPES, type ShapeKey } from '../../engine/shape.ts'
import { cameBack } from '../app/router.ts'
import { scatter } from '../motion/scatter.ts'
import { still } from '../motion/still.ts'
import { pageChanges } from '../motion/transition.ts'

/** `written`: which cells the player has filled, as anything that is true at their index; `full` fills all of them. `faint`: what else stands on the board, behind the figure. */
const props = defineProps<{ shape: ShapeKey; givens: string; written?: ArrayLike<number> | null; faint?: ArrayLike<number> | null; full?: boolean; shut?: boolean; ticks?: boolean }>()
const SIDE = 360
const edge = computed(() => (props.ticks ? 24 : 0))
const n = computed(() => SHAPES[props.shape].n)
const size = computed(() => SIDE / n.value)
const cells = computed(() => Array.from({ length: n.value * n.value }, (_, i): Cell => (props.givens[i] && props.givens[i] !== '.' ? (props.shut ? 'closed' : 'given') : props.full || props.written?.[i] ? 'written' : props.faint?.[i] ? 'faint' : 'empty')))
const edges = computed(() => {
  const { r, c } = SHAPES[props.shape], s = size.value
  return Array.from({ length: n.value + 1 }, (_, i) => {
    const across = i % c ? 6 : 15, down = i % r ? 6 : 15, at = i * s
    return `M${at} -8v${-across}M${at} ${SIDE + 8}v${across}M-8 ${at}h${-down}M${SIDE + 8} ${at}h${down}`
  }).join('')
})

const drawing = useTemplateRef('drawing'), before = ref(props.ticks && standing?.length === cells.value.length && !still() && !(pageChanges() && cameBack()) ? standing : null)
const shown = computed(() => before.value ?? cells.value)
/** A cell that changes alone waits for nobody. */
const alone = ref(false)
watch(shown, (now, old) => { const turn = now.filter((is, i) => is !== old[i]).length; if (turn) alone.value = turn === 1 })
// The old cells have to stand for the browser before they can turn over.
onMounted(() => { if (before.value) { drawing.value!.getBoundingClientRect(); before.value = null } })
if (props.ticks) {
  onMounted(() => { many++; standing = cells.value })
  watch(cells, now => { standing = now }, { flush: 'post' })
  onBeforeUnmount(() => { many--; setTimeout(() => { if (!many) standing = null }) })
}
</script>
<style>
.board-figure { display: block; width: 100%; height: 100%; overflow: visible; color: inherit; }
/* A cell has its size and its tone. When it turns over it takes the new tone in the middle of its turn; so at no time a closed board stands there in full ink. */
.board-figure > rect { fill: currentColor; transform-box: fill-box; transform-origin: center; transform: scale(0.97); transition: transform var(--ink-small) var(--ag-ease) calc(var(--wait) * var(--ink-small)), opacity 0s calc((var(--wait) + 0.5) * var(--ink-small)); }
.board-figure > rect[data-is='written'] { transform: scale(0.48); }
.board-figure > rect[data-is='empty'] { transform: scale(0.06); }
.board-figure > rect[data-is='faint'] { opacity: 0.16; }
.board-figure > rect[data-is='closed'] { opacity: 0.24; }
.board-figure-ticks { fill: none; stroke: currentColor; stroke-width: 1; vector-effect: non-scaling-stroke; }
</style>
