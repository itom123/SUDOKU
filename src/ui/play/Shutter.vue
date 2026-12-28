<template>
  <!-- A window, and a paper that rises in it over what stands in this place, behind one hard edge, and sinks again. What lies under it can be used as
       soon as it goes, and called back half-way it goes on from where it is. It has sunk when it is out of sight: the end of its way up may be told late. -->
  <div class="shutter" :data-open="open || undefined" :data-small="small || undefined" :inert="!open" @transitionend.self="open || $event.propertyName !== 'visibility' || sunk()"><div ref="paper" class="shutter-paper"><slot /></div></div>
</template>
<script setup lang="ts">
import { nextTick, onBeforeUnmount, useTemplateRef, watch } from 'vue'
import { push } from '../motion/sheets.ts'
import { timeOf } from '../motion/still.ts'

/**
 * It fills the part that holds it. `small`: a line and no page. `page` names what stands on it: when that changes
 * while it lies there, the new part pushes the one before aside, to the right with `back`.
 */
const props = defineProps<{ open: boolean; small?: boolean; page?: string; back?: boolean }>()
const emit = defineEmits<{ /** It has sunk, and nobody sees any more what stands on it. */ gone: [] }>()
const paper = useTemplateRef('paper')
let frame = 0, late: ReturnType<typeof setTimeout> | undefined
const wait = (): void => { cancelAnimationFrame(frame); clearTimeout(late) }
function sunk(): void { wait(); emit('gone') }
/** Where nothing moves, no movement comes to its end either. */
watch(() => props.open, open => { wait(); if (!open) frame = requestAnimationFrame(() => { late = setTimeout(sunk, 2 * timeOf('leave')) }) })
onBeforeUnmount(wait)
watch(() => [props.page, props.open] as const, ([page, open], [before, lay]) => {
  if (page === before || !open || !lay) return
  const move = push(paper.value!), deeper = !props.back
  void nextTick(() => move(deeper))
})
</script>
<style>
/* The window cuts off what has not come up yet. So a paper that lies below its place is no part of the page, and nobody can scroll to it. */
.shutter { position: absolute; z-index: 1; inset: 0; overflow: hidden; overflow: clip; visibility: hidden; transition: visibility 0s var(--ink-leave); }
.shutter[data-open] { visibility: inherit; transition: none; }
.shutter[data-small] { transition-delay: var(--ink-small); }
.shutter-paper { position: relative; height: 100%; background: var(--ag-paper); transform: translateY(calc(100% + 2px)); transition: transform var(--ink-leave) var(--ag-ease-out); }
/* The edge of a paper is a line of ink, as that of a sheet. It stands over the paper: so it comes first, and when the paper lies in its place it has left the window. */
.shutter-paper::before { content: ''; position: absolute; inset: -2px 0 auto; border-top: 2px solid var(--ag-ink); }
/* It begins a frame ahead: so the first picture after the finger shows its edge already. */
.shutter[data-open] > .shutter-paper { transform: none; transition: transform var(--ink-shut) var(--ag-ease-in) calc(var(--ink-shut) / -15); }
.shutter[data-small] > .shutter-paper { transition-duration: var(--ink-small); }
.shutter[data-small][data-open] > .shutter-paper { transition-duration: var(--ink-slide); }
/* What stood on it a moment ago (motion/sheets.ts) */
.shutter-paper > .shutter-paper { position: absolute; inset: 0; transform: none; transition: none; }
</style>
