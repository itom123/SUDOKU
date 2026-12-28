<template>
  <!-- The finished board: the picture it leaves, the time, the run, what it was worth, and the next board. -->
  <section class="play-done" :style="{ '--time': Math.max(LEAST, inkOf(time)), '--score': Math.max(...grown.map(inkOf)), '--rank': rankSigns }">
    <div class="play-done-field">
      <div class="play-done-top">
        <button type="button" class="ink-press" data-at="left" :aria-label="t('back')" @click="$emit('leave')"><Icon class="ink-go" data-to="back" name="chevronLeft" :size="20" flush="left" /></button>
        <button ref="anew" type="button" class="ink-press" :aria-label="t('done.again')" :title="t('done.again')" @click="ask(true)"><Icon name="refresh" :size="20" /></button>
        <button type="button" class="ink-press" data-at="right" :aria-label="t('pause.share')" :title="t('pause.share')" @click="share"><Icon name="link" :size="20" flush="right" /></button>
      </div>
      <div class="play-done-picture" data-part="figure"><Rings class="play-done-rings" :shape="shape.key" :digits="result.game.digits" :last="result.last" /></div>
      <p v-if="again" ref="line" class="play-done-hear"><span class="ink-slip" role="alert">{{ t('done.againAsk') }}</span><button type="button" class="text-button" @click="table.again()">{{ t('done.yes') }}</button><button type="button" class="text-button" @click="ask(false)">{{ t('done.no') }}</button></p>
      <p v-else-if="hearing" ref="line" class="play-done-hear">
        <button v-if="hearing === 'offer'" type="button" class="text-button" @click="hear"><Icon name="sound" :size="20" />{{ t('done.hear') }}</button>
        <template v-else><span class="ink-slip" role="alert">{{ t('done.keepSound') }}</span><button type="button" class="text-button" @click="keep(true)">{{ t('done.yes') }}</button><button type="button" class="text-button" @click="keep(false)">{{ t('done.no') }}</button></template>
      </p>
      <p v-else-if="offered" class="play-done-hear"><button type="button" class="text-button" @click="whole"><Icon name="expand" :size="20" flush="left" />{{ t('set.full') }}</button></p>
    </div>
    <h1 ref="title" class="play-done-time" tabindex="-1"><span class="sr-only">{{ t('done.spoken', { board: listed(id, name), time }) }}</span><span class="ink-big" :data-edge="edges ? 'left' : undefined" :style="bearings(time)" aria-hidden="true">{{ time }}</span></h1>
    <div class="play-done-twins" :style="{ '--parts': twins.length }"><p v-for="(twin, i) in twins" :key="twin.word" :data-side="sideOf(i, twins.length)"><b>{{ twin.value }}</b><span>{{ twin.word }}</span></p></div>
    <Barcode class="play-done-code" :data-arrive="result.old ? undefined : ''" :run="result.run" :solution="result.game.digits" :elapsed="result.game.elapsed" :par="table.par.value" />
    <div v-if="score" class="play-done-worth">
      <p class="play-done-score"><span class="sr-only">{{ t('done.points', { n: total }) }}</span><span class="ink-big" :data-edge="wide ? 'right' : 'left'" :style="bearings(counted)" aria-hidden="true"><GlitchValue :value="counted" /></span></p>
      <a v-if="rank" class="play-done-rank ink-press" href="/ranking"><span class="sr-only">{{ t('rank.card', { n: rank.after }) }}. </span><b class="ink-slip" aria-hidden="true"><template v-if="climbed"><i>{{ rank.before }}</i> &gt; </template>{{ rank.after }}</b><span>{{ t(day ? 'done.rankDay' : 'done.rankOf', { n: number(rank.of) }) }}</span></a>
      <button v-else-if="!session.player && result.finished && !late" type="button" class="play-done-sign text-button" @click="askSignIn()">{{ t('rank.signIn') }}</button>
    </div>
    <ul v-if="score" class="play-done-sum" :style="{ '--parts': columnsOf(sum.length) }"><li v-for="(part, i) in sum" :key="part.word" :data-side="sideOf(i, columnsOf(sum.length))" :data-pale="i > at || undefined"><b>{{ part.value }}</b><span>{{ part.word }}</span></li></ul>
    <p v-if="lines.length" class="play-done-line"><Sentence v-for="line in lines" :key="line" :text="line" /></p>
    <button type="button" class="play-done-next ink-press" :data-zone="ahead.zone" :aria-label="ahead.spoken" @click="$emit('next', ahead.path)">
      <span class="play-done-to" :data-day="ahead.day" :data-long="ahead.day && isOfAnotherYear(ahead.day) ? '' : undefined"><strong v-if="ahead.shape && !ahead.day" class="ink-big" data-edge="left" :style="bearings(ahead.big)">{{ ahead.big }}</strong><strong v-else>{{ ahead.big }}</strong><span v-if="ahead.about" class="play-done-about"><b>{{ ahead.about[0] }}</b><span>{{ ahead.about[1] }}</span></span></span>
      <span class="play-done-way"><span v-if="ahead.shape" class="play-done-figure"><BoardFigure :shape="ahead.shape" :givens="ahead.givens" /></span><svg class="ink-go" width="16" height="24" viewBox="0 0 16 24" aria-hidden="true"><path d="M0 0L16 12L0 24z" /></svg></span>
    </button>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { stageOf } from '../../data/boards.ts'
import { RUNGS, isOpen } from '../../data/days.ts'
import { levelText } from '../../data/levels.ts'
import type { ShapeKey } from '../../engine/shape.ts'
import { STAGE_COUNT, dayId, dayOf, finishedIn, placeOf } from '../../game/campaign.ts'
import { boardOf } from '../../game/daily.ts'
import { addressOf, resultText } from '../../game/share.ts'
import { listed, localeTag, pick, t } from '../../i18n/index.ts'
import { clock } from '../app/format.ts'
import { offersFull, turnFull, wayToFull } from '../app/screen.ts'
import { askIcon, askSignIn, session, setSetting } from '../app/session.ts'
import { inkOnTop } from '../app/theme.ts'
import { toast } from '../app/toast.ts'
import GlitchValue from '../brand/GlitchValue.vue'
import BoardFigure from '../instrument/BoardFigure.vue'
import { dayNamed, isOfAnotherYear, minutesLeft, spanInWords } from '../level/days.ts'
import { zoneOf, type Zone } from '../level/zone.ts'
import Rings from '../micro/Rings.vue'
import { timeOf } from '../motion/still.ts'
import { bearings } from '../parts/bearing.ts'
import Icon from '../parts/Icon.vue'
import Sentence from '../parts/Sentence.vue'
import type { RunResult } from '../ranking/outbox.ts'
import { dayToPlay, offerOf } from './ahead.ts'
import Barcode from './Barcode.vue'
import { passOn } from './pass.ts'
import { sound, wake } from './sound.ts'
import type { Result, Table } from './table.ts'

const props = defineProps<{
  table: Table; result: Result; id: string; name: string
  /** What the server makes of the run; null while it has not answered. */
  answer: RunResult | null
  /** The board to go on with; null when all are done. */
  next: string | null
  layout: 'stack' | 'wide' | 'low'
}>()
const emit = defineEmits<{ next: [path: string]; leave: [] }>()

const { shape } = props.table, stage = props.table.sheet.stage, place = placeOf(stage), day = dayOf(stage)
const time = computed(() => clock(props.result.game.elapsed))
/** Beside other things the time stands on the left edge, and under a wide picture the score on the right one. */
const wide = computed(() => props.layout === 'wide'), edges = computed(() => props.layout !== 'stack')
/** How wide the ink of a number is as .ink-big draws it, in em. A short time does not grow larger than one of five signs. */
const inkOf = (text: string): number => { const { '--before': before, '--after': after } = bearings(text); return text.length * 0.54 + 0.06 - before - after }
const LEAST = 2.6
const number = (value: number) => new Intl.NumberFormat(localeTag.value).format(value)

interface Twin { value: string; word: string }
const twins = computed((): Twin[] => {
  const { finished, facts, run: { hints, mode } } = props.result, { done } = session.totals
  const help: Twin = mode === 'guided' ? { value: t('done.helped'), word: hints ? t('sum.hints', { n: hints }) : t('rank.guided') } : { value: t(facts?.slips ? 'done.alone' : 'done.clean'), word: facts?.slips ? t('sum.slips', { n: facts.slips }) : t('sum.noSlip') }
  if (!finished) return [help, { value: `${shape.n} × ${shape.n}`, word: t('done.own') }]
  const best: Twin = { value: t('done.best', { time: clock(finished.record.best) }), word: t(finished.firstTime ? 'done.first' : finished.best ? 'done.newBest' : 'done.oldBest') }
  const level = place && finishedIn(session.records, place.level)
  return [help, best, level === STAGE_COUNT && finished.firstTime && done < 144 ? { value: `${STAGE_COUNT} / ${STAGE_COUNT}`, word: t('done.level', { n: place!.level }) } : day ? { value: String(session.totals.daily), word: t('days.played', { n: session.totals.daily }) } : { value: `${done} / 144`, word: t('done.boards') }]
})

/** The parts of a line: three stand on the edges and on the axis, four in four columns. More of them take a second line. */
const columnsOf = (count: number): number => (count > 4 ? 3 : count)
const sideOf = (i: number, columns: number): 'left' | 'axis' | 'right' => (i % columns === columns - 1 ? 'right' : columns === 3 && i % columns === 1 ? 'axis' : 'left')

/** The number of the server counts; until it comes, ours stands there, made by the same rule. */
const score = computed(() => props.answer?.score ?? props.result.score), total = computed(() => (score.value ? number(score.value.total) : '')), rank = computed(() => props.answer?.rank)
const climbed = computed(() => Boolean(rank.value?.before) && rank.value!.before !== rank.value!.after)
/** How many signs the rank has: the score beside it leaves it room. 0 stands for the way to sign in. */
const rankSigns = computed(() => (rank.value ? String(rank.value.after).length + (climbed.value ? String(rank.value.before).length + 3 : 0) : 0))
const sum = computed((): Twin[] => {
  const { board, tempo, slips, mode, hints, bare, again, fit } = score.value!, { facts } = props.result, times = (value: number) => `× ${number(value)}`
  return [
    { value: number(board), word: t('sum.board') }, { value: times(tempo), word: t('sum.tempo') }, { value: times(slips), word: facts?.slips ? t('sum.slips', { n: facts.slips }) : t('sum.noSlip') },
    ...(mode !== 1 ? [{ value: times(mode), word: t(`rank.${facts?.mode ?? 'classic'}`) }] : []), ...(hints !== 1 ? [{ value: times(hints), word: t('sum.hints', { n: facts?.hints ?? 0 }) }] : []),
    ...(bare !== 1 ? [{ value: times(bare), word: t('sum.bare') }] : []), ...(again !== 1 ? [{ value: times(again), word: t('sum.again') }] : []), ...(fit !== 1 ? [{ value: times(fit), word: t('sum.fit') }] : []),
  ]
})
/** The day of this board was over: the run is kept, but it is in no ranking. The server knows it best; until it has answered, the time of the finish says it. */
const late = computed(() => { const { finished } = props.result; return day !== null && (props.answer?.score ? props.answer.late === true : !isOpen(day.date, finished?.firstTime ? finished.record.first : undefined)) })
/** He had finished another board of this day before. Whether that one stands in the ranking only the server knows: what he did as a guest does not. */
const second = computed(() => day !== null && RUNGS.some(({ rung }) => rung !== day.rung && (session.records.get(dayId(day.date, rung))?.first ?? Infinity) < (props.result.finished?.record.first ?? 0)))
/** The levels that this board has opened, and why there is no score or why it does not count. After a board of a day one line says what to know of it: nothing more to come today is the last thing. */
const lines = computed(() => {
  const { fault, finished } = props.result, why = props.answer?.line ?? (fault === 'part' ? t('sum.unranked') : fault ? t(`rank.fault.${fault === 'fast' || fault === 'long' ? fault : 'log'}`) : '')
  const ofDay = !day || why ? '' : late.value ? t('done.late') : second.value && props.answer?.best === false ? t('done.second') : day.date === session.archive.last ? t('done.tomorrow', { time: spanInWords(minutesLeft.value) }) : ''
  return [...(finished?.opened ?? []).map(level => t('done.opened', { n: level })), why, ofDay].filter(Boolean)
})
/**
 * The number grows along its own sum: at first the board alone, then one factor after the other, and each lights up as it comes.
 * Who wants no motion, and who sees the board once more, finds it whole.
 */
const at = ref(props.result.old || matchMedia('(prefers-reduced-motion: reduce)').matches ? Infinity : 0)
/** What the number says after each part of the sum. On the way it can have more signs than at the end. */
const grown = computed((): string[] => {
  if (!score.value) return ['']
  const { board, tempo, slips, mode, hints, bare, again, fit } = score.value, steps = [board]
  for (const factor of [tempo, slips, ...[mode, hints, bare, again, fit].filter(factor => factor !== 1)]) steps.push(steps.at(-1)! * factor)
  return [...steps.slice(0, -1).map(step => number(Math.round(step))), total.value]
})
const counted = computed(() => grown.value[Math.min(at.value, grown.value.length - 1)]!)
let start: ReturnType<typeof setTimeout> | undefined, beat: ReturnType<typeof setInterval> | undefined
/** First the run is drawn while the picture opens. Only then the number begins to count. */
onMounted(() => { if (score.value && at.value < Infinity) start = setTimeout(() => { beat = setInterval(() => { if (++at.value >= sum.value.length) clearInterval(beat) }, 300) }, timeOf('grow')) })
onBeforeUnmount(() => { clearTimeout(start); clearInterval(beat) })

/** After a board of a day another one that he has not played. `givens` stays empty until its file is here; when it does not come, as without a network, the campaign goes on. */
const nextDay = computed(() => { const date = day && dayToPlay(day.date); return date ? offerOf(date) : null }), dayBoard = shallowRef<{ id: string; givens: string } | null>(null), gone = ref('')
watch(() => nextDay.value?.id, id => {
  if (id) boardOf(id).then(board => { if (board) dayBoard.value = { id, givens: board.givens }; else gone.value = id }, () => { gone.value = id })
}, { immediate: true })
/** The way on: the next board, after the last one the certificate, and for a board of one's own another one. */
interface Ahead { big: string; spoken: string; path: string; day?: string; zone?: Zone; shape?: ShapeKey; givens: string; about?: [string, string] }
const ahead = computed((): Ahead => {
  const date = nextDay.value, file = props.next ? stageOf(props.next) : undefined, word = t(props.result.finished ? 'certificate' : 'done.other')
  if (date && date.id !== gone.value) {
    const big = dayNamed(date.date), about: [string, string] = [t('days.level', { n: date.rung }), t('days.left')]
    return { big, spoken: listed(t('done.next'), big, ...about), path: `/play/${date.id}`, day: date.date, zone: zoneOf(date.rung), shape: RUNGS[date.rung - 1]!.shape, givens: dayBoard.value?.id === date.id ? dayBoard.value.givens : '', about }
  }
  if (!props.result.finished || !file) return { big: word, spoken: word, path: props.result.finished ? '/certificate' : '/open', givens: '' }
  const { name, rank } = levelText(file.level), about: [string, string] = [pick(name), pick(rank)]
  return { big: file.id, spoken: listed(t('done.next'), file.id, ...about), path: `/play/${file.id}`, zone: zoneOf(file.level), shape: file.shape, givens: file.givens, about }
})

// Hearing: offered with the first board that was ever finished

const hearing = ref<'offer' | 'keep' | null>(!session.settings.sound && props.result.finished?.firstTime && session.records.size === 1 ? 'offer' : null)
function hear() { hearing.value = 'keep'; lead(first); void wake().then(() => sound.board(shape, props.result.game.digits)) }
function keep(on: boolean) { setSetting('sound', on); hearing.value = null; lead(() => title.value) }
/** The whole screen: offered once on each phone, with the first board that has nothing else to ask. */
const offered = ref(!hearing.value && props.result.finished !== null && !props.result.old && offersFull())
function whole() { offered.value = false; if (wayToFull() === 'full') void turnFull(true); else askIcon() }
/** The picture and the score of this run go when the board begins anew, and its sign stands beside the one for sharing. So it asks. */
const again = ref(false), anew = useTemplateRef('anew'), line = useTemplateRef('line')
function ask(on: boolean) { again.value = on; lead(on ? first : () => anew.value) }
/** Whoever listens, or plays with keys or a switch, is led to the first answer of a question, and back when it is answered. A finger sees nothing of that. */
const first = () => line.value?.querySelector('button')
function lead(to: () => HTMLElement | null | undefined) { void nextTick(() => to()?.focus({ preventScroll: true })) }

async function share() {
  const words = {
    game: `AG_> ${t('game')}`, comma: t('share.comma'), stage: (level: number, stage: number) => t('share.stage', { level, stage }), daily: (date: string, rung: number) => t('share.daily', { date, n: rung }), clean: t('share.clean'),
    hints: (n: number) => t('share.hints', { n }), mistakes: (n: number) => t('share.mistakes', { n }),
  }
  // What is passed on says the same as the screen: every digit that stood wrong counts, not only those that the game has shown
  const { game, facts } = props.result, text = resultText({ ...game, solution: game.digits, mistakes: facts?.slips ?? game.mistakes }, '', words) ?? '', points = score.value ? t('done.points', { n: total.value }) : ''
  const how = await passOn({ text: [text, points].filter(Boolean).join('\n'), url: addressOf(location.origin, stage, game.givens) })
  if (how === 'copied' || how === 'failed') toast(t(how === 'copied' ? 'share.result' : 'share.failed'), how === 'copied' ? { icon: 'check' } : {})
}

// Whoever has played with keys goes on with keys: Enter or Space to the next board, Esc back, one step after the other

const title = ref<HTMLElement | null>(null)
let begun = 0
function key(event: KeyboardEvent): void {
  const goes = event.key === 'Enter' || event.key === ' '
  if ((!goes && event.key !== 'Escape') || event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]')) return
  if (goes && (event.target as Element).closest?.('a, button')) return
  event.preventDefault()
  // What comes in the first moment was still meant for the board
  if (performance.now() - begun < 500) return
  if (goes) emit('next', ahead.value.path); else if (again.value) ask(false); else emit('leave')
}
onMounted(() => { begun = performance.now(); title.value?.focus({ preventScroll: true }); addEventListener('keydown', key); inkOnTop(true) })
onBeforeUnmount(() => { removeEventListener('keydown', key); inkOnTop(false) })
</script>
<style>
/* As high as the window, and higher where its parts need more: then the page scrolls (GameTable.vue). Its widths are shares of its own, because a scroll bar takes some of the window. */
.play-done { --edge: 8px; --figure: min(64px, 9.5vh); flex: 1 0 auto; container-type: inline-size; display: flex; flex-direction: column; overflow: clip; background: var(--ag-ink); color: var(--ag-paper); font-size: var(--word); line-height: var(--lead); }
.play-done > :not(.play-done-field, .play-done-next) { flex: none; margin-inline: var(--edge); }
.play-done b { font-weight: 600; }
.play-done-field { flex: 1 0 auto; display: flex; flex-direction: column; }
/* The acts have the line that the head of the game had, so that they cut nothing out of the picture and never lie on its middle. */
.play-done-top { flex: none; display: flex; height: 48px; margin-top: env(safe-area-inset-top); }
.play-done-top > button { flex: none; display: flex; align-items: center; justify-content: center; width: 44px; }
.play-done-top > [data-at] { width: calc(36px + var(--edge)); padding-inline: var(--edge); }
.play-done-top > [data-at='left'] { justify-content: flex-start; margin-right: auto; }
.play-done-top > [data-at='right'] { justify-content: flex-end; }
.play-done-picture { flex: 1 1 0; min-height: 0; background: var(--ag-ink); }
/* Its rows of dots lie 10px apart, the first one on the edge. Only rows of whole dots are shown. */
.play-done-rings { height: 100%; clip-path: inset(5px 0); clip-path: inset(5px 0 mod(100% - 5px, 10px)); }
.play-done-hear { flex: none; display: flex; align-items: center; justify-content: center; gap: 32px; height: 44px; font-size: 14px; line-height: 20px; font-weight: 600; white-space: nowrap; }
/* An answer is wider for the finger than its word is. In the middle of the line stand the words. */
.play-done-hear > .text-button { min-width: 0; margin-inline: -16px; padding-inline: 16px; }
/* From edge to edge, by the width of its ink. What its first and its last sign leave empty reaches over both edges. */
.play-done-time { display: grid; justify-content: center; padding-top: 16px; font-size: min(calc((100cqw - 2 * var(--edge)) / var(--time)), max(28vh, 64px)); line-height: 0.73; }
.play-done-time:focus-visible { outline: none; }
.play-done-twins, .play-done-sum { display: grid; grid-template-columns: repeat(var(--parts), minmax(0, 1fr)); row-gap: 8px; white-space: nowrap; }
.play-done-twins { padding-top: 12px; }
.play-done-sum { padding-block: 12px 16px; }
.play-done-twins > p, .play-done-sum > li { display: grid; }
.play-done [data-side='axis'] { text-align: center; }
.play-done [data-side='right'] { text-align: right; }
.play-done-twins span, .play-done-sum span { color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent); }
.play-done > .play-done-code { width: calc(100% - 2 * var(--edge)); margin-top: 12px; }
/* The score gives way to what stands beside it: a sign of the rank is 17px wide, the way to sign in 100px. */
.play-done-worth { --beside: calc(var(--rank) * 17px); display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; padding-top: 8px; }
.play-done-worth:has(> .play-done-sign) { --beside: 100px; }
.play-done-score { flex: none; font-size: min(var(--figure), calc((100cqw - 2 * var(--edge) - 16px - var(--beside)) / var(--score))); line-height: 0.73; }
.play-done-rank { display: grid; justify-items: end; gap: 8px; min-height: 44px; text-align: right; white-space: nowrap; }
.play-done-rank > b { font-size: 28px; line-height: 0.73; }
.play-done-rank i { font-style: normal; color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent); }
.play-done-rank > span:last-child { text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); text-underline-offset: 3px; }
@media (hover: hover) { .play-done-rank:hover > span:last-child { text-decoration-color: currentColor; } }
.play-done-sign { position: relative; justify-content: flex-end; max-width: 100px; margin-block: -4px; text-align: right; white-space: normal; text-wrap: balance; }
.play-done-sum > li { transition: opacity var(--ink-small) var(--ag-ease); }
.play-done-sum > [data-pale] { opacity: var(--ag-ink-off-share); }
.play-done-line { padding-bottom: 12px; text-align: center; text-wrap: balance; }
.play-done-line > span { display: block; }
.play-done-next { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 16px; width: 100%; height: calc(min(96px, 15vh) + env(safe-area-inset-bottom)); padding: 0 var(--edge) env(safe-area-inset-bottom); background: var(--ag-paper); color: var(--ag-ink); text-align: left; }
.play-done-to, .play-done-way { display: flex; align-items: center; gap: 16px; }
.play-done-to > .ink-big { font-size: var(--figure); }
.play-done-to > strong:not(.ink-big) { font-size: 28px; line-height: 36px; font-weight: 600; }
.play-done-about { display: none; }
/* A day has a name and no number. Under it stands which board of it that is. Its name has one line, and with a year in it that asks for smaller type on a phone. */
.play-done-to[data-day] { display: grid; gap: 0; white-space: nowrap; }
@media (max-width: 423px) { .play-done-to[data-long] > strong { font-size: 20px; line-height: 28px; } }
.play-done-to[data-day] > .play-done-about { display: block; }
.play-done-to[data-day] > .play-done-about > span::before { content: ' '; }
.play-done-about > span { color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
.play-done-figure { width: min(72px, 11vh); height: min(72px, 11vh); }
.play-done-way > svg { fill: var(--ag-zone); }
@media (hover: hover) { .play-done-next:hover { background: var(--ag-hover); } .play-done-top > button:hover { background: var(--ag-ink-hover); } }
/* What is asked stands on the line of its answers: they stand a pixel higher for the line under them (GameTable.vue). */
.play-done-hear > span { padding-bottom: 2px; }
.play-done :is(.play-done-top, .play-done-hear) > button:focus-visible { outline-color: var(--ag-paper); outline-offset: -4px; }
/* These two are as wide as their words, so the frame stands outside. */
.play-done :is(.play-done-rank, .play-done-sign):focus-visible { outline-color: var(--ag-paper); outline-offset: 4px; }
.play-done-next:focus-visible { outline-offset: -6px; }
@media (min-width: 600px) { .play-done { --edge: 24px; } }
/* Upright the picture keeps so much height that its last digit is whole, also with a line under it. The time gives way to it: it begins at 64px,
   and before the picture grows it takes what is free, up to the width of the window. Its signs are as large as its own height lets them be. */
.play[data-layout='stack'] .play-done-picture { min-height: 64px; }
.play[data-layout='stack'] .play-done-time { container-type: size; box-sizing: content-box; flex: 1000 0 calc(0.73 * min(1em, 64px)); max-height: 0.73em; }
.play[data-layout='stack'] .play-done-time > .ink-big { font-size: min(1em, 100cqh / 0.73); }
/* On the shortest phones every part gives a little, so that the picture keeps its room. */
@media (max-height: 600px) and (max-width: 559px) {
  .play-done { --figure: 48px; }
  .play-done-time { padding-top: 12px; }
  .play-done-sum { row-gap: 4px; padding-bottom: 12px; }
  .play-done-next { height: calc(64px + env(safe-area-inset-bottom)); }
  .play-done-figure { width: 48px; height: 48px; }
  /* A sum in two lines and a question have no room beside the run, however small the time is. */
  .play-done:has(.play-done-hear):has(.play-done-sum > :nth-child(5)) > .play-done-code { display: none; }
}
/* A window without height, as at 400 percent: there the page scrolls, and the picture keeps so much of it that its last digit is whole. */
@media (max-height: 547px) { .play:not([data-layout='low']) .play-done-picture { min-height: 64px; } }

/* Wide: time and score stand on one line, the rank between them, and the run lies under both from edge to edge. */
.play[data-layout='wide'] > .play-done { --edge: 32px; --large: min(208px, 24vh, calc(38vw / max(var(--time), var(--score)))); display: grid; font-size: 14px; line-height: 20px; grid-template: minmax(0, 1fr) auto auto auto auto auto / minmax(0, 1fr) auto minmax(0, 1fr); }
.play[data-layout='wide'] .play-done > :is(.play-done-field, .play-done-code, .play-done-line, .play-done-next) { grid-column: 1 / -1; }
.play[data-layout='wide'] .play-done-worth { display: contents; }
.play[data-layout='wide'] :is(.play-done-time, .play-done-score) { grid-row: 2; padding: 32px 0 0; margin: 0 var(--edge); font-size: var(--large); }
.play[data-layout='wide'] .play-done-time { grid-column: 1; justify-self: start; }
.play[data-layout='wide'] .play-done-score { grid-column: 3; justify-self: end; }
.play[data-layout='wide'] :is(.play-done-rank, .play-done-sign) { grid-area: 2 / 2; align-self: end; margin: 0; }
.play[data-layout='wide'] .play-done-sign { justify-content: center; text-align: center; }
.play[data-layout='wide'] .play-done-rank { justify-items: center; text-align: center; }
.play[data-layout='wide'] .play-done-rank > b { font-size: 42px; }
.play[data-layout='wide'] .play-done-twins { grid-area: 3 / 1 / 4 / 3; justify-self: start; }
.play[data-layout='wide'] .play-done-sum { grid-area: 3 / 2 / 4 / 4; justify-self: end; grid-template-columns: none; }
/* Under the comma of the score */
.play[data-layout='wide'] :is(.play-done-twins, .play-done-sum) { grid-auto-flow: column; grid-template-columns: none; column-gap: 32px; padding: 32px 0 0; }
.play[data-layout='wide'] .play-done-twins > p { text-align: left; }
.play[data-layout='wide'] .play-done-sum > li { text-align: right; }
.play[data-layout='wide'] .play-done > .play-done-code { grid-row: 4; margin-block: 24px; }
.play[data-layout='wide'] .play-done-line { grid-row: 5; padding-bottom: 24px; }
.play[data-layout='wide'] .play-done-next { grid-row: 6; }
.play[data-layout='wide'] .play-done-to:not([data-day]) > .play-done-about { display: grid; }

/* A phone on its side: the picture left, the reading right. Its camera is at one of the two edges, and neither word nor sign stands there. */
.play[data-layout='low'] > .play-done { --edge: 16px; --left: max(var(--edge), env(safe-area-inset-left)); --right: max(var(--edge), env(safe-area-inset-right)); --figure: 48px; display: grid; grid-template: minmax(0, 1fr) repeat(5, auto) calc(64px + env(safe-area-inset-bottom)) / 38% minmax(0, 1fr); }
.play[data-layout='low'] .play-done > .play-done-field { grid-area: 1 / 1 / -1 / 2; }
.play[data-layout='low'] .play-done > :not(.play-done-field) { grid-column: 2; }
.play[data-layout='low'] .play-done > :not(.play-done-field, .play-done-next) { margin-right: var(--right); }
.play[data-layout='low'] .play-done-top > [data-at='left'] { width: calc(36px + var(--left)); padding-left: var(--left); }
.play[data-layout='low'] .play-done-hear { gap: 8px; margin-bottom: env(safe-area-inset-bottom); padding-inline: var(--left) var(--edge); white-space: normal; text-wrap: balance; }
.play[data-layout='low'] .play-done-hear > .text-button { min-width: 44px; margin-inline: 0; padding-inline: 0; }
.play[data-layout='low'] .play-done-time { align-self: end; padding-top: 12px; justify-content: start; font-size: min(96px, 23vh, calc((62vw - var(--edge) - var(--right)) / var(--time))); }
.play[data-layout='low'] .play-done-twins { padding-top: 8px; }
.play[data-layout='low'] .play-done > .play-done-code { width: calc(100% - var(--edge) - var(--right)); margin-top: 8px; }
.play[data-layout='low'] .play-done-score { font-size: min(var(--figure), calc((62vw - 2 * var(--edge) - var(--right) - var(--beside)) / var(--score))); }
.play[data-layout='low'] .play-done-sum { padding-block: 8px; }
.play[data-layout='low'] .play-done-line { grid-row: 6; }
.play[data-layout='low'] .play-done-next { grid-row: 7; height: 100%; padding: 0 var(--right) env(safe-area-inset-bottom) var(--edge); }
.play[data-layout='low'] .play-done-figure { width: 48px; height: 48px; }
/* Low phones have less room for air, and the lowest ones none for the run. There a line that says why nothing counts would hang on the words above it. */
@media (max-height: 365px) { .play[data-layout='low'] .play-done-time { padding-top: 8px; } }
@media (max-height: 350px) {
  .play[data-layout='low'] .play-done > .play-done-code { display: none; }
  .play[data-layout='low'] .play-done-code + .play-done-line { padding-top: 8px; }
}
</style>
