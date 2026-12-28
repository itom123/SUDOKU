<template>
  <div ref="root" class="lens" aria-hidden="true">
    <!-- The box of the chosen cell, as large as the room allows: on a phone it shows the notes of a 12 x 12 or 15 x 15 board, and a
         finger meets its cells exactly. It says and does nothing that the board itself does not, so ears and keys pass it by. -->
    <div v-if="plan" ref="sight" class="lens-window" :style="{ left: `${seat.left}px`, top: `${seat.top}px`, width: `${plan.seenWidth}px`, height: `${plan.seenHeight}px` }"
      @pointerdown="hand.down" @pointermove="hand.move" @pointerup="hand.up" @pointercancel="hand.cancel" @mousedown.prevent>
      <div class="lens-sight"><div ref="ground" class="lens-ground" :style="{ transform: `translate(${-plan.x[at.col]!}px, ${-plan.y[at.row]!}px)` }">
        <Picture v-bind="{ view, plan, marks, chosen, active, conflicts, wrong, barred, peers: false, covered: false, large: false, play: false, aimed: -1 }" />
      </div></div>
      <Edge :shape="view.shape" :plan="plan" :at="at" :chosen="marks?.alone ? [] : chosen" bars="" />
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Barred, BoardMarks, BoardView } from './contract.ts'
import Edge from './Edge.vue'
import { planOf } from './geometry.ts'
import Picture from './Picture.vue'
import { onBeside, pointerOn } from './pointer.ts'
import { useRoom } from './room.ts'

/** The same as for Board.vue; `cell` is the cursor, whose box is shown. All of a box sees the cursor, so there is no halftone. */
const props = withDefaults(defineProps<{
  view: BoardView; cell: number; marks?: BoardMarks; chosen?: readonly number[]; active?: number
  conflicts?: ReadonlySet<number>; wrong?: ReadonlySet<number>; barred?: readonly Barred[]
}>(), { chosen: () => [], active: 0 })
const emit = defineEmits<{ choose: [cells: number[], how: 'one' | 'add' | 'drag']; press: [cell: number]; hold: [cell: number] }>()

const root = ref<HTMLElement | null>(null), sight = ref<HTMLElement | null>(null), ground = ref<HTMLElement | null>(null)
const { room, seatOf } = useRoom(root)
const plan = computed(() => (room.value.width && room.value.height ? planOf(props.view.shape, room.value, 'box') : null)), seat = computed(() => seatOf(plan.value!))
/** The first column and the first row of the box. */
const at = computed(() => { const { r, c, rowOf, colOf } = props.view.shape, row = rowOf[props.cell]!, col = colOf[props.cell]!; return { row: row - row % r, col: col - col % c } })
const hand = pointerOn({
  shape: () => props.view.shape, plan: () => plan.value, gesture: () => 'gather', opens: () => false, chosen: () => props.chosen,
  place({ clientX: x, clientY: y }) {
    const box = sight.value!.getBoundingClientRect(), from = ground.value!.getBoundingClientRect()
    // Beside the lens lie other boxes that nobody sees
    return x < box.left || x > box.right || y < box.top || y > box.bottom ? null : { x: x - from.left, y: y - from.top }
  },
  choose: (cells, how) => emit('choose', cells, how), press: cell => emit('press', cell), hold: cell => emit('hold', cell), aim() {}, open() {},
})
let deaf = () => {}
onMounted(() => { deaf = onBeside(() => sight.value, hand.beside) })
onBeforeUnmount(() => { deaf(); hand.end() })
</script>
<style>
.lens { position: relative; min-width: 0; }
:where(.lens) { width: 100%; height: 100%; }
.lens-window { position: absolute; cursor: pointer; }
.lens-sight { position: absolute; inset: 0; overflow: hidden; }
.lens-ground { position: absolute; top: 0; left: 0; }
</style>
