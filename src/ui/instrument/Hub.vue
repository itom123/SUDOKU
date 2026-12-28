<template>
  <!-- The black middle of the ring, and the one button of its page. It is a vessel: over a closed board the ink sinks, over an open one it rises. -->
  <button type="button" class="instrument-hub ink-press" :disabled="says.off" :data-same="says.is" :data-shut="shut || undefined" :data-cap="cap || undefined">
    <Vessel v-slot="{ ground }" :dry="shut"><slot :here="(ground === 'paper') === shut" /><span class="instrument-hub-word">{{ said[ground].word }}</span><Sentence class="instrument-hub-line" :class="{ 'sr-only': brief }" :text="said[ground].line" /></Vessel>
  </button>
</template>
<script lang="ts">
/**
 * What the hub says. `shut`: this board is closed, but a press leads to the way that opens it. `off`: there is nothing to press for. `is`: the name of an
 * act that takes the place of another one as soon as that is pressed, so that the second of two quick taps does not press it too (app/twice.ts).
 */
export interface HubWords { word: string; line: string; shut?: boolean; off?: boolean; is?: string }
</script>
<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import Sentence from '../parts/Sentence.vue'
import Vessel from './Vessel.vue'

/** `cap`: only its upper part is seen. `brief`: there is no room for the line. */
const props = defineProps<{ says: HubWords; cap?: boolean; brief?: boolean }>()
/** Over the words stands the figure, where the whole hub is seen. `here`: it is that of the ground that is seen at rest. */
defineSlots<{ default?(props: { here: boolean }): unknown }>()
const shut = computed(() => Boolean(props.says.shut || props.says.off))
/** What stands on paper and what on ink. The one that goes keeps its words until it is gone. */
const said = reactive({ paper: props.says, ink: props.says })
watch(() => props.says, says => { said[shut.value ? 'paper' : 'ink'] = says })
</script>
<style>
/* The one round thing, because it is the middle of a wheel. A closed board leaves it on paper. */
.instrument-hub { position: absolute; left: calc(var(--cx) - var(--hub)); top: calc(var(--cy) - var(--hub)); width: calc(2 * var(--hub)); height: calc(2 * var(--hub)); border-radius: 50%; color: var(--ag-paper); }
.instrument-hub[data-shut] { color: var(--ag-ink); }
.instrument-hub:disabled { cursor: inherit; }
.instrument-hub > .vessel { --deep: var(--seen); }
.instrument-hub .vessel-room[data-on='paper'] { box-shadow: inset 0 0 0 1px var(--ag-ink); }
.instrument-hub[data-cap] .vessel-room { justify-content: start; padding-top: calc(var(--hub) * 0.2); }
.instrument-hub:focus-visible { outline: none; }
@media (forced-colors: active) { .instrument-hub { border: 2px solid ButtonText; } }
.instrument-hub-word { font-size: var(--word); line-height: 1.25; font-weight: 600; white-space: nowrap; }
.instrument-hub-line { max-width: 28ch; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-wrap: balance; }
/* Where all of it is seen, what stands in it ends at the foot of its last line, so that it stands in the middle of the circle. Without a line that is the word, and
   Chinese and Korean signs hang a little under theirs. */
.instrument-hub:not([data-cap]) .instrument-hub-line { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-box: trim-end cap alphabetic; }
.instrument-hub:not([data-cap]) .instrument-hub-word:has(+ .instrument-hub-line:empty) { text-box: trim-end cap alphabetic; }
.instrument-hub:not([data-cap]) .instrument-hub-word:has(+ .instrument-hub-line:empty):is(:lang(zh), :lang(ko)) { padding-bottom: 0.09em; }
</style>
