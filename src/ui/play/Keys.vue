<template>
  <!-- The pens stand over the keys where there is room for them. -->
  <div class="play-keys">
    <Pens v-if="pens" :pen="chosen" :shape="shape" :notes="notes" @mousedown.prevent @pen="$emit('pen', $event)" />
    <div class="play-keys-pad" @pointerdown="down" @pointermove="long.move" @pointerup="long.rest" @pointercancel="long.rest" @click.capture="long.click">
      <Pad v-bind="{ shape, left, armed, pen }" :boxes="maps ? boxesOf(shape, digits) : undefined" :notes="held" @press="$emit('press', $event)" />
    </div>
  </div>
</template>
<script setup lang="ts">
import type { Shape } from '../../engine/shape.ts'
import type { Pen } from '../../game/game.ts'
import { boxesOf } from '../board/boxes.ts'
import Pad from '../board/Pad.vue'
import { useHold } from './hold.ts'
import Pens from './Pens.vue'

defineProps<{
  shape: Shape
  /** The digits that count as placed, for the maps, and how many of each are still to come. */
  digits: ArrayLike<number>; left: readonly number[]
  armed: number
  /** What the chosen cells have in common, as a set. */
  held: number
  /** The pen that the next sign will use, and the one that was chosen. */
  pen: Pen; chosen: Pen
  pens: boolean; notes: boolean; maps: boolean
}>()
const emit = defineEmits<{ press: [value: number]; pen: [pen: Pen] }>()

/** A slow thumb presses as well as a quick one. But a phone makes no click of a long press, so that counts while the finger is still there. */
const long = useHold()
function down(event: PointerEvent) {
  const key = (event.target as Element).closest('.pad-key'), value = key ? [...key.parentElement!.querySelectorAll('.pad-key')].indexOf(key) + 1 : 0
  if (value) long.down(event, () => emit('press', value))
}
</script>
<style>
.play-keys { flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; }
.play-keys > .play-pens { flex: none; }
.play-keys-pad { flex: 1 1 0; min-height: 0; }
/* The rows of the pad divide a height that is known: 44 to 76px each. */
.play-keys-pad > .pad { height: 100%; max-height: none; align-content: end; }
</style>
