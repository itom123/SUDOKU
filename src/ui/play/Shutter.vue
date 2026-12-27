<template>
  <!-- A paper that rises over what stands in its place, behind one hard edge, and sinks again. What lies under it can be used as soon as it
       goes, and called back half-way it goes on from where it is. It has sunk when it is out of sight: the end of its way up may be told late. -->
  <div ref="paper" class="shutter" :data-open="open || undefined" :data-small="small || undefined" :inert="!open" @transitionend.self="open || $event.propertyName !== 'visibility' || sunk()"><slot /></div>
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
/* The lower edge cuts off what has not come up yet: as far as the paper stands below its place, so much of it is cut. */
.shutter { position: absolute; z-index: 1; inset: 0; overflow: hidden; overflow: clip; background: var(--ag-paper); transform: translateY(100%); clip-path: inset(0 0 100%); visibility: hidden; transition: transform var(--ink-leave) var(--ag-ease-out), clip-path var(--ink-leave) var(--ag-ease-out), visibility 0s var(--ink-leave); }
/* It begins a frame ahead: so the first picture after the finger shows its edge already. */
.shutter[data-open] { --ahead: calc(var(--ink-shut) / -15); transform: none; clip-path: inset(0); visibility: inherit; transition: transform var(--ink-shut) var(--ag-ease-in) var(--ahead), clip-path var(--ink-shut) var(--ag-ease-in) var(--ahead); }
.shutter[data-small] { transition-duration: var(--ink-small), var(--ink-small), 0s; transition-delay: 0s, 0s, var(--ink-small); }
.shutter[data-small][data-open] { transition-duration: var(--ink-slide); transition-delay: var(--ahead); }
</style>
