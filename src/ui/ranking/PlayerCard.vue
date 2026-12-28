<template>
  <!-- One player on the instrument: his tape is the ring, his rank the reading. Compare puts one's own ring inside his. Whatever is compared stands in one order: you, then the other.
       Where there is nothing to read, one sentence stands in the place of the numbers, and the hub leads back. -->
  <section ref="root" class="player-card" :data-compare="compared || undefined" :data-bends="bends || undefined" :data-zone="zoneOf(board.level)" :style="{ '--both': Math.max(ahead.text.length, board.id.length) }" @keydown.esc="$emit('close')" @pointerdown.capture="straighten()">
    <h2 ref="title" class="sr-only" tabindex="-1">{{ listed(name, played ? t('rank.card', { n: rank }) : said) }}</h2>
    <a class="player-card-back" href="/ranking" :aria-label="t('back')" :title="t('back')" @click.prevent="$emit('close')"><Icon class="ink-go" data-to="back" name="chevronLeft" :size="20" flush="left" /></a>
    <!-- The half tone of the marks, and the tape on its strip of paper until it is the ring: then it lies in the instrument, under the needle. -->
    <svg class="player-card-tones" width="0" height="0" aria-hidden="true"><pattern id="rank-half" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 0h1.5v1.5h-1.5zM1.5 1.5h1.5v1.5h-1.5z" /></pattern>
      <g v-if="bends" ref="strip" class="player-card-bend"><path class="player-card-paper" /><path v-for="state in STATES" :key="state" class="instrument-mark" :data-is="state" /></g></svg>
    <Instrument :marks="marks" :at="at" :name="compared ? t('rank.ahead') : name || '\u00a0'" :typed="!compared && Boolean(row?.name)" :heading="said || undefined" :big="compared ? ahead.text : rank" :shares="compared ? ahead.shares : [1]" :left="left" :right="right" :score="score"
      :hub="hub" :words="words" :label="t('rank.ring', { name })" :spoken="spoken" @turn="turn" @settle="seen = $event" @press="press">
      <template #figure>
        <div v-if="played" class="player-card-figure">
          <Modes :bars="bars" flat />
          <BoardFigure :shape="shown.shape" :givens="shown.givens" :full="done" :shut="!done" ticks />
          <p v-if="compared" class="player-card-both"><span>{{ here(mineCard, mine)[0] }}</span><span>{{ board.id }}</span><span>{{ here(card, row)[0] }}</span></p>
          <p v-else>{{ apart(board.id, ...here(card, row)) }}</p>
        </div>
      </template>
      <!-- On a wide window the two players stand under the reading, and what is known of the board under the needle hangs under the second number. -->
      <template #under><div v-if="compared" class="player-card-sums"><Modes :bars="bars" /></div></template>
      <template #beside>
        <div v-if="played" class="player-card-side">
          <Modes v-if="!compared" :bars="bars" />
          <p v-for="(side, i) in sides" :key="i"><component :is="side.typed ? 'bdi' : 'span'">{{ side.name }}</component><span v-for="(fact, nth) in side.here" :key="nth">{{ fact }}</span></p>
        </div>
      </template>
      <!-- What he plays now is no part of a comparison, and the words over the two numbers need its room. -->
      <p v-if="row?.now && !compared" class="player-card-now" :data-zone="zoneOfBoard(row.now.stage)">{{ playing(row.now) }}</p>
    </Instrument>
    <!-- One's own ring is drawn into the wheel of the instrument, so that it turns with it. -->
    <Teleport v-if="compared && wheel" :to="wheel"><g class="player-card-inner ink-out" data-arrive><path v-for="state in STATES" :key="state" class="instrument-mark" :data-is="state" :d="inner[state]" /></g></Teleport>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { STAGES } from '../../data/boards.ts'
import { LEVEL_TEXTS, levelText } from '../../data/levels.ts'
import { boardWorth } from '../../game/score.ts'
import { listed, pick, t } from '../../i18n/index.ts'
import type { PlayerCard, RankingRefusal, RankRow } from '../../net/ranking.ts'
import { clock } from '../app/format.ts'
import { go } from '../app/router.ts'
import BoardFigure from '../instrument/BoardFigure.vue'
import Instrument, { type HubWords, type Score } from '../instrument/Instrument.vue'
import { stepFor, type MarkState } from '../instrument/ring.ts'
import { zoneOf } from '../level/zone.ts'
import { still } from '../motion/still.ts'
import Icon from '../parts/Icon.vue'
import { readTape } from '../../../worker/src/ranking-wire.ts'
import { bendTape, type Bent } from './bend.ts'
import Modes from './Modes.vue'
import { follow } from './moves.ts'
import { innerRing, lead, ringOf } from './ring.ts'
import { BOARDS, EMPTY, type Marks } from './tape.ts'
import { apart, nameOf, number, playing, zoneOfBoard } from './words.ts'

const props = defineProps<{
  /** What the ranking knows of the player; null as long as it has not come. */
  row: RankRow | null
  /** The same with the twelve best runs. */
  card: PlayerCard | null
  mine: RankRow | null
  mineCard: PlayerCard | null
  trouble: RankingRefusal | null
  /** The tape of the row that was pressed, as it stood in the window. The ring comes out of it. */
  from?: Marks | null
}>()
const emit = defineEmits<{ close: []; compare: [] }>()
const STATES: readonly MarkState[] = ['locked', 'open', 'started', 'done']
/**
 * Whose numbers stand here. The card knows the campaign alone, so somebody who is ranked on boards of a day only has none. A page of zeros would
 * make him look weak, and he may lead the day. One's own card stays as it is, because it leads to the record.
 */
const played = computed(() => (props.row?.boards || props.row?.me ? props.row : null))
const name = computed(() => (props.row ? nameOf(props.row) : '')), rank = computed(() => (played.value?.boards ? String(played.value.rank) : played.value ? '–' : ''))
const said = computed(() => (played.value ? '' : props.row ? t('rank.onlyDays') : props.trouble ? t(props.trouble === 'not_found' ? 'rank.gone' : props.trouble === 'offline' ? 'rank.offline' : 'rank.failed') : ''))
const words = computed(() => LEVEL_TEXTS.map(level => `${level.level} ${pick(level.name)}`))

/* ----- the ring and the board under its needle, which starts on the best one. As long as the card has not come that is reckoned from the tape, which knows how strong each run was */
const tape = computed(() => props.row?.tape || EMPTY), marks = computed(() => ringOf(tape.value)), step = stepFor(STAGES.length)
const best = computed(() => {
  const found = STAGES.findIndex(stage => stage.id === props.card?.best[0]?.stage), worth = readTape(tape.value).map((mark, i) => (mark?.strength ?? 0) * boardWorth(STAGES[i]!.effort))
  return found >= 0 ? found : Math.max(0, worth.indexOf(Math.max(...worth)))
})
/** The player has turned the ring himself, and it stays as he has left it. */
let turned = false
const at = ref(best.value)
function turn(to: number): void { turned = true; straighten(); at.value = to }
const board = computed(() => STAGES[at.value]!)
/** The board of the figure. While the ring turns, it is still the one before. */
const seen = ref(at.value), shown = computed(() => STAGES[seen.value]!), done = computed(() => marks.value[seen.value]!.state !== 'locked')
/** What is known of a player on this board: everything of his twelve best, of the others the mode. How well a board fitted him is a part of its score as well, where that made a difference. */
function here(card: PlayerCard | null, row: RankRow | null): string[] {
  const run = card?.best.find(run => run.stage === board.value.id), mark = readTape(row?.tape ?? '')[at.value]
  if (run) return [number(run.score.total), clock(run.elapsed), t('rank.slipsHere', { n: run.slips }), t(`rank.${run.mode}`), ...(run.score.fit === 1 ? [] : [`× ${number(run.score.fit)} ${t('sum.fit')}`])]
  return [mark ? t(`rank.${mark.mode}`) : t('rank.notDone')]
}
const spoken = computed(() => (compared.value ? listed(board.value.id, `${t('rank.you')}: ${listed(...here(props.mineCard, props.mine))}`, `${name.value}: ${listed(...here(props.card, props.row))}`) : listed(board.value.id, ...here(props.card, props.row))))

/* ----- one player, or two of them */
const compared = ref(false)
function press() {
  if (!played.value) { emit('close'); return }
  if (played.value.me) { go('/record'); return }
  straighten()
  compared.value = !compared.value
  if (!compared.value) return
  emit('compare')
  // The needle goes to the nearest board that both have finished, so that there is something to compare.
  const own = readTape(props.mine?.tape ?? ''), both = marks.value.flatMap((mark, i) => (mark.state !== 'locked' && own[i] ? [i] : []))
  turned = true
  at.value = both.sort((a, b) => Math.abs(a - at.value) - Math.abs(b - at.value))[0] ?? at.value
}
const ahead = computed(() => { const { mine, theirs } = lead(props.mine?.tape ?? '', props.row?.tape ?? ''), all = Math.max(1, mine + theirs); return { text: `${mine}:${theirs}`, shares: [mine / all, theirs / all] } })
const hub = computed((): HubWords => {
  if (!played.value) return { word: said.value ? t('back') : t('rank.compare'), line: '', off: !said.value }
  if (compared.value) return { word: t('done'), line: '', is: 'done' }
  // Nobody is compared with himself: his own card leads to the record.
  const line = t('rank.score', { n: number(played.value.score) })
  return played.value.me ? { word: t('record'), line } : { word: t('rank.compare'), line, off: !props.mine }
})
/** While two are compared, their points stand beside their names, over the bars. */
const left = computed((): [string, string] => (compared.value || !played.value ? ['', ''] : [played.value.slips.toFixed(1), t('rank.slips')]))
const right = computed((): [string, string] => (compared.value || !played.value ? ['', ''] : [played.value.tempo.toFixed(2), t('rank.tempo')]))
const score = computed((): Score | undefined => (compared.value ? { value: board.value.id, name: pick(levelText(board.value.level).name) } : played.value ? { value: String(played.value.boards), over: t('home.of', { n: STAGES.length }) } : undefined))
const bars = computed(() => (played.value ? [...(compared.value && props.mine ? [{ name: t('rank.you'), points: number(props.mine.score), modes: props.mine.modes }] : []), { name: name.value, typed: Boolean(played.value.name), points: number(played.value.score), modes: played.value.modes }] : []))

/** The board under the needle, for the second column of a wide window: of one player, or of both. */
const sides = computed(() => (compared.value ? [{ name: t('rank.you'), typed: false, here: here(props.mineCard, props.mine) }, { name: name.value, typed: Boolean(props.row?.name), here: here(props.card, props.row) }] : [{ name: board.value.id, typed: false, here: here(props.card, props.row) }]))
const inner = computed(() => innerRing(props.mine?.tape || EMPTY, step))
const root = useTemplateRef('root'), title = useTemplateRef('title'), wheel = shallowRef<Element | null>(null)

/*
 * ----- the card opens out of the row: its tape bends into the ring. The ring itself stands there from the first frame on, unseen under the tape: so a finger
 * that comes down has all of it at once. Every frame is written straight into the paths, and nothing else of the card is drawn anew for it.
 */
const bends = ref(Boolean(props.from) && !still()), strip = useTemplateRef('strip')
let stop = (): void => {}
function straighten(): void { stop(); stop = () => {}; bends.value = false }
function bend(): void {
  const { from } = props, laid = strip.value, place = (wheel.value!.parentElement as unknown as SVGGraphicsElement).getScreenCTM()
  if (!from || !laid || !place) { straighten(); return }
  const flat = from.map((one, i) => (i === 3 * BOARDS ? (one - place.f) / place.d : i % 3 ? one / place.a : (one - place.e) / place.a)), shapes = [...laid.children] as SVGPathElement[]
  wheel.value!.after(laid)
  stop = follow(root.value!, 'grow', way => {
    const drawn = bendTape(flat, marks.value, at.value, step, way)
    for (const shape of shapes) shape.setAttribute('d', drawn[(shape.dataset.is ?? 'paper') as keyof Bent])
  }, straighten)
}
// The best run is known when the card has come, and the needle goes to it as soon as the ring stands.
watch([best, () => !bends.value], ([to, stands]) => { if (stands && !turned) at.value = to })
onMounted(async () => {
  wheel.value = root.value!.querySelector('.instrument-ring g > g')
  title.value!.focus({ preventScroll: true })
  await nextTick()
  bend()
})
onBeforeUnmount(() => stop())
</script>
<style>
.player-card { position: relative; flex: 1 1 auto; min-height: 0; display: flex; container-type: size; }
.player-card-tones { position: absolute; }
.player-card-tones path { fill: var(--ag-ink); }
.player-card .instrument-mark[data-is='started'] { fill: url(#rank-half); }
.player-card-paper { fill: var(--ag-paper); }
/* As long as the tape bends, it is the ring. */
.player-card[data-bends] .instrument-ring :is(.instrument-mark, .instrument-caps):not(.player-card-bend > *) { visibility: hidden; }
/* Comparing, the reading has no small words beside it, but the way back stands at its upper corner; and the hub gives way to the second ring, which comes out from under it.
   --hang: how far under the names of a wide window the rest begins. */
.player-card { --hang: 16px; }
.player-card[data-compare] { --beside: 112px; --hang: 32px; }
.player-card[data-compare] .instrument-twin { display: none; }
.player-card .instrument-hub { transition: transform var(--ink-shut) var(--ag-ease); }
.player-card[data-compare] .instrument-hub { transform: scale(calc(158 / 204)); }
.player-card[data-compare] .instrument-group { display: none; }
.player-card-inner { --from: 0.8; }
/* Names are cut, never wrapped, and the large one leaves room for the way back. */
.player-card .instrument-name { max-width: calc(100% - 88px); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.player-card .instrument-twin { max-width: 84px; }
@container (max-aspect-ratio: 6 / 5) {
  .player-card:has(.player-card-now) .instrument-name { max-width: calc(100% - 236px); }
  /* The same twins as in the list. */
  .player-card .instrument-twin { gap: 4px; }
  .player-card .instrument-twin > b { font-size: 20px; line-height: 20px; }
}
/* It is the first thing on the card, for the eye, for the keys and for a reader. So it lies over the instrument, on the margin that this has (instrument/place.ts). */
.player-card-back { --edge: 16px; position: absolute; z-index: 1; left: calc(var(--edge) - 12px); top: 0; display: flex; align-items: center; width: 44px; height: 44px; padding-left: 12px; }
.player-card-back:focus-visible { outline-offset: -4px; }
.player-card-now { position: absolute; right: var(--edge); top: 14px; font-size: 12px; line-height: 16px; text-align: right; }
.player-card-now::before { content: ''; display: inline-block; width: 8px; height: 8px; margin-right: 8px; background: var(--ag-zone); }
/* The bar and the line under the figure need the whole width, however low the window is. --figure: so wide it is, for the small words beside it. */
.player-card .instrument-reading { --figure: min(100cqw - 32px, 420px); }
.player-card .instrument-figure { width: calc(100cqw - 32px); max-width: 420px; aspect-ratio: auto; }
.player-card-figure { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; gap: 8px; min-width: 0; min-height: 0; justify-items: center; font-size: 12px; line-height: 16px; }
.player-card-figure > p { white-space: pre-wrap; text-wrap: balance; text-align: center; }
.player-card-figure > .player-card-both { display: grid; grid-template-columns: 1fr auto 1fr; width: 100%; }
.player-card-both > :first-child { text-align: left; }
.player-card-both > :last-child { text-align: right; }
.player-card-side { display: none; }
/* Wide: the hub has room for the figure alone. What is known of the player hangs under the second number, in the width of its column. */
@container (min-aspect-ratio: 6 / 5) and (min-width: 560px) {
  .player-card-back { --edge: max(clamp(24px, round(down, 4.5cqw, 16px), 96px), var(--ag-notch) - (100vw - 100cqw) / 2); }
  .player-card .instrument-name, .player-card .instrument-twin { max-width: 100%; }
  /* Both large numbers are as large as the longer one allows. */
  .player-card[data-compare] :is(.instrument-reading, .instrument-score) { --letters: var(--both) !important; }
  .player-card-now { font-size: 14px; line-height: 20px; }
  .player-card-figure { grid-template-rows: minmax(0, 1fr); height: 100%; }
  .player-card-figure > :is(.modes, p) { display: none; }
  .player-card .instrument-hub-figure:empty { display: none; }
  .player-card-side { container-type: inline-size; }
  .player-card-side, .player-card-sums { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; width: min(320px, 100%); margin-top: var(--hang); font-size: 14px; line-height: 20px; }
  /* The board, or the player, and under it one fact in a line, as over them. */
  .player-card-side > p { display: grid; min-width: 0; text-align: right; white-space: nowrap; }
  .player-card-side > p > * { overflow: hidden; text-overflow: ellipsis; }
  .player-card-side > p > :first-child { font-weight: 600; }
  /* A name is cut after a whole sign. So its room is so many signs wide, and a hair more, and the points at its end stand on the edge. */
  .player-card-side > p > bdi { justify-self: end; width: calc(round(down, 100%, 1ch) + 0.1px); }
}
/* Under the numbers of a lower window there is room for fewer facts, and the first ones say the most: of two players the points and the time, in a low window the points alone. And there the bar has no words. */
@container (min-aspect-ratio: 6 / 5) and (max-height: 567px) { .player-card[data-compare] .player-card-side > p > :nth-child(n + 4) { display: none; } }
@container (min-aspect-ratio: 6 / 5) and (max-height: 523px) {
  .player-card-side, .player-card-sums { gap: 8px; margin-top: 8px; }
  .player-card-side .modes-words { display: none; }
}
/* There the words over the second number stand as high as what he plays now. So this goes to the way back, over the first number, which has no words there. */
@container (min-aspect-ratio: 6 / 5) and (min-width: 560px) and (max-height: 523px) { .player-card-now { inset: 12px auto auto calc(var(--edge) + 32px); } }
@container (min-aspect-ratio: 6 / 5) and (max-height: 379px) { .player-card-side { gap: 4px; } .player-card-side > p > :nth-child(n + 4) { display: none; } }
@container (min-aspect-ratio: 6 / 5) and (max-height: 331px) { .player-card[data-compare] .player-card-side > p > :nth-child(n + 3) { display: none; } }
@container (min-aspect-ratio: 6 / 5) and (max-height: 295px) { .player-card-side > p > :nth-child(n + 3) { display: none; } }
@media (forced-colors: active) { .player-card .instrument-name { position: relative; z-index: 1; } }
</style>
