<template>
  <!-- What stands in a control, once on paper and once on ink. The ink sinks and rises between the two, and every word turns over exactly where it ends. -->
  <span class="vessel" :data-dry="dry || undefined" :data-unseen="unseen || undefined"><span v-for="ground in (['paper', 'ink'] as const)" :key="ground" class="vessel-room" :data-on="ground" data-centre @transitionend="ended"><slot v-if="pours || (ground === 'paper') === dry" :ground="ground" /></span></span>
</template>
<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { still } from '../motion/still.ts'

/** `dry`: it stands on paper. */
const props = defineProps<{ dry?: boolean }>()
/** Drawn twice while the ink moves, so it holds words and signs, and nothing to press. */
defineSlots<{ default(props: { ground: 'paper' | 'ink' }): unknown }>()
/** What changes before the first frame is drawn moves for nobody. */
const unseen = ref(true)
onMounted(() => requestAnimationFrame(() => { unseen.value = false }))
/** The ink moves, so both grounds are seen. */
const pours = ref(false)
watch(() => props.dry, () => { pours.value = !unseen.value && !still() })
function ended({ propertyName }: TransitionEvent): void { if (propertyName === 'clip-path') pours.value = false }
</script>
<style>
/* It fills its control and has its form. --deep: as much of it as is seen, and so far the ink sinks. */
.vessel { --deep: 100%; position: absolute; inset: 0; display: grid; border-radius: inherit; }
.vessel-room { grid-area: 1 / 1; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; border-radius: inherit; background: var(--ground); }
/* The ink lies over the paper. What is covered whole, or has run dry, is not there. Its cut lies a pixel outside: it falls on whole pixels, and would take
   the edge off a round control that begins between two of them. */
.vessel-room[data-on='paper'] { --ground: var(--ag-paper); color: var(--ag-ink); visibility: hidden; transition: background-color var(--ink-press) var(--ag-ease), visibility 0s var(--ink-shut); }
.vessel-room[data-on='ink'] { --ground: var(--ag-ink); color: var(--ag-paper); clip-path: inset(-1px); transition: background-color var(--ink-press) var(--ag-ease), clip-path var(--ink-shut) var(--ag-ease), visibility 0s; }
.vessel[data-dry] > [data-on='paper'] { visibility: visible; transition: background-color var(--ink-press) var(--ag-ease), visibility 0s; }
.vessel[data-dry] > [data-on='ink'] { clip-path: inset(var(--deep) -1px -1px); visibility: hidden; transition: background-color var(--ink-press) var(--ag-ease), clip-path var(--ink-shut) var(--ag-ease), visibility 0s var(--ink-shut); }
.vessel[data-unseen] > .vessel-room { transition: none; }
/* The line of the focus lies in it: it covers that of its control. */
:focus-visible > .vessel > .vessel-room { outline: var(--ag-focus) solid; outline-offset: -8px; }
/* In a field from wall to wall a line shows on paper where the ink would begin; a foot has that line already. At the foot of the window the words stay above the bar of the phone. */
.ink-button:not(.ink-foot > *) > .vessel > [data-on='paper'] { background: linear-gradient(var(--ag-ink), var(--ag-ink)) 0 0 / 100% 1px no-repeat var(--ground); }
.ink-button[data-foot] > .vessel > .vessel-room { padding-bottom: var(--bar, env(safe-area-inset-bottom)); }
/* What cannot act yet has a grey word. */
:is(:disabled, [aria-disabled='true']) > .vessel > [data-on='paper'] { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), var(--ag-paper)); }
@media (hover: hover) { button:hover:enabled:not([aria-disabled]) > .vessel > [data-on='ink'] { --ground: var(--ag-ink-hover); } button:hover:enabled:not([aria-disabled]) > .vessel > [data-on='paper'] { --ground: var(--ag-hover); } }
</style>
