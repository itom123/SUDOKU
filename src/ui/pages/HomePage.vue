<template>
  <main class="screen home" :data-zone="zoneOf(board.level)">
    <h1 class="sr-only">{{ t('game') }}</h1>
    <Instrument :marks="marks" :at="at" :name="pick(text.name)" :big="board.id" :shares="[levelShare(board.level), workOn(board.id).share]" :left="[pick(text.rank), `${size} × ${size}`]" :right="[pick(text.year), pick(text.place)]" :brief="[pick(text.brief?.year ?? text.year), pick(text.brief?.place ?? text.place)]"
      :hub="hubFor(shown.id)" :words="words" :score="{ value: String(session.totals.done), over: t('home.of', { n: STAGES.length }), href: '/record', label: listed(session.totals.done, t('home.of', { n: STAGES.length }), t('record')) }"
      :label="t('home.ring')" :spoken="spoken" opens :open-label="`${board.id}. ${listed(t('level.name', { n: board.level }), pick(text.name))}`" @turn="turned = $event" @settle="seen = $event" @press="press" @name="go(`/level/${board.level}`)">
      <template #figure><BoardFigure :shape="shown.shape" :givens="shown.givens" :written="work.written" :full="work.share === 1" :shut="stateOf(shown.id) === 'locked'" ticks /></template>
    </Instrument>
  </main>
</template>
<script lang="ts">
/** Where the player left the ring, as long as the same board is next: whoever looks at a level and comes back finds it as it was. */
const left: { at: number | null; next: string | null } = { at: null, next: null }
</script>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { STAGES } from '../../data/boards.ts'
import { LEVEL_TEXTS, levelText } from '../../data/levels.ts'
import { SHAPES } from '../../engine/shape.ts'
import { listed, pick, t } from '../../i18n/index.ts'
import { go, type Route } from '../app/router.ts'
import { session, stateOf } from '../app/session.ts'
import BoardFigure from '../instrument/BoardFigure.vue'
import Instrument from '../instrument/Instrument.vue'
import type { RingMark } from '../instrument/ring.ts'
import { dialShows, onDial } from '../level/passage.ts'
import { hubFor, levelShare, timeOf, wayTo, workOn } from '../level/stage.ts'
import { zoneOf } from '../level/zone.ts'
import type { Part } from '../motion/transition.ts'

/** A board that has just been finished does not turn into the figure of the next one. */
defineOptions({ parts: (other: Route): Part[] => (other.page === 'play' && other.stage !== dialShows() ? ['number', 'name'] : ['number', 'name', 'figure']) })

/** Each mark is as long as its board is hard, on a logarithmic scale from the lightest of the 144 to the heaviest. */
const work144 = STAGES.map(stage => Math.log(stage.effort)), least = Math.min(...work144), most = Math.max(...work144)
const marks = computed<RingMark[]>(() => STAGES.map(({ id, level }, i) => ({ id, group: level, length: most > least ? (work144[i]! - least) / (most - least) : 1, state: stateOf(id), zone: zoneOf(level) })))
const words = computed(() => LEVEL_TEXTS.map(level => `${level.level} ${pick(level.name)}`))

/** The needle stands on the board that is next, until the player turns the ring. */
const turned = ref(left.next === session.next ? left.at : null)
watch(turned, at => { Object.assign(left, { at, next: session.next }) })
const at = computed(() => turned.value ?? Math.max(0, session.next ? STAGES.findIndex(stage => stage.id === session.next) : STAGES.length - 1))
const board = computed(() => STAGES[at.value]!), text = computed(() => levelText(board.value.level)), size = computed(() => SHAPES[board.value.shape].n)
const spoken = computed(() => listed(board.value.id, pick(text.value.name), pick(text.value.rank), t(`state.${stateOf(board.value.id)}`), timeOf(board.value.id)))
/** The board of the figure and of the hub. While the ring turns, it is still the one before. */
const seen = ref(at.value), shown = computed(() => STAGES[seen.value]!), work = computed(() => workOn(shown.value.id))
watch(shown, ({ id }) => { onDial.value = id }, { immediate: true })

/** A closed board shows the way: the ring turns to the board that opens it. */
function press(): void {
  if (stateOf(board.value.id) !== 'locked') { go(`/play/${board.value.id}`); return }
  const { first } = wayTo(board.value)
  turned.value = STAGES.findIndex(stage => stage.id === first)
}
</script>
<style>
/* The hub reaches under the lower edge. The box must not scroll there when the hub gets the focus. */
.home > .instrument { overflow: clip; }
</style>
