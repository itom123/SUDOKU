<template>
  <!-- A choice of a few. All fields have one size, that of the longest word, so every word stands in the middle of its field and the
       ink block stays the same on its way. What stands in the fields is there twice, in ink and in paper; the block is a window on
       the second row, so that a word turns over exactly where the block covers it. -->
  <div class="segments" role="radiogroup" :aria-label="label" :data-bare="bare || undefined" :data-small="small || undefined" :style="{ '--count': options.length, '--at': Math.max(0, at) }" @keydown="move">
    <button v-for="(option, i) in options" :key="String(option.value)" type="button" class="segments-field" role="radio" :aria-checked="i === at" :aria-disabled="option.closed || undefined" :tabindex="i === entry ? 0 : -1" :aria-label="option.hidden ? option.label : undefined" :lang="option.lang" @click="choose(i)"><slot :option="option"><Icon v-if="option.icon" :name="option.icon" /><template v-if="!option.hidden">{{ option.label }}</template></slot></button>
    <span class="segments-block" :data-none="at < 0 || undefined" aria-hidden="true"><span class="segments-copy" data-copy><span v-for="option in options" :key="String(option.value)" class="segments-field" :lang="option.lang"><slot :option="option"><Icon v-if="option.icon" :name="option.icon" /><template v-if="!option.hidden">{{ option.label }}</template></slot></span></span></span>
  </div>
</template>
<script setup lang="ts" generic="T extends string | number, O extends Segment<T> = Segment<T>">
import { computed, nextTick } from 'vue'
import Icon from '../parts/Icon.vue'
import { land } from './feel.ts'
import type { Segment } from './segment.ts'

/** `bare`: without the line round it, where the fields run from edge to edge. `small`: 32 high, in a line with other things. */
const props = defineProps<{ modelValue: T; label: string; options: readonly O[]; bare?: boolean; small?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: T] }>()
/** What stands in a field instead of the word. It is drawn twice, so it holds words and signs, and nothing to press. */
defineSlots<{ default?(props: { option: O }): unknown }>()
const at = computed(() => props.options.findIndex(option => option.value === props.modelValue))
/** Tab leads to the chosen field, and while none is chosen to the first one that is open. */
const entry = computed(() => (at.value >= 0 ? at.value : props.options.findIndex(option => !option.closed)))
function choose(index: number): void {
  const option = props.options[index]!
  if (option.closed || index === at.value) return
  emit('update:modelValue', option.value)
  land()
}
/** The arrows go round among the fields that are open. */
function move(event: KeyboardEvent) {
  const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
  if (!by) return
  event.preventDefault(); event.stopPropagation()
  const open = [...props.options.keys()].filter(index => !props.options[index]!.closed), row = event.currentTarget as HTMLElement
  const next = open[(open.indexOf(at.value) + by + open.length) % open.length]
  if (next === undefined) return
  choose(next)
  void nextTick(() => (row.children[next] as HTMLElement).focus())
}
</script>
<style>
/* 40 high with its line, 32 when it is small. Places are shares of the whole, so no script has to measure anything. --beside: 1
   side by side, 0 one under the other; then --columns is 1fr. */
.segments { --beside: 1; --columns: repeat(var(--count), minmax(0, 1fr)); --line: 1px; position: relative; display: inline-grid; grid-template-columns: var(--columns); grid-auto-rows: 1fr; border: var(--line) solid var(--ag-ink); background: var(--ag-paper); }
.segments[data-bare] { --line: 0px; border: 0; }
.segments-field { display: flex; align-items: center; justify-content: center; gap: 8px; min-width: 0; min-height: 38px; padding: 0 16px; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); font-weight: 600; letter-spacing: 0; text-align: center; white-space: nowrap; }
.segments[data-small] .segments-field { min-height: 30px; }
button.segments-field { position: relative; }
/* The target is at least 44 high. */
button.segments-field::before { content: ''; position: absolute; inset: min(0px, (100% - 44px) / 2) 0; }
@media (hover: hover) { button.segments-field:hover { background: var(--ag-hover); } }
button.segments-field[data-pressed] { background: var(--ag-active); }
button.segments-field[aria-disabled] { background: none; color: color-mix(in srgb, currentColor var(--ag-ink-off-share), transparent); cursor: default; }
/* The block reaches half into the line round it where the two meet: so there is never a hair of paper between them, wherever the pixels lie. */
.segments-block { --lap: calc(var(--line) / 2); position: absolute; inset: 0; pointer-events: none; background: var(--ag-ink); box-shadow: 0 0 0 var(--lap) var(--ag-ink); color: var(--ag-paper); transition: clip-path var(--ink-slide) var(--ag-ease);
  --first: calc(var(--at) / var(--count) * 100% - (1 - min(1, var(--at))) * var(--lap)); --last: calc((var(--count) - 1 - var(--at)) / var(--count) * 100% - (1 - min(1, var(--count) - 1 - var(--at))) * var(--lap));
  clip-path: inset(calc((1 - var(--beside)) * var(--first) - var(--beside) * var(--lap)) calc(var(--beside) * var(--last) - (1 - var(--beside)) * var(--lap)) calc((1 - var(--beside)) * var(--last) - var(--beside) * var(--lap)) calc(var(--beside) * var(--first) - (1 - var(--beside)) * var(--lap))); }
.segments-block[data-none] { visibility: hidden; }
.segments-copy { position: absolute; inset: 0; display: grid; grid-template-columns: var(--columns); grid-auto-rows: 1fr; }
/* The focus is always on the chosen field, and that is ink: so the line of the focus runs round all of them. */
button.segments-field:focus-visible { outline: none; }
.segments:has(> :focus-visible) { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: 2px; }
.segments[data-bare]:has(> :focus-visible) { outline-offset: -2px; }
@media (forced-colors: active) { .segments-block { forced-color-adjust: none; background: Highlight; color: HighlightText; } }
</style>
