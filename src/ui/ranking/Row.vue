<template>
  <!-- One player: rank, name and score, in columns that are the same in every row, and under them one bar, as long as his score is beside that of the first. A name that somebody has typed is drawn by one font of the device, our own words by ours. -->
  <span v-if="!bare" :key="day ?? 'boards'" class="rank-words">
    <b>{{ rank }}</b>
    <template v-if="row">
      <!-- One line of writing: the name, and on a day how hard his board was. A long name gives way, the level never does. -->
      <span class="rank-who"><component :is="row.name ? 'bdi' : 'span'" class="rank-name">{{ nameOf(row) }}</component> <small v-if="day && rung" class="rank-level">{{ levelName(rung) }}</small></span>
      <small v-if="aside.text" class="rank-aside" :data-zone="now && zoneOfBoard(now.stage)" :data-now="now ? '' : undefined" :data-boards="aside.boards || undefined"><span>{{ aside.text }}</span></small>
      <strong v-if="plays" class="rank-play" :data-zone="rung ? zoneOf(rung) : board && zoneOfBoard(board)">{{ t('hub.play') }}</strong><strong v-else>{{ number(row.score) }}</strong>
    </template>
  </span>
  <i v-if="!bare && row?.boards" class="rank-bar" aria-hidden="true" :style="{ '--share': share }" />
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { t } from '../../i18n/index.ts'
import type { RankRow } from '../../net/ranking.ts'
import { clock } from '../app/format.ts'
import { zoneOf } from '../level/zone.ts'
import { boardName, levelName, nameOf, number, playing, timeOf, zoneOfBoard } from './words.ts'

/** Of `Line` in List.vue, where it is said what they mean. */
const props = defineProps<{
  row?: RankRow; rank: string; share: number; rung?: number; board?: string; plays?: boolean; bare?: boolean
  /** Which day it is whose run is meant. Without it the 144 boards are. */
  day?: string
}>()
/** Who plays now. One's own board needs no sign. */
const now = computed(() => (props.row?.me ? null : props.row?.now))
/** One thing beside the name. On a day the time, and only the square of who plays now. Else the board that he plays or that waits for him, or how many he has done. */
const aside = computed((): { text: string; boards?: boolean } => {
  const { row, day, board, plays } = props
  if (day) return { text: row?.boards ? clock(timeOf(row)) : '' }
  if (plays) return { text: board ? boardName(board) : '' }
  if (now.value) return { text: playing(now.value) }
  return row?.boards ? { text: t('rank.rowBoards', { n: row.boards }), boards: true } : { text: '' }
})
</script>
<style>
/* The columns are as wide as the widest rank and the highest score of the list, so that every row has the same edges. The words stand close over their own bar, and far from the one above. */
.rank-words { position: absolute; inset: auto 0 16px; display: grid; grid-template-columns: calc(var(--ranks, 2) * 16px) minmax(0, 1fr) auto minmax(calc(var(--scores, 7) * 12px + 12px), auto); align-items: baseline; height: 40px; padding: 12px 16px 0; white-space: nowrap; }
.rank-words > b { grid-column: 1; font-size: 28px; line-height: 28px; font-weight: 600; letter-spacing: -0.04em; }
.rank-who { grid-column: 2; display: flex; align-items: baseline; column-gap: 8px; min-width: 0; margin-inline: 8px; }
.rank-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 14px; font-weight: 600; }
.rank-words small { font-size: 11px; line-height: 14px; }
.rank-level { flex: none; }
.rank-words > small { margin-left: 8px; text-align: right; white-space: pre; }
.rank-aside { grid-column: 3; }
.rank-words > strong { grid-column: 4; margin-left: 12px; font-size: 20px; font-weight: 600; text-align: right; }
.rank-aside[data-now]::before { content: ''; display: inline-block; width: 8px; height: 8px; margin-right: 8px; background: var(--ag-zone); }
/* On a phone the name comes first, and the number of boards stands on the card. */
@container (max-width: 599px) { .rank-aside[data-boards] { display: none; } }
/* On the narrowest ones the square alone says that somebody plays. */
@container (max-width: 359px) { .rank-aside > span { display: none; } .rank-aside[data-now]::before { margin-right: 0; } }
.rank-play::before { content: ''; display: inline-block; margin-right: 8px; border: 7px solid transparent; border-left: 11px solid var(--ag-zone); border-right: 0; }
.rank-bar { position: absolute; inset: auto 16px 8px; height: 8px; background: currentColor; transform: scaleX(var(--share)); transform-origin: left; transition: transform var(--ink-shut) var(--ag-ease); print-color-adjust: exact; }
/* The system chooses the ground of this row, and not every colour is seen on every ground. */
@media (forced-colors: active) { .rank-play::before { border-left-color: currentColor; } }
</style>
