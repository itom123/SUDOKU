<template>
  <!-- One player: rank, name and score stand on the tape, in columns that are the same in every row. A name that somebody has typed is drawn by one font of the device, our own words by ours. -->
  <span v-if="!bare" :key="day ? 'day' : 'boards'" class="rank-words">
    <b>{{ rank }}</b>
    <template v-if="row">
      <component :is="row.name ? 'bdi' : 'span'" class="rank-name">{{ nameOf(row) }}</component>
      <small v-if="aside" class="rank-aside" :data-zone="now && zoneOfBoard(now.stage)" :data-now="now ? '' : undefined" :data-long="day ? undefined : ''"><span>{{ aside }}</span></small>
      <small v-if="row.boards" class="rank-how" :data-long="long">{{ howOf(row, day) }}</small>
      <strong v-if="plays" class="rank-play">{{ t('hub.play') }}</strong><strong v-else>{{ number(row.score) }}</strong>
    </template>
  </span>
  <template v-if="grid">
    <!-- Whoever has no run yet sees what there is to win. -->
    <Field v-if="lone || !row?.boards" :key="String(day)" :row="row" :day="day" :par="board.par" :digits="board.digits" :grid="grid" :height="height" :comes="comes" :stiff="stiff" />
    <Trace v-else-if="day" :trace="row?.trace ?? []" :par="board.par" :mode="mode" :width="grid.width" :dpr="grid.dpr" :height="height" :comes="comes" :stiff="stiff" :near="near" />
    <Tape v-else :tape="row?.tape || EMPTY" :grid="grid" :height="height" :now="now" :comes="comes" :stiff="stiff" :near="near" />
  </template>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { MODES } from '../../game/score.ts'
import { t } from '../../i18n/index.ts'
import type { RankRow } from '../../net/ranking.ts'
import { clock } from '../app/format.ts'
import Field from './Field.vue'
import type { Coming } from './moves.ts'
import Tape from './Tape.vue'
import Trace from './Trace.vue'
import { EMPTY, type Grid } from './tape.ts'
import { howOf, nameOf, number, playing, timeOf, zoneOfBoard } from './words.ts'

/** Of `Line` in List.vue, where it is said what they mean, and what all rows have in common. */
const props = defineProps<{
  row?: RankRow; rank: string; plays?: boolean; lone?: boolean; bare?: boolean
  /** The run of a day instead of the 144 boards; `par` in seconds, `digits`: so many its board asks for. */
  day: boolean
  board: { par: number; digits: number }
  grid: Grid | null
  /** Of the tape. */
  height: number
  /** The longest line of the list that says how somebody plays. */
  long?: string
  comes?: Coming; stiff?: boolean; near?: boolean
}>()
const mode = computed(() => MODES[Math.max(0, props.row?.modes.findIndex(count => count > 0) ?? 0)]!)
/** Who plays now. One's own board needs no sign. */
const now = computed(() => (props.row?.me ? null : props.row?.now))
/** Beside the name: on a day the time, and only the square of who plays now; else the board that he plays, and how full it is. */
const aside = computed(() => (props.day ? (props.row?.boards ? clock(timeOf(props.row)) : '') : now.value ? playing(now.value) : ''))
</script>
<style>
/* The columns are as wide as the widest rank and the highest score of the list, so that every row has the same edges. What is not there takes no room, and a name of 24 signs has just enough on a phone. */
.rank-words { display: grid; grid-template-columns: calc(var(--ranks, 2) * 16px) minmax(0, 1fr) auto auto minmax(calc(var(--scores, 7) * 12px + 12px), auto); align-items: baseline; height: 32px; padding: 4px 16px 0; white-space: nowrap; }
.rank-words > b { grid-column: 1; font-size: 28px; line-height: 28px; font-weight: 600; letter-spacing: -0.04em; }
.rank-name { grid-column: 2; justify-self: start; max-width: calc(100% - 8px); margin-left: 8px; overflow: hidden; text-overflow: ellipsis; font-size: 14px; font-weight: 600; }
.rank-words > small { margin-left: 8px; font-size: 11px; line-height: 14px; text-align: right; white-space: pre; }
.rank-aside { grid-column: 3; }
.rank-words > strong { grid-column: 5; margin-left: 12px; font-size: 20px; font-weight: 600; text-align: right; }
.rank-aside[data-now]::before { content: ''; display: inline-block; width: 8px; height: 8px; margin-right: 8px; background: var(--ag-zone); }
/* On the narrowest phones the name comes first, and the square alone says that somebody plays. */
@container (max-width: 359px) { .rank-aside[data-long] > span { display: none; } .rank-aside[data-long]::before { margin-right: 0; } }
/* A wide row has room to say how somebody plays. */
.rank-words > .rank-how { grid-column: 4; display: none; margin-inline: 24px 12px; color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
@container (min-width: 1000px) { .rank-words > .rank-how { display: block; } }
/* The longest one stands in every row, unseen: so the column is equally wide in all of them. */
.rank-how::after { content: attr(data-long); display: block; height: 0; visibility: hidden; }
.rank-play::before { content: ''; display: inline-block; margin-right: 8px; border: 7px solid transparent; border-left: 11px solid var(--ag-zone-connect); border-right: 0; }
</style>
