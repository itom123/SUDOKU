<template>
  <!-- Undo as a tape: a tick for each step that was made, the fifth ones long. A press goes one step back, or at the right end
       one forward; a finger that slides runs along the tape. What was undone stays on it, pale, until something new is written. -->
  <div class="play-tape" role="group" @pointerdown="down" @pointermove="slide" @pointerup="up" @pointercancel="up" @click.capture="press" @mousedown.prevent>
    <svg ref="drawing" class="play-tape-drawing ink-ticks" aria-hidden="true" focusable="false">
      <path v-if="width" class="play-tape-rest" :d="tape.rest" /><path v-if="width" :d="tape.done" />
    </svg>
    <button type="button" class="ink-press" :data-signs="String(past).length" :aria-disabled="!past || undefined" :aria-label="t('tool.undoSpoken', { n: past })" @click="$emit('turn', -1)"><span class="play-tape-words"><span>{{ t('tool.undo') }}</span><b v-if="past">{{ past }}</b></span></button>
    <button type="button" class="ink-press" :aria-disabled="!future || undefined" :aria-label="t('tool.redoSpoken', { n: future })" @click="$emit('turn', 1)"><span v-if="future" class="play-tape-words"><b>{{ future }}</b><span>{{ t('tool.redo') }}</span></span></button>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { t } from '../../i18n/index.ts'
import { ROLL } from '../motion/press.ts'

/** Steps that can be undone, and steps that were. */
const props = defineProps<{ past: number; future: number }>()
/** So many steps back (below 0) or forward. */
const emit = defineEmits<{ turn: [by: number] }>()

const drawing = ref<SVGSVGElement | null>(null), width = ref(0)
let eye: ResizeObserver | undefined
onMounted(() => { eye = new ResizeObserver(([entry]) => { width.value = Math.floor(entry!.contentRect.width) }); eye.observe(drawing.value!) })
onBeforeUnmount(() => eye?.disconnect())

/** From tick to tick; the head of the arrow; the line the ticks stand on. */
const STEP = 4, HEAD = 12, LINE = 17
const fits = computed(() => Math.floor((width.value - 2 * HEAD - 4) / STEP))
/** The first step in sight. While a finger slides the tape lies still and only the ink moves. */
const held = ref<number | null>(null)
const first = computed(() => held.value ?? Math.max(0, props.past + Math.min(props.future, Math.floor(fits.value / 3)) - fits.value))
const tape = computed(() => {
  const all = props.past + props.future, last = Math.min(all, first.value + fits.value), at = (step: number) => HEAD + 3 + (step - first.value) * STEP
  const ticks = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => { const step = from + i, high = step % 5 ? 6 : 11; return `M${at(step)} ${LINE - 2 - high}h1v${high}h-1z` }).join('')
  const now = Math.max(first.value, Math.min(last, props.past)), end = width.value, left = `M0 ${LINE}l${HEAD} -6v12z`
  return {
    done: props.past ? `${left}M${HEAD - 1} ${LINE - 1}H${at(now) + 1}v2H${HEAD - 1}z${ticks(first.value, now)}` : '',
    // The tape itself, and what was undone on it, with an arrow of its own
    rest: `${props.past ? '' : left}M${HEAD - 1} ${LINE}H${end}v1H${HEAD - 1}z${last > now ? `${ticks(now + 1, last)}M${end} ${LINE}l${-HEAD} 6v-12z` : ''}`,
  }
})

let from: { id: number; x: number; steps: number; moved: boolean } | null = null, slid = false
function down(event: PointerEvent) { slid = false; if (!event.button) from = { id: event.pointerId, x: event.clientX, steps: 0, moved: false } }
function slide(event: PointerEvent) {
  if (from?.id !== event.pointerId) return
  const way = event.clientX - from.x
  if (!from.moved) {
    if (Math.abs(way) < ROLL || (way > 0 && !props.future)) return
    from.moved = true
    held.value = first.value;
    (event.currentTarget as Element).setPointerCapture(event.pointerId)
  }
  const steps = Math.min(from.steps + props.future, Math.max(from.steps - props.past, Math.trunc(way / STEP / 1.5)))
  if (steps === from.steps) return
  emit('turn', steps - from.steps)
  from.steps = steps
}
function up(event: PointerEvent) { if (from?.id !== event.pointerId) return; slid = from.moved; from = null; held.value = null }
/** The end of a slide is no press. */
function press(event: MouseEvent) { if (slid) { slid = false; event.stopPropagation() } }
</script>
<style>
/* All of it takes back but the end, where one goes forward: the last 44, or as much as the words need there. That end keeps its place also while there is nothing to bring again, or the second of two presses would meet it. */
.play-tape { container-type: inline-size; position: relative; display: grid; grid-template-columns: minmax(max-content, 1fr) minmax(44px, max-content); min-width: 0; }
/* The drawing has the line of the signs beside it, and the words that of their words. */
.play-tape-drawing { position: absolute; top: calc(4px + var(--sink) / 2); left: 0; width: 100%; height: 24px; pointer-events: none; overflow: hidden; fill: var(--ag-ink); shape-rendering: crispEdges; }
.play-tape-drawing > .play-tape-rest { fill: color-mix(in srgb, var(--ag-ink) var(--ag-ink-off-share), var(--ag-paper)); }
.play-tape > button { display: grid; grid-template-rows: 24px auto; align-content: center; justify-content: start; row-gap: 4px; min-width: 44px; padding: var(--sink) 0 0; text-align: left; font-size: var(--word); line-height: var(--lead); white-space: nowrap; }
.play-tape > button:last-of-type { justify-content: end; }
.play-tape-words { grid-row: 2; display: flex; gap: 4px; }
.play-tape-words > b { font-weight: 400; }
.play-tape > button[aria-disabled] { cursor: default; }
.play-tape > button[aria-disabled] .play-tape-words > span { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), var(--ag-paper)); }
.play-tape > button:focus-visible { outline-offset: -4px; }
/* On a narrow tape its arrows speak for the words that have no room. Korean has the longest ones. On the right the number goes with its word:
   alone it would be read with the next tool, as "3 Erase". */
@container (max-width: 119px) { .play-tape > button:last-of-type .play-tape-words { display: none; } }
@container (max-width: 147px) { .play-tape:lang(ko) > button:last-of-type .play-tape-words { display: none; } }
@container (max-width: 119px) { .play-tape:lang(ko) > button:first-of-type .play-tape-words > span { display: none; } }
@container (max-width: 103px) { .play-tape > [data-signs='3'] .play-tape-words > span { display: none; } }
@container (max-width: 95px) { .play-tape > [data-signs='2'] .play-tape-words > span { display: none; } }
@media (hover: hover) { .play-tape > button:not([aria-disabled]):hover .play-tape-words > span { text-decoration: underline; text-underline-offset: 3px; } }
@media (forced-colors: active) { .play-tape-drawing { fill: CanvasText; } .play-tape-drawing > .play-tape-rest { fill: GrayText; } }
</style>
