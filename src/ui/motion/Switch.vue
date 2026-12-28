<template>
  <!-- On or off. Pressed, or dragged like a real one. -->
  <button ref="root" type="button" class="switch" role="switch" :aria-checked="modelValue" :data-on="on || undefined" :data-drag="drag !== null || undefined" :style="{ '--turned': drag ?? Number(modelValue) }"
    @click="click" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="lose"><i class="switch-ink" /><i class="switch-rim" /><i class="switch-knob" /></button>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { land } from './feel.ts'

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()
/** The way of the knob in px while it is held: 38 inside the line, less two margins of 3 and the knob of 20. */
const WAY = 12
const root = ref<HTMLElement | null>(null), drag = ref<number | null>(null)
/** What it would be if the finger let go now. */
const on = computed(() => (drag.value === null ? props.modelValue : drag.value > 0.5))
let from = 0, start = 0, dragged = false
function turn(to: boolean): void { if (to !== props.modelValue) { emit('update:modelValue', to); land() } }
/** A drag can end in a click as well; that is not a second turn. */
function click() { if (!dragged) turn(!props.modelValue) }
function down(event: PointerEvent) { from = event.clientX; start = Number(props.modelValue); dragged = false }
function move(event: PointerEvent) {
  if (!(event.buttons & 1)) return
  const by = event.clientX - from
  if (drag.value === null) { if (Math.abs(by) < 4) return; dragged = true; root.value!.setPointerCapture(event.pointerId) }
  drag.value = Math.min(1, Math.max(0, start + by / WAY))
}
function up() {
  if (drag.value === null) return
  const to = on.value
  drag.value = null
  turn(to)
  setTimeout(() => { dragged = false })
}
/** The browser has taken the finger away: nothing is turned, and the next press is a press again. */
function lose() { drag.value = null; dragged = false }
</script>
<style>
/* How far it is turned on and whether it is held, 0 to 1. Registered, so that they can move, and all its parts with them. */
@property --turned { syntax: '<number>'; inherits: true; initial-value: 0; }
@property --held { syntax: '<number>'; inherits: true; initial-value: 0; }
/* 40 x 24 with a line of 1 round it. The knob is a square of 16 with a rim of 3 in the colour of the ground that it brings along: so it is
   one whole square in every frame, on paper, on ink and between them, and the ink runs in or out behind it. Held, it is 4 wider towards
   the side where it will go. */
.switch { --ink: var(--ag-ink); --ground: var(--ag-paper); --held: 0; flex: none; position: relative; display: block; width: 40px; height: 24px; padding: 0; border: 1px solid var(--ink); background: var(--ground); touch-action: pan-y; transition: --turned var(--ink-small) var(--ag-ease), --held var(--ink-small) var(--ag-ease); }
/* The target is 56 x 44. */
.switch::before { content: ''; position: absolute; inset: -11px -9px; }
.switch > i { --left: calc(var(--turned) * (16px - var(--held) * 4px)); position: absolute; pointer-events: none; transform-origin: 0 50%; }
/* Cut and not squeezed: a layer that is nearly flat leaves a smear beside it. It reaches half into the line round it. */
.switch > .switch-ink { inset: -0.5px; background: var(--ink); clip-path: inset(0 calc((1 - var(--turned)) * 100%) 0 0); }
.switch > .switch-rim { top: 0; left: 0; width: 22px; height: 22px; background: var(--ground); transform: translateX(var(--left)) scaleX(calc(1 + var(--held) * 4 / 22)); }
.switch > .switch-knob { top: 3px; left: 3px; width: 16px; height: 16px; background: var(--ink); transform: translateX(var(--left)) scaleX(calc(1 + var(--held) * 4 / 16)); }
.switch[data-on] > .switch-rim { background: var(--ink); }
.switch[data-on] > .switch-knob { background: var(--ground); }
/* The first frame under the finger shows the wider knob. Only when the finger goes does it draw in again. */
.switch:is([data-pressed], [data-drag]), label[data-pressed] > .switch { --held: 1; transition: --turned var(--ink-small) var(--ag-ease); }
.switch[data-drag] { transition: none; }
.switch:disabled { --ink: color-mix(in srgb, var(--ag-ink) var(--ag-ink-off-share), var(--ag-paper)); --held: 0; cursor: default; }
@media (forced-colors: active) { .switch { forced-color-adjust: none; --ink: ButtonText; --ground: ButtonFace; } .switch[data-on] { --ink: Highlight; } .switch:disabled { --ink: GrayText; } }
</style>
