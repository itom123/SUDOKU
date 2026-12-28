<template>
  <div class="pad" role="group" :aria-label="say(pen === 'colour' ? 'padColours' : 'padSigns')" :data-pen="pen" :style="{ '--pad-across': across, '--pad-down': down, '--pad-share': shape.r / down }" @mousedown.prevent>
    <!-- The keys stand as the cells of a box do, and as the notes do in a cell: one map for all three. The pad keeps its height
         with every pen. A press does not take the focus from the board. -->
    <i v-for="line in across - 1" :key="`line ${line}`" class="pad-line" :style="{ gridColumn: line + 1 }" />
    <template v-if="pen === 'colour'">
      <!-- A key of a colour shows a cell that has it: the tint, and the bar on its own side -->
      <button v-for="colour in 4" :key="`colour ${colour}`" type="button" class="pad-key ink-press" :style="seat(colour)" :data-on="on(colour) || undefined" :aria-pressed="on(colour)" :aria-label="say(COLOUR_NAMES[colour - 1]!)" @click="emit('press', colour)"><i class="pad-colour" :data-colour="colour" /></button>
    </template>
    <template v-else>
      <button v-for="digit in shape.n" :key="digit" type="button" class="pad-key ink-press" :style="seat(digit)" :data-on="on(digit) || undefined" :data-full="!left[digit] || undefined" :aria-pressed="pen === 'digit' && !armed ? undefined : on(digit)" :aria-disabled="(pen === 'digit' && !left[digit]) || undefined" :aria-label="name(digit)" @click="emit('press', digit)">
        <span class="pad-face" :data-wide="shape.n > 10 || undefined"><span class="pad-count"><span class="pad-sign" :data-small="shape.n > 12 || undefined" :data-noted="(pen === 'digit' && held(digit)) || undefined">{{ symbol(digit) }}</span><span class="pad-left">{{ left[digit] }}</span></span><KeyMap v-if="boxes" :shape="shape" :boxes="boxes[digit] ?? 0" /></span>
      </button>
    </template>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { symbol } from '../../engine/codec.ts'
import { bit, type Shape } from '../../engine/shape.ts'
import KeyMap from '../micro/KeyMap.vue'
import { COLOUR_NAMES } from './labels.ts'
import { say } from './words.ts'

const props = defineProps<{
  shape: Shape
  /** How many of each digit are still to come, digit d at place d. */
  left: readonly number[]
  /** The boxes that hold each digit, from `boxesOf` in boxes.ts; without it the keys have no map. */
  boxes?: readonly number[]
  /** The digit, or with the colour pen the colour, that each tapped cell takes; 0 for none. */
  armed: number
  /** What the chosen cell holds, as a bit mask: its notes for a digit or a note pen, its colours for the colour pen. */
  notes: number
  pen: 'digit' | 'corner' | 'centre' | 'colour'
}>()
/** A digit, or a colour from 1 to 4. A finished digit still answers: a wrong one may have to go. */
const emit = defineEmits<{ press: [digit: number] }>()
/** Four colours stand in two rows of two. */
const across = computed(() => (props.pen === 'colour' ? 2 : props.shape.c)), down = computed(() => (props.pen === 'colour' ? 2 : props.shape.r))
const seat = (key: number) => ({ gridArea: `${Math.ceil(key / across.value)} / ${(key - 1) % across.value + 1}` })
const held = (value: number) => (props.notes & bit(value)) !== 0
const on = (value: number) => props.armed === value || (props.pen !== 'digit' && held(value))
const name = (digit: number) => (props.left[digit] ? say('padLeft', { sign: symbol(digit), n: props.left[digit]! }) : say('padFull', { sign: symbol(digit) }))
</script>
<style>
/* The keys share the height that the page gives, 44 to 76px each. No frame: only hairlines between the columns. */
.pad { --pad-least: calc(var(--ag-size-md) + var(--ag-space-02)); --pad-most: calc(var(--ag-size-xl) + var(--ag-space-04));
  display: grid; grid-template-columns: repeat(var(--pad-across), minmax(0, 1fr)); grid-template-rows: repeat(var(--pad-down), minmax(calc(var(--pad-share) * var(--pad-least)), calc(var(--pad-share) * var(--pad-most))));
  max-height: 100%; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.pad-line { grid-row: 1 / -1; width: var(--ag-line); margin-block: var(--ag-space-03); background: var(--ag-wall); }
.pad-key { display: grid; place-items: center; min-width: 0; container-type: size; }
/* Where the map has no room beside the digit, it goes under it. 10px stay free between a key and the next */
.pad-face { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--ag-space-03); max-width: calc(100% - 10px); }
/* How many of a digit are still to come stands at its top, as an index does, in the type of all small words round the board (--word). On large boards it has room for two signs on every key, so that the digits stand in columns */
.pad-count { display: flex; align-items: flex-start; gap: var(--ag-space-02); }
.pad-left { font-size: var(--word, 12px); line-height: 0.73; font-weight: var(--ag-weight); text-align: left; }
.pad-face[data-wide] .pad-left { min-width: 2ch; }
/* The narrowest keys have the number under the digit as well */
@container (max-width: 47px) { .pad-count { gap: 2px; } }
@container (max-width: 40px) { .pad-count { flex-direction: column; align-items: center; gap: var(--ag-space-02); } .pad-face[data-wide] .pad-left { min-width: 0; } }
/* A narrow key that is low as well has no room for the map */
@container (max-width: 62px) and (max-height: 67px) { .pad-face > .key-map { display: none; } }
@container (max-width: 76px) and (max-height: 57px) { .pad-face[data-wide] > .key-map { display: none; } }
/* A line of 0.73 is exactly as high as the sign, so what stands beside and under it keeps its true distance. */
.pad-sign { font-size: 36px; line-height: 0.73; font-weight: var(--ag-weight-strong); }
.pad-sign[data-small] { font-size: 28px; }
/* A pad of notes is lighter than a pad of digits, so that nobody writes with the wrong pen */
.pad:is([data-pen='corner'], [data-pen='centre']) .pad-sign { font-weight: 300; }
/* With the digit pen: a note that the chosen cell has */
.pad-sign[data-noted] { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 5px; }
.pad-key[data-full] { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-off-share), var(--ag-paper)); }
.pad-key[data-full] :is(.pad-left, .key-map) { visibility: hidden; }
/* On a touch screen the hover would stay on the last key */
@media (hover: hover) { .pad-key:hover { background: var(--ag-hover); } }
.pad-key:focus-visible { outline-offset: -4px; }
.pad-key[data-on] { background: var(--ag-ink); color: var(--ag-paper); }
@media (hover: hover) { .pad-key[data-on]:hover { background: var(--ag-ink-hover); } }
.pad-key[data-on]:focus-visible { outline-color: var(--ag-paper); }

.pad-colour { width: var(--ag-size-md); height: var(--ag-size-md); border: 0 solid var(--ag-zone); background: var(--ag-zone-tint); outline: var(--ag-line) solid var(--ag-wall); }
.pad-colour[data-colour='1'] { --ag-zone: var(--ag-zone-connect); --ag-zone-tint: var(--ag-tint-connect); border-left-width: 6px; }
.pad-colour[data-colour='2'] { --ag-zone: var(--ag-zone-apps); --ag-zone-tint: var(--ag-tint-apps); border-top-width: 6px; }
.pad-colour[data-colour='3'] { --ag-zone: var(--ag-zone-observe); --ag-zone-tint: var(--ag-tint-observe); border-right-width: 6px; }
.pad-colour[data-colour='4'] { --ag-zone: var(--ag-zone-money); --ag-zone-tint: var(--ag-tint-money); border-bottom-width: 6px; }

@media (forced-colors: active) {
  .pad-line { background: GrayText; }
  .pad-key[data-on] { forced-color-adjust: none; background: Highlight; color: HighlightText; }
  .pad-key[data-full] { color: GrayText; }
  /* Here the colours are the matter itself */
  .pad-colour { forced-color-adjust: none; }
}
</style>
