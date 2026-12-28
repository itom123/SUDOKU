<template>
  <!-- What the keyboard can do, at a board or on the ring of the days. -->
  <Sheet :title="t('tool.keys')" @close="$emit('close')">
    <dl class="play-key-list">
      <div v-for="line in lines" :key="line.word"><dt><kbd v-for="(cap, i) in line.caps" :key="i">{{ cap.text }}<template v-if="cap.arrow"><Icon class="play-key-arrow" name="arrowRight" :style="{ rotate: `${ARROWS[cap.arrow].turn}deg` }" /><span class="sr-only">{{ t(ARROWS[cap.arrow].word) }}</span></template></kbd></dt><dd>{{ t(line.word) }}</dd></div>
    </dl>
    <p v-if="!letters" class="play-key-off">{{ t(about === 'days' ? 'keys.offSigns' : 'keys.off') }}</p>
  </Sheet>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { symbol } from '../../engine/codec.ts'
import { t, type Key } from '../../i18n/index.ts'
import Sheet from '../account/Sheet.vue'
import Icon from '../parts/Icon.vue'

/** `n`: the signs of this board. `letters`: the single letters are commands. */
const props = withDefaults(defineProps<{ about?: 'board' | 'days'; n?: number; notes?: boolean; letters: boolean }>(), { about: 'board', n: 9 })
defineEmits<{ close: [] }>()
const mac = /Mac|iP(hone|ad)/.test(navigator.platform)
/** One arrow, turned: the fonts have only two of the four. */
const ARROWS = { up: { turn: -90, word: 'viewUp' }, down: { turn: 90, word: 'viewDown' }, left: { turn: 180, word: 'viewLeft' }, right: { turn: 0, word: 'viewRight' } } as const
interface Cap { text?: string; arrow?: keyof typeof ARROWS }
const capsOf = (keys: readonly (string | Cap)[]): Cap[] => keys.map(key => (typeof key === 'string' ? { text: key } : key))
type Line = [Key, (string | Cap)[]]
const DAYS: Line[] = [
  ['keys.day', [{ arrow: 'left' }, { arrow: 'right' }]], ['keys.week', [{ arrow: 'up' }, { arrow: 'down' }]], ['keys.monthEnds', ['Home', 'End']], ['keys.month', [{ text: 'Page', arrow: 'up' }, { text: 'Page', arrow: 'down' }]], ['keys.play', ['Enter']],
]
const DAY_SIGNS: Line[] = [['keys.easier', ['−', '+']], ['keys.today', ['T']], ['keys.left', ['L']], ['keys.months', ['M']], ['keys.list', ['?']]]
const lines = computed(() => {
  const digits = '1–9', signs = props.n > 9 ? [digits, `A${props.n > 10 ? `–${symbol(props.n)}` : ''}`] : [digits]
  const always: Line[] = props.about === 'days' ? DAYS : [
    ['keys.move', [{ arrow: 'up' }, { arrow: 'down' }, { arrow: 'left' }, { arrow: 'right' }]], ['keys.box', [{ text: 'Page', arrow: 'up' }, { text: 'Page', arrow: 'down' }]], ['keys.ends', ['Home', 'End']], ['keys.sign', signs],
    ...(props.notes ? [['keys.corner', ['Shift', digits]], ['keys.centre', [mac ? 'Cmd' : 'Ctrl', digits]]] as Line[] : []),
    ['keys.penTurn', [t('keys.space')]], ['keys.erase', ['Delete', '0']], ['keys.out', ['Esc']],
  ]
  const letters: Line[] = props.about === 'days' ? DAY_SIGNS : [
    ['keys.pens', props.notes ? ['Z', 'X', 'V', 'N'] : ['Z', 'N']], ['keys.empty', ['J']], ['keys.undo', ['U', 'Y']], ['keys.hint', ['H']], ['keys.check', ['K']], ['keys.pause', ['P']], ['keys.only', ['G']],
    ...(props.n > 10 ? [['keys.view', ['Q']]] as Line[] : []), ['keys.where', ['W']], ['keys.missing', ['M']], ['keys.read', ['R', 'L', 'O']], ['keys.list', ['?']],
  ]
  return [...always, ...(props.letters ? letters : [])].map(([word, keys]) => ({ word, caps: capsOf(keys) }))
})
</script>
<style>
.sheet-body > .play-key-list { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); column-gap: 40px; max-width: 1120px; padding: 0 16px 16px; }
/* The cross stands at the edge of the list, not somewhere over it. */
.sheet:has(.play-key-list) > .sheet-head { max-width: 1120px; }
.play-key-list > div { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 48px; padding-block: 4px; border-top: 1px solid var(--ag-wall); font-size: 14px; line-height: 20px; }
.play-key-list dd { text-wrap: balance; }
.play-key-list dd::first-letter { text-transform: uppercase; }
.play-key-list dt { order: 2; display: flex; flex: none; gap: 4px; }
/* The letter stands in the middle of its key and of the words beside it: the font alone would set it half a pixel too high. */
.play-key-list kbd { display: inline-flex; align-items: center; justify-content: center; gap: 4px; min-width: 28px; height: 28px; padding: 1px 8px 0; border-width: 1px 1px 2px; font-weight: 600; }
.play-key-arrow { margin-inline: -4px; }
.sheet-body > .play-key-off { padding: 0 16px 24px; font-size: 14px; line-height: 20px; text-align: center; }
</style>
