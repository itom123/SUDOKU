<template>
  <!-- What the game reads: which board, how long, how much is left. On a phone one line; on a wide window each part goes to a
       place of its own, and the two large numbers stand on one height. -->
  <header class="play-head" :data-wide="wide || undefined" :data-free="free || undefined" :style="{ '--letters': Math.max(3, id.length, String(left).length) }">
    <div class="play-head-id">
      <a class="play-head-back ink-press" :href="home" :aria-label="wide ? listed(t('back'), name) : t('back')" @click.prevent="$emit('leave')"><Icon class="ink-go" data-to="back" name="chevronLeft" :size="20" flush="left" /><span v-if="wide" class="ink-line">{{ name }}</span></a>
      <h1 tabindex="-1">
        <span class="sr-only">{{ title }}</span>
        <span v-if="wide" class="play-head-big ink-big" data-edge="left" :style="bearings(id)" aria-hidden="true"><Gauge :value="id" :shares="shares" /></span>
        <template v-else><b aria-hidden="true">{{ id }}</b><span aria-hidden="true">{{ name }}</span></template>
      </h1>
      <p v-if="wide" class="play-head-twin"><b>{{ rank }}</b><span>{{ size }}</span></p>
    </div>
    <!-- The time stands on the axis. Under it, on the line of the small words, what a press does and how the run is played. -->
    <button type="button" class="play-head-time ink-press" :aria-label="timed ? t(paused ? 'play.pausedSpoken' : 'play.timeSpoken', { time: clock(elapsed), mode: t(`mode.${mode}`) }) : `${t(paused ? 'hub.continue' : 'play.pause')}. ${t(`mode.${mode}`)}`" @click="$emit('pause')">
      <b v-if="timed" aria-hidden="true">{{ clock(elapsed) }}</b><PauseSign v-else :paused="paused" data-large />
      <span class="play-head-mode" aria-hidden="true"><PauseSign v-if="timed" :paused="paused" /><GlitchValue :value="t(`mode.${mode}`)" /></span>
    </button>
    <div class="play-head-count">
      <p><span class="sr-only">{{ t('play.leftSpoken', { n: left }) }}</span><b aria-hidden="true"><span v-if="wide" class="play-head-big ink-big" data-edge="right" :style="bearings(String(left))"><GlitchValue :value="String(left)" /></span><template v-else>{{ left }}</template></b><span aria-hidden="true">{{ t('play.left') }}</span></p>
      <!-- The boxes of the board, each filled as far as it is written -->
      <svg class="play-head-boxes" :viewBox="`0 0 ${boxes.wide} ${boxes.high}`" aria-hidden="true" focusable="false"><path class="play-head-empty" :d="boxes.all" /><path :d="boxes.ink" /></svg>
    </div>
  </header>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import type { Shape } from '../../engine/shape.ts'
import type { Mode } from '../../game/score.ts'
import { listed, t } from '../../i18n/index.ts'
import { clock } from '../app/format.ts'
import GlitchValue from '../brand/GlitchValue.vue'
import Gauge from '../micro/Gauge.vue'
import { bearings } from '../parts/bearing.ts'
import Icon from '../parts/Icon.vue'
import PauseSign from './PauseSign.vue'

const props = defineProps<{
  id: string; name: string; rank: string; size: string; home: string
  /** What the board is called in full. */
  title: string
  /** How full each number of the id stands, 0 to 1. */
  shares: readonly number[]
  /** Ms on the clock, and whether the player wants to see them. */
  elapsed: number; timed: boolean; mode: Mode
  /** The press goes on instead of pausing. */
  paused: boolean
  /** Nothing is written yet, so the mode can still be any. */
  free: boolean
  /** Empty cells. */
  left: number
  shape: Shape; digits: ArrayLike<number>
  wide: boolean
}>()
defineEmits<{ pause: []; leave: [] }>()

/** Units of the drawing: each box is 10 high, and as wide as the whole needs to be square. */
const boxes = computed(() => {
  const { n, r, c, units } = props.shape, across = n / c, down = n / r, high = down * 12 - 2, w = (high + 2) / across - 2, out = { ink: '', all: '', wide: high, high }
  for (let box = 0; box < n; box++) {
    const x = box % across * (w + 2), y = Math.floor(box / across) * 12, tall = 10 * units[2 * n + box]!.filter(cell => props.digits[cell]).length / n
    out.ink += `M${x} ${y + 10 - tall}h${w}v${tall}h${-w}z`
    out.all += `M${x} ${y}h${w}v10h${-w}z`
  }
  return out
})
</script>
<style>
.play-head { flex: none; display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); height: 48px; font-size: var(--word); line-height: var(--lead); white-space: nowrap; }
.play-head b { font-weight: 600; }
.play-head:not([data-wide]) h1 > span:last-child, .play-head :is(.play-head-count > p, .play-head-twin) > span:last-child, .play-head-mode { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), var(--ag-paper)); }
.play-head-id { display: flex; align-items: center; min-width: 0; }
/* The way back is as wide as a finger needs it, from the edge of the phone on, and the words lie over it. The ink of its arrow stands on the edge of the board. */
.play-head-back { flex: none; display: flex; align-items: center; width: 44px; height: 100%; min-height: 48px; margin: 0 -20px 0 -8px; padding-left: 8px; }
.play-head-back:focus-visible, .play-head-time:focus-visible { outline-offset: -4px; }
/* The second of the two words at each side and the word under the time stand on one line. */
.play-head-id > h1 { position: relative; display: grid; min-width: 0; padding-top: 2px; font: inherit; pointer-events: none; }
/* A long name takes a second line rather than losing its end, and its lines are 2px closer. One line of it stands in the middle of a whole one,
   so that both sides of the head are equally high and their words stand on the same two lines. */
.play-head:not([data-wide]) .play-head-id > h1 { grid-auto-rows: minmax(var(--lead), auto); align-items: center; }
.play-head:not([data-wide]) .play-head-id > h1 > span:last-child { white-space: normal; text-wrap: balance; line-height: calc(var(--lead) - 2px); }
.play-head-time { display: grid; align-content: center; justify-items: center; min-width: 88px; height: 100%; min-height: 48px; }
/* Safari forgets a press when the words under the mouse are replaced before it ends, and these are every second. So the button alone takes it. */
.play-head-time > * { pointer-events: none; }
.play-head-time > b { margin-bottom: -2px; font-size: 20px; line-height: 20px; }
@media (min-width: 600px) { .play-head-time > b { line-height: 24px; } }
.play-head-mode { display: flex; align-items: baseline; gap: 4px; }
.play-head-mode > .play-sign { color: var(--ag-ink); }
/* Without a clock its sign has the place of the time. */
.play-sign[data-large] { width: 12px; height: 14px; margin-block: 3px 1px; }
@media (min-width: 600px) { .play-sign[data-large] { margin-block: 5px 3px; } }
/* The line says that it can be chosen, as long as it can. */
.play-head[data-free] .play-head-mode > .glitch-value > span:last-child { text-decoration: underline; text-underline-offset: 2px; }
@media (hover: hover) { .play-head-time:hover > .play-head-mode { color: inherit; } }
.play-head-count { display: flex; align-items: center; justify-content: flex-end; gap: 8px; min-width: 0; }
.play-head-count > p { display: grid; padding-top: 2px; text-align: right; }
.play-head-boxes { flex: none; width: 24px; height: 24px; fill: currentColor; }
.play-head-empty { fill: var(--ag-wall); }
@media (forced-colors: active) { .play-head-boxes { fill: CanvasText; } .play-head-empty { fill: GrayText; } }

/* Beside the board: two large numbers on one height, their twins under them */
.play-head[data-wide] :is(.play-head-id, .play-head-time, .play-head-count) { font-size: 14px; line-height: 20px; }
.play-head[data-wide] .play-head-id { display: grid; align-content: start; justify-items: start; }
.play-head[data-wide] .play-head-back { gap: 8px; width: auto; max-width: 100%; height: 44px; min-height: 0; margin: -16px 0 0; padding: 0; font-weight: 600; }
.play-head[data-wide] .play-head-id > h1 { display: block; margin-top: 4px; padding: 0; }
.play-head[data-wide] .play-head-big { font-size: min(132px, calc(var(--panel) / var(--letters) / 0.56)); }
.play-head[data-wide] .play-head-twin { display: grid; margin-top: 16px; }
.play-head[data-wide] .play-head-time { justify-items: start; min-width: 0; height: auto; margin: 24px 0 0 -8px; padding: 8px; text-align: left; }
/* A clock does not follow the bearing of every digit, or it would tremble. This is what stands empty before most of them. */
.play-head[data-wide] .play-head-time > b { margin: 0 0 0 -0.06em; font-size: 36px; line-height: 40px; }
.play-head[data-wide] .play-head-count { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 16px 12px; padding: 32px 0 0; }
.play-head[data-wide] .play-head-count > p { display: contents; }
.play-head[data-wide] .play-head-count > p > b { grid-column: 1 / -1; text-align: right; }
.play-head[data-wide] .play-head-boxes { width: 40px; height: 40px; }
</style>
