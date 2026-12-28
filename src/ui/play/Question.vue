<template>
  <!-- A sentence in the place of the keys, and at the foot what can be done: the quiet act first, the ink field last. The three steps
       of a hint keep their places: the name of the technique has its line before it is told, and the sentence always two. -->
  <section class="play-panel" :aria-label="name || undefined">
    <div class="play-panel-words" :data-steps="steps !== undefined || undefined">
      <!-- While the game thinks, ticks run along the scale that is about to be filled. -->
      <p v-if="steps !== undefined" class="play-panel-steps" role="img" :aria-label="steps ? t('hint.step', { n: steps }) : text"><i v-for="n in 3" :key="n"><b v-if="n <= steps" class="ink-flood" data-from="left" :data-arrive="n > 1 || undefined" /></i><span v-if="!steps && thinking" class="play-panel-coming ink-coming"><i v-for="n in 3" :key="n"><b /></i></span></p>
      <h2 v-if="name" class="play-panel-name"><a v-if="href" class="text-button" :href="href" :title="t('hint.lesson')">{{ name }}</a><template v-else>{{ name }}</template></h2>
      <i v-else-if="steps" class="play-panel-name" />
      <p class="play-panel-sentence" :data-thinking="thinking || undefined"><span :key="text" :class="{ 'ink-slip': turned }"><Sentence :text="text" /></span></p>
      <button v-if="way" type="button" class="text-button" @click="$emit('way')">{{ way }}</button>
    </div>
    <div class="play-panel-foot ink-foot" :data-even="even || undefined">
      <button ref="other" type="button" class="ink-button" data-paper data-foot @click="$emit('quiet')">{{ quiet }}</button>
      <button v-if="!only" ref="main" :key="Number(steps === 3)" type="button" class="ink-button" :data-paper="!act || undefined" data-foot :disabled="!act" @click="$emit('act')">{{ act }}</button>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { t } from '../../i18n/index.ts'
import Sentence from '../parts/Sentence.vue'

const props = defineProps<{
  text: string; quiet: string; act: string
  /** A way out under the sentence, where both acts at the foot do something. */
  way?: string
  /** The name of a technique, and the lesson about it. */
  name?: string; href?: string
  /** How many of the three presses of a hint were made; 0 while there is none yet. */
  steps?: number
  thinking?: boolean
  /** Both acts weigh the same. */
  even?: boolean
}>()
defineEmits<{ quiet: []; act: []; way: [] }>()
/** Words that take the place of others slip into it. The first ones come with their paper, and so does what the game has thought out. */
const turned = ref(false)
watch(() => props.steps, (_, before) => { turned.value = Boolean(before) })
const main = ref<HTMLButtonElement | null>(null), other = ref<HTMLButtonElement | null>(null)
/** The act that a hint ends with has a button of its own. So the second of two quick taps on the one before does not write the digit (app/twice.ts). The focus goes along. */
watch(() => props.steps, () => { if (main.value && main.value === document.activeElement) void nextTick(() => main.value?.focus({ preventScroll: true })) })
/** There is nothing more to do here than to go. While the game thinks the place of the act is kept free. */
const only = computed(() => !props.act && !props.thinking)
defineExpose({ focus: () => (main.value ?? other.value)?.focus({ preventScroll: true }) })
</script>
<style>
.play-panel { display: flex; flex-direction: column; height: 100%; }
/* The words hang from the board that they speak of, as in a lesson. */
.play-panel-words { flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; align-items: center; gap: 8px; width: 100%; max-width: 560px; margin-inline: auto; padding: 8px 16px; text-align: center; }
.play-panel-steps, .play-panel-coming { display: flex; gap: 4px; }
/* 12 under the scale stands the name of the technique, and 8 under that the sentence. As long as the name is not told, they are 48 apart. */
.play-panel-steps { position: relative; margin-bottom: 4px; }
.play-panel-steps i { width: 24px; height: 4px; background: var(--ag-wall); }
.play-panel-steps b { display: block; height: 100%; background: var(--ag-zone); }
.play-panel-coming { position: absolute; inset: 0; }
.play-panel-name { min-height: 28px; font-size: 20px; line-height: 28px; font-weight: 600; }
.play-panel-words > .play-panel-name > .text-button { position: relative; display: inline-block; min-height: 0; padding: 0; font: inherit; white-space: normal; text-wrap: balance; }
/* A line of 28, and 44 for a finger. */
.play-panel-name > .text-button::before { content: ''; position: absolute; inset: min(0px, (100% - 44px) / 2) 0; }
.play-panel-sentence { font-size: 16px; line-height: 24px; text-wrap: balance; }
.play-panel-sentence > .ink-slip { display: block; }
[data-steps] > .play-panel-sentence { min-height: 48px; }
/* A high phone has room for more air. Where it is wide enough as well, and on a tablet, the sentence has the size that it has in a lesson. */
@container over (min-height: 320px) { .play-panel-words { padding-top: 24px; } }
@container over ((min-height: 380px) and (min-width: 390px)) or (min-width: 600px) {
  .play-panel-sentence { font-size: 20px; line-height: 28px; }
  [data-steps] > .play-panel-sentence { min-height: 56px; }
}
/* Most hints are there before anyone could read this. */
.play-panel-sentence[data-thinking] { animation: fade-in var(--ink-grow) steps(1, end) both; }
/* In a narrow column the way out takes a second line. */
.play-panel-words > .text-button { white-space: normal; text-align: inherit; }
.play-panel-foot { container: panel-foot / inline-size; }
.play-panel-foot > .ink-button { padding-inline: 8px; }
.play-panel-foot[data-even] > .ink-button { font-size: 14px; line-height: 20px; white-space: normal; text-wrap: balance; }
/* Beside the board of a small phone on its side the foot is so narrow that the larger words would touch the edges of their button, or be cut by them. */
@container panel-foot (max-width: 279px) { .play-panel-foot > .ink-button { padding-inline: 4px; font-size: 14px; line-height: 20px; white-space: normal; text-wrap: balance; } }
@media (forced-colors: active) { .play-panel-steps i, .play-panel-steps b { forced-color-adjust: none; background: GrayText; } .play-panel-steps b { background: CanvasText; } }
</style>
