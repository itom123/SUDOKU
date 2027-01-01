<template>
  <!-- One player. The digits of his rank are a vessel, as full as his score is beside that of the first. Beside them stand name and score, and one small thing. A name that somebody has typed is drawn by one font of the device, our own words by ours. -->
  <span v-if="!bare" :key="day ?? 'boards'" class="rank-words">
    <b class="ink-big" data-edge="left" :aria-hidden="row ? undefined : true" :style="bearings(rank)"><Gauge v-if="row?.boards && rank !== '–'" :value="rank" :shares="[share]" plain /><template v-else>{{ rank }}</template></b>
    <template v-if="row">
      <span class="rank-who">
        <component :is="row.name ? 'bdi' : 'span'" class="rank-name" :data-nameless="row.name || row.me ? undefined : ''">{{ nameOf(row) }}</component>
        {{ ' ' }}<small v-if="aside" class="rank-aside" :data-zone="now && zoneOfBoard(now.stage)" :data-now="now ? '' : undefined" :data-boards="counts || undefined">{{ aside }}</small>
      </span>
      {{ ' ' }}<span class="rank-sum">
        <strong v-if="plays" class="rank-play" :data-zone="rung ? zoneOf(rung) : board && zoneOfBoard(board)">{{ t('hub.play') }}</strong><strong v-else>{{ number(row.score) }}</strong>
        {{ ' ' }}<small v-if="next" class="rank-next">{{ `${next.far} ${next.word}` }}</small>
      </span>
    </template>
  </span>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { t } from '../../i18n/index.ts'
import type { RankRow } from '../../net/ranking.ts'
import { clock } from '../app/format.ts'
import { zoneOf } from '../level/zone.ts'
import Gauge from '../micro/Gauge.vue'
import { bearings } from '../parts/bearing.ts'
import { apart, boardName, levelName, nameOf, number, playing, timeOf, widthOf, zoneOfBoard } from './words.ts'

/** Of `Line` in List.vue, where it is said what they mean. */
const props = defineProps<{
  row?: RankRow; rank: string; share: number; rung?: number; board?: string; plays?: boolean; bare?: boolean; next?: { far: string; word: string }
  /** So many px are free for the small line. Without it there is enough. */
  room?: number
  /** Which day it is whose run is meant. Without it the 144 boards are. */
  day?: string
}>()
/** Who plays now. One's own board needs no sign. */
const now = computed(() => (props.row?.me ? null : props.row?.now))
/** On a day how hard his board was and how long it took, and only the square of who plays now. Else the board that he plays or that waits for him, or how many he has done. */
const counts = computed(() => !props.day && !props.plays && !now.value && Boolean(props.row?.boards))
/** How long it took stands there only where it has its room: half a time says something else. */
const aside = computed((): string => {
  const { row, day, board, plays, rung } = props
  if (day) { const level = levelName(rung), both = apart(level, row?.boards ? clock(timeOf(row)) : ''); return widthOf(both) + (now.value ? 16 : 0) > (props.room ?? Infinity) ? level : both }
  if (plays) return board ? boardName(board) : ''
  if (now.value) return playing(now.value)
  return counts.value ? t('rank.rowBoards', { n: row!.boards }) : ''
})
</script>
<style>
/* A row: the digits, the name over its small line, and the score, in one's own row over the way to the next rank. The first column is as wide as the digit of the
   first player, so that all names stand under his. The digits are made for the height of their row, and a rank of three signs for that column. */
.rank-words { --column: max(56px, 0.46 * var(--lead)); --digit: min(0.9 * var(--high), var(--column) / var(--ranks, 2) / 0.54); position: absolute; inset: 0; display: grid; grid-template-columns: var(--column) minmax(0, 1fr) auto; align-items: center; column-gap: 16px; padding: 0 16px; white-space: nowrap; }
.rank-words > b { font-size: var(--digit); line-height: 0.73; font-weight: 600; }
/* As a part of a line the vessel would hang up to 2px under its box. */
.rank-words > b:has(> .gauge) { display: grid; justify-content: start; }
.rank-who, .rank-sum { display: grid; min-width: 0; }
.rank-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 14px; line-height: 20px; font-weight: 600; }
/* Our word for somebody without a name is quieter than a name, and never larger than one. */
.rank-words .rank-name[data-nameless] { font-size: 14px; line-height: 20px; font-weight: 400; color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
.rank-words small { font-size: 11px; line-height: 14px; }
.rank-aside { overflow: hidden; text-overflow: ellipsis; white-space: pre; }
/* The square stands behind the words, so that they begin where the name does. */
.rank-aside[data-now]::after { content: ''; display: inline-block; width: 8px; height: 8px; margin-left: 8px; background: var(--ag-zone); }
/* Two lines have less empty over their letters than under them. So the ink of both stands on the middle of the digits. */
li:not([data-size]) :is(.rank-aside, .rank-next) { margin-bottom: 2px; }
.rank-sum { justify-items: end; text-align: right; }
.rank-sum > strong { font-size: 20px; line-height: 28px; font-weight: 600; }
/* Over the way to the next rank the score stands on the line of the name, and the way on that of its small line. */
.rank-sum:has(> .rank-next) > strong { line-height: 16px; margin-bottom: 4px; }
.rank-next { text-decoration: underline; text-underline-offset: 2px; }
.rank-play::before { content: ''; display: inline-block; margin-right: 8px; border: 7px solid transparent; border-left: 11px solid var(--ag-zone); border-right: 0; }
/* On a phone the name comes first, and the number of boards stands with the first three, in one's own row and on the card. */
@container rank (max-width: 599px) { li:not([data-size], [data-me]) .rank-aside[data-boards] { display: none; } }
/* The first three: large digits, and everything else under each other beside them. */
[data-size] .rank-words { grid-template-columns: auto minmax(0, 1fr); grid-template-rows: 1fr repeat(4, auto) 1fr; justify-items: start; column-gap: 8px; }
[data-size='lead'] .rank-words { --digit: calc(1.01 * var(--high)); grid-template-columns: var(--column) minmax(0, 1fr); column-gap: 16px; }
[data-size='next'] .rank-words { --digit: calc(0.82 * var(--high)); }
[data-size] .rank-words > b { grid-area: 1 / 1 / -1; align-self: center; }
[data-size] :is(.rank-who, .rank-sum) { display: contents; text-align: left; }
[data-size] .rank-name { grid-area: 2 / 2; max-width: 100%; }
[data-size] .rank-sum > strong { grid-area: 3 / 2; font-size: 14px; line-height: 20px; margin: 0; }
[data-size] .rank-aside { grid-area: 4 / 2; max-width: 100%; }
[data-size] .rank-next { grid-area: 5 / 2; text-decoration: none; }
[data-size='lead'] .rank-name { font-size: 20px; line-height: 28px; }
[data-size='lead'] .rank-sum > strong { font-size: 28px; line-height: 36px; }
/* On a narrow phone the way to the next rank takes two lines beside the large digits, and the small line gives its room to it. */
@container rank (max-width: 189px) { .rank-next { white-space: normal; } [data-me] .rank-who:has(~ .rank-sum > .rank-next) > .rank-aside { display: none; } }
/* A wide row has the edges of the first three: under the second stands the score, under the third the small line. So the eye has no long way from a name to its score. */
@container rank (min-width: 880px) {
  li:not([data-size]) .rank-words { grid-template-columns: var(--column) minmax(0, 1fr) calc(25% - 8px) calc(25% - 24px); }
  li:not([data-size]) :is(.rank-who, .rank-sum) { display: contents; }
  li:not([data-size]) .rank-name { grid-area: 1 / 2; }
  li:not([data-size]) .rank-sum > strong { grid-area: 1 / 3; line-height: 28px; margin: 0; text-align: left; }
  li:not([data-size]) .rank-aside { grid-area: 1 / 4; margin: 0; }
  li:not([data-size]) .rank-next { grid-area: 1 / 4; justify-self: end; margin: 0; }
}
/* The system chooses the ground of this row, and not every colour is seen on every ground. */
@media (forced-colors: active) { .rank-play::before { border-left-color: currentColor; } }
</style>
