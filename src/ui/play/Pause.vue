<template>
  <!-- The pause: how this run is played, a few acts, and the way on. It lies over tools and keys, so nothing moves. -->
  <section class="play-panel play-pause" :aria-label="t('play.pause')">
    <Segments class="play-modes" bare :model-value="mode" :label="t('mode.all')" :options="modes" @update:model-value="$emit('mode', $event)">
      <template #default="{ option }"><span class="play-mode"><span><b>{{ option.label }}</b><i>× {{ MODE_FACTOR[option.value] }}</i></span><small>{{ option.says }}</small></span></template>
    </Segments>
    <div class="play-pause-acts">
      <Tool v-for="act in acts" :key="act.id" :word="act.word" :aria-pressed="act.on" @click="$emit('act', act.id)"><Icon v-if="act.icon" :name="act.icon" :size="24" /><svg v-else class="play-pause-sliders" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M1 5h22M1 12h22M1 19h22" /><path d="M6 1.5h4v7h-4zM15 8.5h4v7h-4zM4 15.5h4v7h-4z" /></svg></Tool>
    </div>
    <button ref="main" type="button" class="ink-button" data-foot @click="$emit('on')">{{ t('hub.continue') }}</button>
  </section>
</template>
<script lang="ts">
export type PauseAct = 'fill' | 'check' | 'again' | 'print' | 'full' | 'share' | 'settings'
</script>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { MODES, MODE_FACTOR, type Mode } from '../../game/score.ts'
import { t } from '../../i18n/index.ts'
import { isFull, wayToFull } from '../app/screen.ts'
import Segments from '../motion/Segments.vue'
import Icon from '../parts/Icon.vue'
import type { IconName } from '../parts/iconPaths.ts'
import Tool from './Tool.vue'

const props = defineProps<{ mode: Mode; opens: (mode: Mode) => boolean; notes: boolean }>()
defineEmits<{ mode: [mode: Mode]; on: []; act: [act: PauseAct] }>()
const main = ref<HTMLButtonElement | null>(null)
const modes = computed(() => MODES.map(value => { const closed = !props.opens(value); return { value, closed, label: t(`mode.${value}`), says: t(closed ? 'mode.closed' : `mode.${value}.says`) } }))
/** A phone has more use for the whole screen than for a printer. Where its browser cannot give it at once, the act shows the steps that lead there. */
const way = matchMedia('(pointer: coarse)').matches ? wayToFull() : null, whole = computed(() => way === 'full' && isFull.value)
/** What is rare comes first, what helps last. The notes can be switched off: then the very last place is empty, and no other act moves. */
const acts = computed(() => {
  const all: { id: PauseAct; icon?: IconName; word: string; on?: boolean }[] = [
    { id: 'share', icon: 'link', word: t('pause.share') }, way ? { id: 'full', icon: whole.value ? 'shrink' : 'expand', word: t('set.full'), on: way === 'full' ? whole.value : undefined } : { id: 'print', icon: 'print', word: t('pause.print') }, { id: 'settings', word: t('settings') },
    { id: 'again', icon: 'refresh', word: t('pause.again') }, { id: 'check', icon: 'check', word: t('pause.check') }, { id: 'fill', icon: 'notes', word: t('pause.fill') },
  ]
  return props.notes ? all : all.slice(0, -1)
})
defineExpose({ focus: () => main.value?.focus({ preventScroll: true }) })
</script>
<style>
.play-modes { flex: none; min-height: var(--mode, 72px); }
.play-modes .segments-field { min-height: 0; padding: 0 4px; }
.play-mode { display: grid; }
.play-mode > span { display: flex; align-items: baseline; justify-content: center; gap: 8px; font-size: 14px; line-height: 20px; }
.play-mode b { font-weight: 600; }
.play-mode i, .play-mode small { font-size: var(--word); line-height: var(--lead); font-weight: 400; font-style: normal; }
.play-mode > small { white-space: normal; text-wrap: balance; }
/* Side by side the three share their rows. So the names stand on one line, and what they mean begins on one, however many lines it takes in this language. */
.play[data-layout='stack'] :is(.play-modes, .play-modes .segments-copy) { grid-template-rows: 1fr auto auto 1fr; grid-auto-rows: auto; }
.play[data-layout='stack'] .play-modes .segments-field { grid-row: 1 / -1; display: grid; grid-template: subgrid / minmax(0, 1fr); align-content: start; align-items: start; justify-content: stretch; gap: 0; }
.play[data-layout='stack'] .play-mode { display: contents; }
.play[data-layout='stack'] .play-mode > span { grid-row: 2; }
.play[data-layout='stack'] .play-mode > small { grid-row: 3; }
button.segments-field:not([aria-checked='true']) .play-mode > small { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), var(--ag-paper)); }
.play-pause-acts { flex: 1 1 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-content: space-evenly; min-height: 0; }
/* All signs of a row stand on one line, however many lines their words take. */
.play-pause-acts > .play-tool { align-content: start; min-height: 52px; }
.play-pause-acts .play-tool-face > span { white-space: normal; text-align: center; text-wrap: balance; }
.play-pause-sliders { fill: currentColor; stroke: currentColor; stroke-width: 1.5; }
.play-pause-sliders > :last-child { stroke: none; }
</style>
