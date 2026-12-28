<template>
  <!-- One player: rank, name and score stand on the tape, in columns that are the same in every row. A name that somebody has typed is drawn by one font of the device, our own words by ours. -->
  <span v-if="!bare" :key="day ?? 'boards'" class="rank-words">
    <b>{{ rank }}</b>
    <template v-if="row">
      <!-- One line of writing: the name, and on a day how hard his board was. A long name gives way, the level never does. -->
      <span class="rank-who"><component :is="row.name ? 'bdi' : 'span'" class="rank-name">{{ nameOf(row) }}</component> <small v-if="day && rung" class="rank-level">{{ levelName(rung) }}</small></span>
      <small v-if="aside" class="rank-aside" :data-zone="now && zoneOfBoard(now.stage)" :data-now="now ? '' : undefined"><span>{{ aside }}</span></small>
      <small v-if="row.boards" class="rank-how" :data-long="long">{{ howOf(row, Boolean(day)) }}</small>
      <strong v-if="plays" class="rank-play" :data-zone="rung && zoneOf(rung)">{{ t('hub.play') }}</strong><strong v-else>{{ number(row.score) }}</strong>
    </template>
  </span>
  <template v-if="grid">
    <!-- Whoever has no run yet sees what there is to win. The runs of two days are two pictures: the second one rises where the first one stood. -->
    <Field v-if="lone || !row?.boards" :key="day ?? 'boards'" :row="row" :day="Boolean(day)" :par="asked.par" :digits="asked.digits" :grid="grid" :height="height" :comes="comes" :stiff="stiff" />
    <Trace v-else-if="day" :key="day" :trace="row?.trace ?? []" :par="asked.par" :mode="mode" :width="grid.width" :dpr="grid.dpr" :height="height" :comes="comes" :stiff="stiff" :near="near" />
    <Tape v-else :tape="row?.tape || EMPTY" :grid="grid" :height="height" :now="now" :comes="comes" :stiff="stiff" :near="near" />
  </template>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { MODES } from '../../game/score.ts'
import { t } from '../../i18n/index.ts'
import type { RankRow } from '../../net/ranking.ts'
import { clock } from '../app/format.ts'
import { zoneOf } from '../level/zone.ts'
import type { Asked } from './boards.ts'
import Field from './Field.vue'
import type { Coming } from './moves.ts'
import Tape from './Tape.vue'
import Trace from './Trace.vue'
import { EMPTY, type Grid } from './tape.ts'
import { howOf, levelName, nameOf, number, playing, timeOf, zoneOfBoard } from './words.ts'

/** Of `Line` in List.vue, where it is said what they mean, and what all rows have in common. */
const props = defineProps<{
  row?: RankRow; rank: string; rung?: number; asked: Asked; plays?: boolean; lone?: boolean; bare?: boolean
  /** Which day it is whose run is meant. Without it the 144 boards are. */
  day?: string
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
/* The columns are as wide as the widest rank and the highest score of the list, so that every row has the same edges. What is not there takes no room, and a name of 24 signs has just enough on a phone, as long as no level stands beside it. */
.rank-words { display: grid; grid-template-columns: calc(var(--ranks, 2) * 16px) minmax(0, 1fr) auto auto minmax(calc(var(--scores, 7) * 12px + 12px), auto); align-items: baseline; height: 40px; padding: 12px 16px 0; white-space: nowrap; }
.rank-words > b { grid-column: 1; font-size: 28px; line-height: 28px; font-weight: 600; letter-spacing: -0.04em; }
.rank-who { grid-column: 2; display: flex; align-items: baseline; column-gap: 8px; min-width: 0; margin-inline: 8px; }
.rank-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 14px; font-weight: 600; }
.rank-words small { font-size: 11px; line-height: 14px; }
.rank-level { flex: none; }
.rank-words > small { margin-left: 8px; text-align: right; white-space: pre; }
.rank-aside { grid-column: 3; }
.rank-words > strong { grid-column: 5; margin-left: 12px; font-size: 20px; font-weight: 600; text-align: right; }
.rank-aside[data-now]::before { content: ''; display: inline-block; width: 8px; height: 8px; margin-right: 8px; background: var(--ag-zone); }
/* On the narrowest phones the name comes first. The square alone says that somebody plays, and the tape how long he took. */
@container (max-width: 359px) { .rank-aside > span { display: none; } .rank-aside[data-now]::before { margin-right: 0; } }
/* A wide row has room to say how somebody plays. */
.rank-words > .rank-how { grid-column: 4; display: none; margin-inline: 24px 12px; color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
@container (min-width: 1000px) { .rank-words > .rank-how { display: block; } }
/* The longest one stands in every row, unseen: so the column is equally wide in all of them. */
.rank-how::after { content: attr(data-long); display: block; height: 0; visibility: hidden; }
.rank-play::before { content: ''; display: inline-block; margin-right: 8px; border: 7px solid transparent; border-left: 11px solid var(--ag-zone); border-right: 0; }
/* The system chooses the ground of this row, and not every colour is seen on every ground. */
@media (forced-colors: active) { .rank-play::before { border-left-color: currentColor; } }
</style>
