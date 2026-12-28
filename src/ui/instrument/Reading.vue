<template>
  <!-- What the instrument reads: a large number or words, its name, and small words as twins at both edges. On a wide window two large numbers
       stand beside the ring on one line, each with its words under it. A second number of another kind or length is a new one: the old signs would say something else in the new place, or reach into the ring. -->
  <div class="instrument-reading" :data-wide="place.wide || undefined" :data-low="place.low || undefined" :data-heading="heading ? '' : undefined" :style="{ '--letters': lettersOf(big), '--words': `${wordSize}px`, '--over': over }">
    <component :is="title ? 'h1' : 'div'" v-if="!place.wide" class="instrument-name" data-part="name" :class="{ typed }">{{ name }}</component>
    <div v-if="heading" class="instrument-heading"><span :key="landed" :class="{ 'ink-slip': landed }">{{ heading }}</span></div>
    <component :is="opens === undefined ? 'div' : 'button'" v-else :type="opens === undefined ? undefined : 'button'" class="instrument-big" :disabled="opens === false || undefined" :aria-label="openLabel" @click="opens && $emit('name')"><span class="ink-big" :data-edge="place.wide ? 'left' : undefined" :style="bearings(big ?? '')"><Gauge :value="big ?? ''" :shares="shares ?? []" :runs="runs" travels /></span></component>
    <component :is="title ? 'h1' : 'div'" v-if="place.wide" class="instrument-name" data-part="name" :class="{ typed }">{{ name }}</component>
    <div class="instrument-twin" data-side="left" :data-own="own || undefined"><b>{{ left[0] }}</b><span>{{ left[1] }}</span></div>
    <div v-if="pair" class="instrument-twin" data-side="right" :data-own="own || undefined"><b>{{ pair[0] }}</b><span>{{ pair[1] }}</span></div>
    <slot v-if="place.wide" name="under" />
  </div>
  <div v-if="place.wide && score" :key="`${lettersOf(score.value)} ${score.over}`" class="instrument-score" :data-low="place.low || undefined" :data-heading="heading ? '' : undefined" :style="{ '--letters': lettersOf(score.value), '--over': over }">
    <component :is="score.href ? 'a' : 'p'" class="instrument-count" :href="score.href" :aria-label="score.label" :data-free="score.href ? '' : undefined"><span class="instrument-over">{{ score.over }}</span><strong class="ink-big" data-edge="right" :style="bearings(score.value)"><GlitchValue :value="score.value" :runs="runs" /></strong></component>
    <div v-if="score.name" class="instrument-name">{{ score.name }}</div>
    <div v-if="score.small" class="instrument-twin"><span>{{ score.small }}</span></div>
    <slot name="beside" />
  </div>
</template>
<script lang="ts">
/** The second large number of a wide window, a count, with a small word over it. Under it stand words of its own, or none. */
export interface Score { value: string; over?: string; name?: string; small?: string; href?: string; label?: string }
export interface Readings {
  name: string
  /** The name is one that somebody has typed: one font of the device draws it. */
  typed?: boolean
  /** The large reading: a number, or words of up to two lines. */
  big?: string
  heading?: string
  /** How full each number of it stands, 0 to 1. */
  shares?: readonly number[]
  /** Two small lines at each edge. Both speak of the reading; so beside a wide ring both stand under it. Only where the count has a name are the right ones the words of the count, and a wide window has them there already. */
  left: readonly [string, string]
  right: readonly [string, string]
  /** The right ones in short, for a phone: beside its large number 86px are free. */
  brief?: readonly [string, string]
  score?: Score
  /** The large reading leads somewhere, or not at this moment. Without it, it never does. */
  opens?: boolean
  openLabel?: string
}
/** From here on an upright window is wider than what stands in it. The style sheet below has the same number. */
const BROAD = 600
/** Three signs or more: so a number keeps its size while it counts. */
const lettersOf = (text = ''): number => Math.max(3, text.length)
</script>
<script setup lang="ts">
import { computed } from 'vue'
import GlitchValue from '../brand/GlitchValue.vue'
import { linesIn, widthOf } from '../level/lines.ts'
import Gauge from '../micro/Gauge.vue'
import { bearings } from '../parts/bearing.ts'
import type { Place } from './place.ts'

/** `runs`: one number follows the other. `landed`: goes up when a reading in words has come to rest. `title`: the name is that of the page. `own`: the page lays parts of its own over the instrument. */
const props = withDefaults(defineProps<Readings & { place: Place; runs?: boolean; landed?: number; title?: boolean; own?: boolean }>(), { opens: undefined })
defineEmits<{ name: [] }>()
/** The right pair, as far as it has a place here. */
const pair = computed(() => {
  const { place, score, right, brief } = props
  if (place.wide) return score?.name || !right[0] ? null : right
  return (place.w < BROAD && brief) || right
})
/** Both numbers of a wide window leave room for the small word over one of them. */
const over = computed(() => (props.score?.over ? '28px' : '0px'))
/** Words as the reading are as large as they can be in two lines without breaking one, and on a phone in the height that a number has there. They are set two hundredths closer than other words. */
const wordSize = computed(() => {
  const { wide, side, w, top } = props.place, text = props.heading ?? '', room = (wide ? side : w - 32) / 0.98, words = text.split(' ').filter(word => !/[\u2e80-\u9fff]/.test(word))
  return [42, 32, 28, 20, 16].find(size => (wide || size * 2.16 <= top * 0.235) && linesIn(text, size, room) <= 2 && words.every(word => widthOf(word, size) <= room)) ?? 16
})
</script>
<style>
/* It keeps its place and its size whatever it says. */
.instrument-reading { position: absolute; inset: 0 0 auto; height: var(--top); display: grid; grid-template-rows: auto auto 1fr; justify-items: center; padding-inline: 16px; pointer-events: none; }
.instrument-name { margin-top: 8px; font-size: 20px; line-height: 28px; font-weight: 600; white-space: nowrap; }
.instrument-reading { --size: round(down, min(calc(var(--top) * 0.235), 128px, calc((100vw - var(--beside, 204px)) / var(--letters) / 0.54)), 1px); }
.instrument-big { position: relative; font-weight: 600; font-size: var(--size); line-height: 0.73; display: grid; place-content: center; height: var(--high); white-space: nowrap; }
button.instrument-big { min-width: 44px; pointer-events: auto; }
.instrument-big:disabled { cursor: inherit; }
/* A line close under a number says that it leads somewhere: it draws itself where a pointer hovers, and stands at once under a finger. It is as long as the ink over it. */
:is(button.instrument-big:enabled, a.instrument-count) > .ink-big { position: relative; }
:is(button.instrument-big:enabled, a.instrument-count) > .ink-big::after { content: ''; position: absolute; inset: calc(100% + 6px) calc((var(--after) - var(--tight)) * 1em) auto calc(var(--before) * 1em); height: 2px; background: var(--ag-ink); clip-path: inset(0 100% 0 0); transition: clip-path var(--ink-small) var(--ag-ease); }
@media (hover: hover) { :is(button.instrument-big:enabled, a.instrument-count):hover > .ink-big::after { clip-path: inset(0); } }
:is(button.instrument-big:enabled, a.instrument-count)[data-pressed] > .ink-big::after { clip-path: inset(0); transition-duration: 0s; }
/* Twins: whatever the number says and however many lines they need, their middle is that of the number. The longest word has room up to 13px. */
.instrument-twin { position: absolute; top: calc(36px + var(--high) / 2); translate: 0 -50%; max-width: max(86px, calc(50vw - 28px - var(--letters) * 0.27 * 128px)); display: grid; text-wrap: balance; font-size: min(var(--ag-type-caption), 13px); line-height: var(--ag-lead-caption); }
.instrument-twin > b { font-weight: 600; }
.instrument-twin > span { color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
.instrument-twin[data-side='left'] { left: 16px; }
.instrument-twin[data-side='right'] { right: 16px; text-align: right; }
/* In a broad upright window the edges are far from the number. There the small words stand on those of the figure, outside it, and always clear of the number.
   A page that lays parts of its own over them, as the days lay a link, has them at the edges. */
@media (min-width: 600px) {
  .instrument-reading:not([data-wide]) > .instrument-twin:not([data-own]) { --out: min(50% - var(--figure) / 2, 50% - var(--letters) * 0.27 * var(--size) - 8px); max-width: calc(var(--out) - 16px); font-size: var(--ag-type-caption); }
  .instrument-reading:not([data-wide]) > .instrument-twin[data-side='left']:not([data-own]) { left: auto; right: calc(100% - var(--out)); text-align: right; }
  .instrument-reading:not([data-wide]) > .instrument-twin[data-side='right']:not([data-own]) { right: auto; left: calc(100% - var(--out)); text-align: left; }
}
/* Words as the reading take the whole width, so the small words stand above them, beside the name. */
.instrument-heading { align-self: center; max-width: 100%; font-size: var(--words); line-height: 1.08; font-weight: 600; letter-spacing: -0.02em; text-align: center; text-wrap: balance; }
.instrument-reading[data-heading] { grid-template-rows: auto calc(var(--top) * 0.235) 1fr; }
.instrument-reading[data-heading] > .instrument-twin { top: 8px; translate: none; }
@media (max-width: 359px) { .instrument-reading[data-heading] > .instrument-name { font-size: 16px; } }

/* Wide: both large numbers stand on the line --foot, their words hang under it. */
:is(.instrument-reading[data-wide], .instrument-score) { position: absolute; top: var(--foot); width: var(--side); height: auto; display: grid; grid-template-rows: none; padding: 0; pointer-events: none; }
.instrument-reading[data-wide] { inset-inline: var(--edge) auto; justify-items: start; }
.instrument-score { right: var(--edge); justify-items: end; text-align: right; }
/* The empty side of a sign lies outside the edge on which its ink stands, and still in its button. A number is never higher than the room over its line allows. */
.instrument-reading[data-wide] > .instrument-big, .instrument-count { position: absolute; bottom: 100%; display: grid; height: auto; padding-inline: 16px; font-size: round(down, min(200px, calc(var(--side) / (var(--letters) * 0.54 - 0.08)), calc((var(--foot) - var(--over) - 8px) / 0.73)), 1px); line-height: 0.73; font-weight: 600; white-space: nowrap; }
.instrument-reading[data-wide] > .instrument-big { left: -16px; }
.instrument-reading[data-wide] > .instrument-big > .ink-big { margin-inline-end: calc((var(--tight) - var(--after)) * 1em); }
.instrument-count { right: -16px; }
.instrument-count > .ink-big { margin-inline-start: calc(var(--before) * -1em); }
a.instrument-count { pointer-events: auto; cursor: pointer; }
.instrument-over { position: absolute; right: 16px; bottom: calc(100% + 12px); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); font-weight: 400; color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
:is(.instrument-reading[data-wide], .instrument-score) > .instrument-name { margin-top: 16px; font-size: var(--name); line-height: 1.25; letter-spacing: -0.02em; white-space: normal; }
:is(.instrument-reading[data-wide], .instrument-score) > .instrument-twin { position: static; translate: none; display: block; max-width: none; margin-top: 4px; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: inherit; }
:is(.instrument-reading[data-wide], .instrument-score) > .instrument-twin > b { margin-right: 1ch; }
:is(.instrument-reading[data-wide], .instrument-score) > .instrument-twin > span { display: inline-block; }
/* Under large words the name is a small one. */
.instrument-reading[data-wide] > .instrument-heading { position: absolute; left: 0; bottom: calc(100% - 0.18em); width: var(--side); text-align: left; }
:is(.instrument-reading[data-wide], .instrument-score)[data-heading] > .instrument-name { margin-top: 12px; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); letter-spacing: 0; }
:is(.instrument-reading[data-wide], .instrument-score)[data-heading] > .instrument-twin { margin-top: 0; }
:is(.instrument-reading, .instrument-score)[data-low] > .instrument-name { margin-top: 12px; }
.instrument-score[data-low] .instrument-over { bottom: calc(100% + 8px); }
/* Forced colours lay a ground under every word; that of the large number would cover the words beneath it. */
@media (forced-colors: active) { .instrument-count > strong { forced-color-adjust: none; color: CanvasText; } a.instrument-count > strong { color: LinkText; } }
</style>
