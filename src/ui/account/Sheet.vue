<template>
  <!-- A sheet from below: paper from wall to wall, its words in a column on the axis, and at the foot what it does. Behind it the page is
       printed in halftone. Its movements are in motion/sheets.ts. -->
  <dialog ref="room" class="sheet-room" :aria-label="title" :aria-describedby="says ? id : undefined" @cancel.self.prevent="back ? $emit('back') : leave()" @close="shut">
    <i class="sheet-shade" aria-hidden="true" @click="leave()" />
    <div ref="paper" class="sheet" :data-foot="$slots.foot ? '' : undefined" @touchstart="touch" @touchmove="touch" @touchend="touch" @touchcancel="touch">
      <header class="sheet-head" :data-free="(fixed && !back) || undefined" @pointerdown="grab" @pointermove="pull($event.clientY, $event)" @pointerup="drop()" @pointercancel="drop(true)">
        <button v-if="back" type="button" :aria-label="t('back')" @click="$emit('back')"><Icon class="ink-go" data-to="back" name="chevronLeft" :size="20" flush="left" /></button>
        <h2 ref="name" tabindex="-1">{{ title }}</h2>
        <button v-if="!fixed" type="button" :aria-label="t('close')" @click="leave()"><Icon name="x" :size="20" flush="right" /></button>
      </header>
      <div ref="body" class="sheet-body" v-bind="reads ? { tabindex: 0, role: 'region', 'aria-label': title } : {}"><slot /></div>
      <slot name="foot" />
      <!-- What the page says while a sheet is open: the line behind it is out of hearing. -->
      <p class="sr-only" role="status">{{ notice?.text }}</p>
    </div>
  </dialog>
</template>
<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { t } from '../../i18n/index.ts'
import { notice } from '../app/toast.ts'
import { isForPage } from '../app/touch.ts'
import { halt, lowered, push, rise, settle, sink } from '../motion/sheets.ts'
import Icon from '../parts/Icon.vue'

/**
 * Open while it exists: show it with v-if, and take it away on `close`; it sinks by itself. `fixed` leaves only its own acts as ways
 * out. `page` names what stands in it now: when it changes, the new contents push the old ones aside, to the right when `back` has gone.
 * Where there is a way back, Escape goes it, one step after the other. `says`: it opens with a sentence (.sheet-text) that belongs to its
 * title. Whoever listens hears both, and not only the act that has the focus.
 */
const props = defineProps<{ title: string; says?: boolean; back?: boolean; fixed?: boolean; page?: string }>()
const emit = defineEmits<{ close: []; back: [] }>()
const room = ref<HTMLDialogElement | null>(null), paper = ref<HTMLElement | null>(null), name = ref<HTMLElement | null>(null), id = useId()
let before: Element | null = null, gone = false, speed = 0
/** The title has the focus at first, so that a sheet begins with its name, unless a part of it asks for the focus. */
const toTitle = (): void => name.value?.focus({ preventScroll: true })
onMounted(() => {
  before = document.activeElement
  const { documentElement: root } = document, bar = innerWidth > root.clientWidth
  if (props.says) paper.value!.querySelector('.sheet-text')!.id = id
  room.value!.showModal()
  // The page behind it stands still, and keeps the room of its scroll bar.
  root.dataset.sheet = bar ? 'bar' : ''
  if (!room.value!.querySelector('[autofocus]')) toTitle()
  rise(paper.value!)
})
onBeforeUnmount(() => {
  gone = true
  sink(paper.value!, speed)
  room.value?.close()
  delete document.documentElement.dataset.sheet
  if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
  // The button that opened it may be gone by now, as after signing in. Then the page goes on from its title.
  void nextTick(() => {
    const title = document.querySelector<HTMLElement>('main h1')
    if (!title || document.activeElement !== document.body || document.querySelector('dialog[open]')) return
    title.tabIndex = -1
    title.focus({ preventScroll: true })
  })
})
watch(() => props.page, () => { const move = push(paper.value!), deeper = Boolean(props.back); void nextTick(() => move(deeper)) }, { flush: 'pre' })
/** The browser lets nobody keep a dialog open: the third Escape closes it without asking. A question that has to be answered comes back. */
function shut(): void { if (gone) return; if (props.fixed) { room.value!.showModal(); toTitle() } else emit('close') }
defineExpose({ toTitle })

/** Longer than its room, and with nothing in it to press, the body is moved by the keys alone. So it is a stop on their way, and says whose it is. */
const body = ref<HTMLElement | null>(null), reads = ref(false)
const eye = new ResizeObserver(() => { const at = body.value; reads.value = at !== null && at.scrollHeight > at.clientHeight && !at.querySelector('a, button, input, select, textarea') })
onMounted(() => eye.observe(body.value!))
onBeforeUnmount(() => eye.disconnect())

function leave(thrown = 0): void { if (props.fixed) return; speed = thrown; emit('close') }

/* ----- A finger pulls the paper down, by any part of it that is not scrolled; the mouse by its head. Past a third of it, or thrown, it goes. */
/** In px per ms, over the last 100 ms. */
const THROWN = 0.5, SLACK = 6
let hold: { from: number; trail: { y: number; t: number }[] } | null = null, asked = false, rolls = false, start = { x: 0, y: 0 }
function take(y: number): void { halt(paper.value!); hold = { from: y - lowered(paper.value!), trail: [{ y, t: performance.now() }] } }
function pull(y: number, event: Event): void {
  if (!hold) return
  if (event.cancelable) event.preventDefault()
  const now = performance.now()
  hold.trail = [...hold.trail.filter(({ t }) => now - t < 100), { y, t: now }]
  paper.value!.style.transform = `translateY(${Math.max(0, y - hold.from)}px)`
}
function drop(stays = false): void {
  if (!hold) return
  const { trail } = hold, [first, last] = [trail[0]!, trail.at(-1)!], fast = (last.y - first.y) / Math.max(1, performance.now() - first.t), down = lowered(paper.value!)
  hold = null
  if (!stays && down > SLACK && fast > -THROWN && (fast > THROWN || down > paper.value!.offsetHeight / 3)) leave(Math.max(0, fast))
  else settle(paper.value!)
}
function grab(event: PointerEvent) {
  if (props.fixed || event.button || event.pointerType === 'touch' || (event.target as Element).closest('button')) return
  take(event.clientY);
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}
/** The first movement decides: straight down pulls the sheet, everything else is left to what lies under the finger. */
function touch(event: TouchEvent) {
  if (event.type === 'touchend' || event.type === 'touchcancel') { drop(event.type === 'touchcancel'); return }
  // Whoever enlarges the page, or moves it when it is enlarged, does so over a sheet as well.
  if (isForPage(event)) { asked = false; drop(true); return }
  const { clientX: x, clientY: y } = event.touches[0]!, list = (event.target as Element).closest('.sheet-body')
  if (event.type === 'touchstart') { asked = !props.fixed && event.touches.length === 1; rolls = list !== null && list.scrollHeight > list.clientHeight; start = { x, y }; return }
  // What does not scroll here must not scroll the page behind it.
  if (!rolls && event.cancelable) event.preventDefault()
  if (hold) { pull(y, event); return }
  if (!asked || Math.hypot(x - start.x, y - start.y) < SLACK) return
  asked = false
  if (y - start.y <= Math.abs(x - start.x) || (list && list.scrollTop > 0) || !event.cancelable) return
  take(y)
  pull(y, event)
}
</script>
<style>
.sheet-room { position: fixed; inset: 0; width: 100%; max-width: none; height: 100%; max-height: none; margin: 0; padding: 0; border: 0; background: none; color: var(--ag-ink); overflow: hidden; overflow: clip; }
.sheet-room::backdrop { background: none; }
/* The picture of a sheet that is gone already stands in nobody's way. */
.sheet-room[popover] { pointer-events: none; }
/* The page behind it as a print: its ink comes through a screen of 4px, and fine dots lie on its paper. */
.sheet-shade { position: absolute; inset: 0; background: conic-gradient(from 0deg at 1px 1px, transparent 75%, var(--ag-ink) 0) 0 0 / 4px 4px, radial-gradient(circle at center, transparent 1.1px, var(--ag-paper) 1.45px) 0 0 / 4px 4px; }
/* Not in WebKit: there the window must never change whether it can scroll (motion/transition.ts), and touch() holds the page. */
:root[data-sheet]:not([data-brittle]) { overflow: hidden; }
:root[data-sheet='bar'] { scrollbar-gutter: stable; }
/* It ends under the bar of a phone. --aside: what its notch takes beyond the margin of 16. The words keep free of it, on both sides alike, so that they stay on the axis. */
.sheet { --aside: max(0px, env(safe-area-inset-left) - 16px, env(safe-area-inset-right) - 16px); position: absolute; isolation: isolate; inset: auto 0 0; display: flex; flex-direction: column; max-height: calc(100% - env(safe-area-inset-top)); border-top: 2px solid var(--ag-ink); background: var(--ag-paper); }
/* While it stands higher than its place, there is paper under it too. */
.sheet::after { content: ''; position: absolute; z-index: -1; inset: 100% 0 auto; height: 100vh; background: var(--ag-paper); }
.sheet:not([data-foot]) { padding-bottom: env(safe-area-inset-bottom); }
/* What it held a moment ago lies in it at the same place, under its line. */
.sheet > .sheet[data-picture] { inset: 0 0 auto; max-height: 100vh; border: 0; background: none; }
.sheet > .sheet[data-picture]::after { content: none; }
.sheet-head { --side: 64px; flex: none; display: grid; grid-template-columns: var(--side) minmax(0, 1fr) var(--side); align-items: start; width: calc(100% - 2 * var(--aside)); max-width: 560px; margin-inline: auto; }
/* Nothing stands beside the title. */
.sheet-head[data-free] { --side: 16px; }
/* A name is never cut: a long one takes a second line. */
.sheet-head > h2 { grid-area: 1 / 2; padding-block: 12px; font-size: 20px; line-height: 28px; font-weight: 600; text-align: center; text-wrap: balance; }
/* The two signs stand with their ink on the edges of the lines below. */
.sheet-head > button { grid-area: 1 / 1; display: flex; align-items: center; justify-content: flex-start; height: 52px; padding-inline: 16px; }
.sheet-head > h2 + button { grid-area: 1 / 3; justify-content: flex-end; }
.sheet-head > h2:focus { outline: none; }
.sheet-head > button:focus-visible { outline-offset: -8px; }
@media (hover: hover) { .sheet-head > button:hover > .icon { stroke-width: 2.5; } }
.sheet-body { flex: 0 1 auto; min-height: 0; padding-inline: var(--aside); overflow-y: auto; }
.sheet-body > * { width: 100%; max-width: 560px; margin-inline: auto; }
.sheet-body:focus-visible { outline-offset: -2px; }
/* One line: a name at the left edge, what it is or does at the right one. 48 and its hairline, so that everything in it stands on whole pixels. */
.sheet-line { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 49px; padding: 4px 16px; border-top: 1px solid var(--ag-wall); font-size: 16px; line-height: 24px; text-align: left; }
.sheet-line > :first-child { min-width: 0; }
/* With a small line under the name. */
.sheet-line[data-two] { min-height: 65px; }
.sheet-line[data-two] > :first-child { display: grid; }
.sheet-line small { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-wrap: balance; color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
@media (hover: hover) { a.sheet-line:hover, button.sheet-line:hover, label.sheet-line:hover { background: var(--ag-hover); } }
.sheet-line:focus-visible { outline-offset: -4px; }
/* All choices in the lines of a sheet are equally wide, whatever stands in them and before them: 242, or what the longest name, of 77, leaves
   of the line. Where that is less than 226, only smaller words have 8 free at both sides. */
.sheet-line > .segments { flex: none; width: min(242px, 100% - 85px); }
.sheet-line > .segments .segments-field { padding-inline: 4px; }
.sheet-line > :first-child:has(~ .segments) { flex: none; }
.sheet-line:has(> .segments) { container-type: inline-size; }
@container (max-width: 310px) { .sheet-line > .segments .segments-field { font-size: var(--ag-type-caption); } }
.sheet-text { padding: 8px 16px 24px; font-size: 16px; line-height: 24px; text-align: center; text-wrap: balance; }
/* A phone on its side has room for two columns of lines. Each is as high as its words, also when the sheet has to scroll. */
@media (max-height: 480px) and (min-width: 640px) {
  .sheet-head { max-width: 760px; }
  .sheet-body:has(> .sheet-line) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: min-content; width: calc(100% - 2 * var(--aside)); max-width: 760px; margin-inline: auto; padding: 0; }
  .sheet-foot > button { --high: 52px; }
}
@media (forced-colors: active) { .sheet-shade { forced-color-adjust: none; background: Canvas; opacity: 0.72; } }
</style>
