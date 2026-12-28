<template>
  <!-- What is done with the cells: signs over small words. Holding the notes opens all pens in this place, on a paper of their own. -->
  <div ref="room" class="play-tools" role="group" :aria-label="t('tool.all')" :data-pens="pens" @mousedown.prevent>
    <!-- Before anything was written on the very first board, the tape would be empty: its place says how to begin. -->
    <p v-if="begin && !past && !future" class="play-tools-begin" :data-tight="Boolean(zoom) || undefined">{{ begin }}</p>
    <Tape v-else :past="past" :future="future" @turn="$emit('turn', $event)" />
    <Tool :word="t('tool.erase')" @click="$emit('erase')"><Icon name="erase" :size="24" /></Tool>
    <Tool v-if="!wide && notes" :word="t(takes === 'corner' ? 'tool.notes' : `pen.${takes}`)" :on="pen !== 'digit'" :aria-pressed="pen !== 'digit'" aria-haspopup="true" :aria-expanded="choosing" @pointerdown="long.down($event, open)" @pointermove="long.move" @pointerup="long.rest" @pointercancel="long.rest" @contextmenu.prevent="choosing = true" @click.capture="long.click" @click="$emit('notes'); land()"><PenSign :pen="takes" :shape="shape" /></Tool>
    <Tool v-else-if="!wide" :word="t('tool.redo')" :aria-disabled="!future || undefined" @click="$emit('turn', 1)"><Icon name="redo" :size="24" /></Tool>
    <Tool :word="t('tool.hint')" :on="hinted" :aria-pressed="hinted" @click="$emit('hint')"><Icon name="lightbulb" :size="24" /></Tool>
    <Tool v-if="zoom" :word="t('tool.zoom')" :on="zoom === 'close'" :aria-pressed="zoom === 'close'" @click="$emit('zoom'); land()"><Icon name="zoom" :size="24" /></Tool>
    <Tool v-if="wide" :word="t('tool.keys')" @click="$emit('keys')"><Icon name="keyboard" :size="24" /></Tool>
    <Shutter v-if="!wide && notes" :open="choosing" small @click.capture="lifted || $event.stopPropagation()" @click="choosing = false" @gone="pens = undefined"><Pens :pen="pen" :shape="shape" notes @pen="$emit('pen', $event)" /></Shutter>
  </div>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import type { Shape } from '../../engine/shape.ts'
import type { Pen } from '../../game/game.ts'
import { t } from '../../i18n/index.ts'
import { land } from '../motion/feel.ts'
import Icon from '../parts/Icon.vue'
import { useHold } from './hold.ts'
import Pens from './Pens.vue'
import PenSign from './PenSign.vue'
import Shutter from './Shutter.vue'
import Tape from './Tape.vue'
import Tool from './Tool.vue'

const props = defineProps<{
  shape: Shape; past: number; future: number; pen: Pen
  /** What a new player has to do, in a few words. */
  begin?: string
  /** The pen that the tool of the notes takes up next. */
  note: Pen
  /** Notes can be switched off; then redo stands in their place, and no other tool moves. */
  notes: boolean
  /** The marks of a hint are on the board. */
  hinted: boolean
  /** The view of a large board; nothing where no closer view is needed. */
  zoom?: 'fit' | 'close'
  /** Beside the board. The pens stand over the keys then, and there is a keyboard. */
  wide?: boolean
}>()
defineEmits<{ turn: [by: number]; erase: []; notes: []; pen: [pen: Pen]; hint: []; zoom: []; keys: [] }>()

/** The pen that the tool of the notes holds, or takes up: its sign and its word always speak of the same one. */
const takes = computed(() => (props.pen === 'digit' ? props.note : props.pen))
const choosing = ref(false), long = useHold()
/** The pens open under a finger that is still down. Where it lifts is no choice yet. */
let lifted = true
function open(): void {
  choosing.value = true
  lifted = false
  for (const end of ['pointerup', 'pointercancel']) addEventListener(end, () => setTimeout(() => { lifted = true }, 50), { once: true })
}
/** The paper with the pens lies over the tools, or is on its way down. */
const pens = ref<'lie' | 'sink'>(), room = useTemplateRef('room')
/** What is covered cannot keep the focus of the keyboard. So it goes from the tool to the pen that is chosen, and back when the pens go. */
watch(choosing, open => {
  const held = room.value!.contains(document.activeElement)
  pens.value = open ? 'lie' : 'sink'
  if (held) void nextTick(() => room.value?.querySelector<HTMLElement>(open ? '.play-pens [tabindex="0"]' : '[aria-haspopup]')?.focus({ preventScroll: true }))
})
defineExpose({ /** Whether there was something to close. */ close: () => { const open = choosing.value; choosing.value = false; return open } })
</script>
<style>
.play-tools { container: tools / inline-size; position: relative; flex: none; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); grid-template-columns: minmax(0, 2fr); grid-template-rows: minmax(0, 1fr); height: 52px; }
.play-tools[data-pens='lie'] > :not(.shutter) { visibility: hidden; transition: visibility 0s var(--ink-slide); }
/* A pen that was chosen stands at once, here and on the paper: only the paper moves. */
.play-tools[data-pens='sink'] :is(.segments-block, .play-tool-ink) { transition: none; }
/* Two lines: the first on the height of the signs, the second on the line of their words. So far over the foot of the tools the letters of a word stand there, and the
   last ones here as well, whatever their size. */
.play-tools-begin { align-self: end; max-width: 9em; margin-bottom: calc(14px - (var(--sink) + var(--word)) / 2); text-box: trim-end cap alphabetic; font-size: 16px; line-height: 24px; text-wrap: balance; }
@supports not (text-box: trim-end cap alphabetic) { .play-tools-begin { align-self: center; margin-bottom: 0; padding-top: var(--sink); } }
/* A third line of this height would lie over the board. Beside four tools the place is narrower, and all of them are as wide as the board, which gives way to a low window
   as well as to a narrow one. So their own width says what has room, and not that of the window. Where even small words need three lines, these are lower. */
.play-tools-begin[data-tight] { font-size: 12px; }
@container tools (max-width: 339px) { .play-tools-begin { font-size: 12px; } }
@container tools (max-width: 307px) { .play-tools-begin[data-tight] { font-size: 11px; line-height: 16px; } }
</style>
