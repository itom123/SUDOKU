<template>
  <!-- The game. Its state and its rules are in table.ts; here are the window, the keys, the voice and the sounds. -->
  <main ref="page" class="screen play" :data-layout="layout.name" :data-zone="names.zone" :data-swapped="settings.swapped || undefined" :data-done="shown || undefined" :data-pointed="!keyed || undefined" :data-under="under" :data-over="paper?.is" :data-columns="shape.c"
    :style="{ '--rows': shape.r, '--columns': shape.c, '--floor': large ? '240px' : '276px', '--over': `${Math.round(views?.rest[0] ?? 0)}px`, '--under': `${Math.round(views?.rest[1] ?? 0)}px`, '--board': wide || layout.name === 'low' || !boardWide ? undefined : `${boardWide}px` }" @pointerdown="outside">
    <Finished v-if="shown" :table="table" :result="table.result.value!" :id="id" :name="below" :answer="answer" :next="next" :layout="layout.name" @next="goOn" @leave="leave" />
    <template v-else>
      <Head v-bind="{ id: wide ? names.big : id, name: wide ? name : below, title, rank, size: names.size, home: names.home, shares, shape, wide }" :elapsed="table.elapsed.value" :timed="settings.timer" :mode="table.mode.value" :paused="table.paused.value" :free="table.free.value" :left="table.missing.value[0]!" :digits="table.game.value.digits" @pause="toggle" @leave="leave" />
      <div class="play-ruler" :data-arrive="arriving || undefined">
        <Tempo :elapsed="table.elapsed.value" :par="settings.timer ? table.par.value : 0" />
        <!-- One line for words: what the keyboard has asked for, and until the first digit of all what this game is about -->
        <p v-if="shownWords" class="play-says" aria-hidden="true"><span :key="shownWords" class="ink-slip">{{ shownWords }}</span></p>
        <p v-else-if="beginner && table.free.value" class="play-says">{{ rule[0] }}<i v-if="shape.n > 9">{{ signs }}</i><template v-else>{{ signs }}</template>{{ rule[1] }}<span v-if="layout.name !== 'stack'">{{ t('first.how') }}</span></p>
      </div>
      <div ref="place" class="play-board" data-part="figure">
        <Board ref="board" :view="table.view.value" :marks="table.marks.value" :chosen="table.hand.value.cells" :active="table.active.value" :conflicts="table.clashes.value" :wrong="table.wrong.value" :barred="barred" :peers="settings.peers" :covered="covered"
          :zoom="covered ? 'fit' : zoom" :large="settings.large" :label="boardLabel(shape)" :brief="settings.briefSpeech" about="board-keys" @choose="(cells, how) => table.touch(cells, how, keyed)" @hold="table.like" @aim="aimed = $event" @update:zoom="see" @views="measured" />
      </div>
      <div class="play-lower">
        <Lens v-if="under === 'lens'" class="play-lens" :inert="paper !== null" :view="table.view.value" :cell="aimed < 0 ? cellOf(table) : aimed" :marks="table.marks.value" :chosen="aimed < 0 ? table.hand.value.cells : [aimed]" :active="table.active.value" :conflicts="table.clashes.value" :wrong="table.wrong.value" :barred="barred"
          @choose="(cells, how) => table.touch(cells, how, false)" @hold="table.like" />
        <NoteLine v-else-if="under === 'line'" :inert="paper !== null" :shape="shape" :notes="cursorNotes" :barred="cursorBarred" />
        <Tools ref="tools" :data-arrive="arriving || undefined" v-bind="{ shape, note, zoom: zooms ? zoom ?? 'fit' : undefined }" :wide="wide" :begin="beginner && table.free.value && layout.name === 'stack' ? t('first.how') : undefined" :past="table.steps.value.past" :future="table.steps.value.future" :pen="table.hand.value.pen" :notes="settings.notes" :hinted="table.hint.value !== null || table.panel.value?.is === 'hint'"
          :style="{ '--tools': 3 + Number(zooms) }" :inert="wide ? covered : paper !== null" @turn="turn" @erase="erase" @notes="toNotes" @pen="takeUp" @hint="table.askHint()" @zoom="turnView" @keys="listed = true" />
        <Keys v-bind="{ shape, digits: table.standing.value }" :inert="paper !== null" :left="table.missing.value" :armed="table.hand.value.armed" :held="table.held.value" :pen="table.pen.value" :chosen="table.hand.value.pen" :pens="wide" :notes="settings.notes" :maps="settings.counts"
          @press="press" @pen="takeUp" />
        <Shutter class="play-over" :open="paper !== null" :page="onPaper?.is" :back="onPaper?.back" @gone="onPaper = null">
          <RingTurn v-if="onPaper?.is === 'ring' && ring" :last="ring.last" :next="slot" :fills="ring.fills" />
          <Pause v-else-if="onPaper?.is === 'pause'" ref="pane" :mode="table.mode.value" :opens="table.opens" :notes="settings.notes" @mode="table.setMode" @on="table.resume()" @act="act => ACTS[act]()" />
          <Question v-else-if="onPaper?.asked" ref="pane" :key="onPaper.is" v-bind="onPaper.asked.shows" @quiet="onPaper.asked.quiet()" @act="onPaper.asked.act()" @way="table.dismiss()" />
        </Shutter>
      </div>
    </template>
    <PrintBoard v-bind="{ shape, ...printed }" :givens="given" />
    <KeysSheet v-if="listed" :n="shape.n" :notes="settings.notes" :letters="settings.shortcuts" @close="listed = false" />
    <!-- What a finger cannot find out by itself, for players who listen -->
    <div v-if="!shown" class="sr-only" role="group" :aria-label="t('play.reading')"><button v-for="[what, word] in READING" :key="what" type="button" tabindex="-1" @click="say(readAloud(table, what))">{{ t(word) }}</button></div>
    <p id="board-keys" hidden>{{ t('keys.about') }}</p>
    <p class="sr-only" role="status" aria-live="polite" aria-atomic="true">{{ status }}</p>
  </main>
</template>
<script lang="ts">
/** The board that the player has just gone on from. The next one opens with the ring that turns to it. */
const way: { gone: { last: string; next: string; fills: boolean } | null } = { gone: null }
</script>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { isStage } from '../../../worker/src/wire.ts'
import { decode, symbol } from '../../engine/codec.ts'
import { bit } from '../../engine/shape.ts'
import { nextStage, placeOf } from '../../game/campaign.ts'
import { notePenOf, type Pen } from '../../game/game.ts'
import { addressOf } from '../../game/share.ts'
import { t, type Key } from '../../i18n/index.ts'
import { useGate } from '../account/gate.ts'
import { cameBack, go, stepBack } from '../app/router.ts'
import { isFull, turnFull, wayToFull } from '../app/screen.ts'
import { askIcon, askSettings, session, setSetting, sheet } from '../app/session.ts'
import { toast } from '../app/toast.ts'
import Board from '../board/Board.vue'
import { planOf } from '../board/geometry.ts'
import { boardLabel } from '../board/labels.ts'
import Lens from '../board/Lens.vue'
import { levelShare } from '../level/stage.ts'
import { land } from '../motion/feel.ts'
import { still, timeOf } from '../motion/still.ts'
import { useOnce } from '../motion/useOnce.ts'
import { sendRun, type RunResult } from '../ranking/outbox.ts'
import { answerer } from './answer.ts'
import { askedOn, type Asked } from './asked.ts'
import { useAwake } from './awake.ts'
import { useBarred } from './barred.ts'
import { brain } from './brain.ts'
import Finished from './Finished.vue'
import Head from './Head.vue'
import { cellOf, heldInWords, readAloud, useKeyboard, type Reading } from './keyboard.ts'
import Keys from './Keys.vue'
import KeysSheet from './KeysSheet.vue'
import { useLayout } from './layout.ts'
import { namesOf } from './naming.ts'
import NoteLine from './NoteLine.vue'
import { passOn } from './pass.ts'
import Pause, { type PauseAct } from './Pause.vue'
import PrintBoard from './PrintBoard.vue'
import Question from './Question.vue'
import RingTurn from './RingTurn.vue'
import Shutter from './Shutter.vue'
import { handFor, keepHand, keepView, slotFor, viewFor } from './slots.ts'
import { wake } from './sound.ts'
import { newsInWords, turnInWords, viewInWords } from './speech.ts'
import { openTable, type Act, type Kept, type Panel, type Result } from './table.ts'
import Tempo from './Tempo.vue'
import Tools from './Tools.vue'
import { useVoice } from './voice.ts'

/**
 * `givens`: the board as signs, row by row. `slot`: the id under which it is kept, `7-3` or `d-2026-12-27-5`; any other is a
 * board opened by hand, which stays in this browser and in no record. Without `effort` the game finds out how hard it is.
 */
const props = defineProps<{ givens: string; slot: string; effort?: number; tier?: number }>()

const { shape, grid: given } = decode(props.givens)!, large = shape.n > 10, empty = given.filter(digit => !digit).length
const names = namesOf(props.slot, shape, props.tier), { id, below, name, rank, title, printed } = names
const layout = useLayout(shape), wide = computed(() => layout.value.name === 'wide'), settings = computed(() => session.settings)
/** On a phone the notes of the chosen cell stand under a board whose own are too small to read: with their whole box, or in a line. */
const under = computed(() => (layout.value.name !== 'stack' || !layout.value.phone || !(large || (shape.n > 9 && layout.value.narrow)) ? undefined : large && layout.value.lens ? 'lens' : 'line'))
const page = useTemplateRef('page'), board = useTemplateRef('board'), place = useTemplateRef('place'), tools = useTemplateRef('tools'), pane = useTemplateRef<{ focus(): void }>('pane')

useGate()
/** The list of the keys lies over the board. */
const listed = ref(false)
/** The ring turns from the last board to this one. */
const ring = way.gone?.next === props.slot && !still() ? way.gone : null, turning = ref(ring !== null)
way.gone = null
/** The scales over and under the board are drawn once, when the player comes. */
const arriving = useOnce()
const { status, shown: shownWords, say, tell } = useVoice(), answers = answerer(() => session.settings, () => board.value)
/** Nobody has written a digit in this browser yet, so the page says the rule until the first one. */
const beginner = !session.records.size && !session.games.size, signs = computed(() => (shape.n < 10 ? t('first.nine') : `1–9, A${shape.n > 10 ? `–${symbol(shape.n)}` : ''}`))
/** What stands before the signs and after them. */
const rule = computed(() => t('first.rule', { signs: '|' }).split('|'))
const table = openTable({ stage: props.slot, shape, givens: given, effort: props.effort ?? 0, tier: props.tier }, {
  slot: slotFor(props.slot, props.givens), brain, settings: () => session.settings, remember: mode => setSetting('mode', mode), heard,
  notice: what => { if (what === 'right') toast(t('check.right'), { icon: 'check' }); else toast(t(`play.${what}`), { ms: 6000 }) },
  covered: () => sheet.value !== null || listed.value || turning.value || session.conflicts.some(conflict => conflict.stage === props.slot),
})
if (cameBack()) table.recall()
useAwake(() => !table.still.value)
const { barred, bar } = useBarred(() => table.game.value)
/** The board shows its figure and no digit. */
const covered = computed(() => table.paused.value || turning.value)
function heard(act: Act): void {
  const { by, news, game, tells, cells } = act
  say(by === 'undo' || by === 'redo' ? turnInWords(by, cells, game) : by === 'again' ? t('say.emptied') : newsInWords(news, game, tells))
  // Notes that the game has written can be changed at once: the tool holds the pen that belongs to them
  if ((by === 'fill' || by === 'hint') && news.noted) { note.value = notePenOf(game); if (isNotePen(table.hand.value.pen)) takeUp(note.value) }
  if (by === 'again') void nextTick(ready)
  if (by === 'write' && tells) bar(news.barred)
  answers.act(act)
}
/** Where there is a keyboard one can type at once: the first digit goes into the cell with the frame. */
function ready(): void {
  if (shown.value || !matchMedia('(pointer: fine)').matches) return
  const { cells, armed } = table.hand.value, first = table.game.value.digits.indexOf(0)
  if (!cells.length && !armed && first >= 0) table.touch([first], 'one', true)
  board.value?.focus()
}
const shares = computed(() => { const own = empty ? 1 - table.missing.value[0]! / empty : 1; return names.place ? [levelShare(names.place.level), own] : [own] })

// The view of a large board

type Views = { zoom: 'fit' | 'close'; needsClose: boolean; offersClose: boolean; rows: [number, number]; cols: [number, number]; rest: [number, number] }
/** With a lens the whole board stays in sight. Without it the board opens the close view by itself where it needs one. */
const zoom = ref<'fit' | 'close' | undefined>(viewFor(shape.n) ?? (layout.value.lens ? 'fit' : undefined)), views = shallowRef<Views | null>(null)
const zooms = computed(() => (large && layout.value.phone) || (views.value?.offersClose ?? false))
/** How wide the board stands in its room, with its frame. What lies over and under it has the same edges, also while the pause covers it. */
const boardWide = ref(0)
function measured(now: Views): void {
  views.value = now
  const { width, height, paddingLeft, paddingTop } = getComputedStyle(place.value!), inside = (size: string, padding: string) => parseFloat(size) - 2 * parseFloat(padding)
  const plan = planOf(shape, { width: inside(width, paddingLeft), height: inside(height, paddingTop), dpr: devicePixelRatio || 1 }, zoom.value === 'close' ? 'close' : 'whole')
  if (plan) boardWide.value = plan.seenWidth + 2 * plan.thick
}
/** The cell under a finger that still looks for its place: the lens goes there with it. */
const aimed = ref(-1)
function see(next: 'fit' | 'close'): void {
  const chosen = zoom.value !== undefined
  zoom.value = next
  if (!chosen) return // the board itself did it
  keepView(shape.n, next)
  void nextTick(() => { if (views.value) say(viewInWords(next, views.value.rows, views.value.cols)) })
}
const turnView = () => { if (zooms.value) see(zoom.value === 'close' ? 'fit' : 'close') }

// The hand

const isNotePen = (pen: Pen) => pen === 'corner' || pen === 'centre'
/** The pen that the tool of the notes takes up. */
const note = ref<Exclude<Pen, 'digit'>>('corner')
/** The notes of the chosen cell, for the line under a large board. */
const cursorNotes = computed(() => { const { digits, corner, centre } = table.view.value, cell = cellOf(table); return digits[cell] ? 0 : corner![cell]! | centre![cell]! })
const cursorBarred = computed(() => { const cell = cellOf(table); return barred.value.reduce((all, mark) => (mark.cell === cell ? all | bit(mark.digit) : all), 0) & cursorNotes.value })
function takeUp(pen: Pen): void { table.command({ do: 'pen', pen }); table.release() }
let before: Pen = 'digit'
watch(() => table.hand.value.pen, (_, pen) => { before = pen }, { flush: 'sync' })
/** Notes go on and off. Every other change has the name of the new pen. */
function sayPen(): void { const { pen } = table.hand.value; say(pen === 'digit' && before !== 'colour' ? t('say.notesOff') : pen === 'corner' ? t('say.notesOn') : t('say.pen', { pen: t(`pen.${pen}`) })) }
function toNotes(): void { takeUp(table.hand.value.pen === 'digit' ? note.value : 'digit'); sayPen() }
/** Only givens were met: they shake their heads, and the line says why nothing has happened. */
function refuse(): void { tell(t('say.given')); board.value?.shake(table.hand.value.cells.filter(cell => given[cell])) }
function press(value: number): void {
  const { armed } = table.hand.value, first = beginner && table.free.value
  if (!table.sign(value)) refuse()
  // A new player who begins with the digit learns what that means
  if (table.hand.value.armed !== armed && table.hand.value.pen !== 'colour') (first ? tell : say)(heldInWords(table, armed))
}
function erase(): void { if (!table.erase()) refuse() }
function turn(by: number): void { for (let i = 0; i < Math.abs(by); i++) table.command({ do: by < 0 ? 'undo' : 'redo' }) }
const saved = handFor(props.slot, shape.size)
if (saved) { note.value = saved.note; table.hold({ ...table.hand.value, pen: saved.pen, cells: saved.cells, cursor: saved.cursor, armed: saved.cells.length ? 0 : saved.armed }) }
watch(table.hand, ({ pen, cells, cursor, armed, held }) => {
  if (held) return
  if (pen !== 'digit') note.value = pen
  keepHand(props.slot, { pen, note: note.value, cells: [...cells], cursor, armed })
})
/** A press on the empty paper lets the cells go. */
function outside(event: PointerEvent): void { if ((event.target as Element).matches('.play, .play-board, .play-lower, .play-keys-pad')) table.hold({ ...table.hand.value, cells: [], armed: 0 }) }

// What lies over tools and keys

const question = askedOn(table)
interface Paper { is: 'ring' | 'pause' | Panel['is']; asked?: Asked; /** It comes from the left: the player goes back to it. */ back?: boolean }
const paper = computed((): Paper | null => (turning.value ? { is: 'ring' } : question.value && table.panel.value ? { is: table.panel.value.is, asked: question.value } : table.paused.value ? { is: 'pause' } : null))
/** What stands on it. While it sinks it keeps its words. */
const onPaper = shallowRef(paper.value)
const DEPTH: Readonly<Partial<Record<Paper['is'], number>>> = { pause: 0, ask: 1, mode: 1, again: 1 }
watch(paper, (now, before) => { if (now) onPaper.value = { ...now, back: before ? (DEPTH[now.is] ?? 2) < (DEPTH[before.is] ?? 2) : false } })
watch(() => question.value?.shows.text, text => { if (text && !table.thinking.value) say(table.panel.value?.is === 'hint' ? t('say.hint', { text }) : text) })
/** Who plays with the keyboard is led to the question and back to the board. For a hint, once it is there, the focus stays on the board. */
watch(() => [paper.value !== null && !turning.value, table.panel.value?.is, table.paused.value, table.thinking.value] as const, ([open, is, , thinking], [before]) => {
  const inside = place.value?.contains(document.activeElement) ?? false
  if (open && !thinking && !(is === 'hint' && inside)) void nextTick(() => pane.value?.focus())
  else if (!open && before && !inside && !shown.value) void nextTick(() => board.value?.focus())
}, { flush: 'post' })
const toggle = () => { if (table.paused.value) table.resume(); else table.pause() }
const ACTS: Readonly<Record<PauseAct, () => void>> = { fill: table.askFill, check: table.askCheck, again: table.askAgain, print: () => window.print(), full: () => { if (wayToFull() === 'full') void turnFull(!isFull.value); else askIcon() }, share: () => void share(), settings: askSettings }
async function share(): Promise<void> {
  const how = await passOn({ url: addressOf(location.origin, props.slot, given) })
  if (how === 'copied' || how === 'failed') toast(t(how === 'copied' ? 'share.link' : 'share.failed'), how === 'copied' ? { icon: 'check' } : {})
}

// Keys, and what a finger cannot find out by itself, for players who listen

const { keyed } = useKeyboard({
  table, say, tell, letters: () => session.settings.shortcuts, busy: () => shown.value || turning.value || listed.value || sheet.value !== null, wake: () => { if (session.settings.sound) void wake() },
  penned: sayPen, refused: refuse, close: () => tools.value?.close() ?? false, toggle, list: () => { listed.value = true }, view: turnView, focus: () => board.value?.focus(),
})
const READING: readonly (readonly [Reading, Key])[] = [['where', 'read.where'], ['missing', 'read.missing'], ['row', 'read.row'], ['column', 'read.col'], ['box', 'read.box']]

// The end of a board

const shown = ref(false), answer = shallowRef<RunResult | null>(null)
/** The game and its end begin at their top, wherever the other one was scrolled to. */
watch(shown, () => { page.value!.scrollTop = 0 }, { flush: 'post' })
const next = computed(() => (names.place ? nextStage(session.records, props.slot) : session.next))
watch(table.result, result => {
  if (!result) { shown.value = false; answer.value = null; forget(); void nextTick(ready); return }
  if (result.old) { if (!answer.value) hand(result); return }
  answers.end(result)
  remember()
  hand(result)
  // The finished screen shows it; here it is said
  if (result.finished?.opened.length) say(result.finished.opened.map(level => t('done.opened', { n: level })).join('. '))
  // The last digit is seen in its place first
  setTimeout(() => { shown.value = table.result.value !== null }, timeOf('grow'))
})
/** Hands the run over to the ranking. The answer may come late: when the board is played anew by then, or left, it is for nobody. */
function hand(result: Result): void {
  if (!result.finished || result.fault === 'part' || (result.old && !session.player)) return
  void sendRun({ stage: props.slot, elapsed: result.game.elapsed, run: result.run }).then(made => {
    if (!made || !here || table.result.value !== result) return
    answer.value = made
    remember()
    const { before, after } = made.rank ?? {}
    if (made.line) say(made.line)
    else if (after) say(before && before !== after ? t('done.rank', { before, after }) : t('rank.card', { n: after }))
  })
}

// Coming and going. What this place in the history of the browser is about goes with it: phones load a page anew by themselves,
// and then the finished board stands there again, and not an empty one whose clock is running.

interface Here { direct?: boolean; done?: { slot: string; who: string | null; kept: Kept; answer: RunResult | null } }
const state = (): Here => (history.state ?? {}) as Here, who = () => session.player?.id ?? null
/** The page was opened by its address, so there is nothing of ours to go back to. */
const direct = history.state === null || state().direct === true
let here = true
function remember(): void {
  const kept = isStage(props.slot) ? table.keep() : null
  if (kept) history.replaceState({ ...state(), direct, done: { slot: props.slot, who: who(), kept, answer: answer.value } } satisfies Here, '')
}
function forget(): void { const { done, ...rest } = state(); if (done) history.replaceState({ ...rest, direct }, '') }
const { done } = state()
if (done?.slot === props.slot && done.who === who() && session.records.has(props.slot) && !session.games.has(props.slot) && table.restore(done.kept)) { shown.value = true; answer.value = done.answer }

function leave(): void { table.flush(true); if (direct) go(names.home); else stepBack() }
/** The next board takes the place of this one, so that Back does not lead to a board that is done. */
function goOn(path: string): void {
  const [, , to = ''] = path.split('/')
  if (names.place && placeOf(to)) way.gone = { last: props.slot, next: to, fills: table.result.value?.finished?.firstTime ?? false }
  go(path, { replace: true })
  if (direct) history.replaceState(null, '')
}

const visible = () => table.seen(!document.hidden), hide = () => table.flush(true)
/** The ring has turned: it clicks, and the board opens. */
function arrive(): void {
  turning.value = false
  land()
  void nextTick(ready)
}
let turned: ReturnType<typeof setTimeout> | undefined
onMounted(() => {
  // Before anyone else hears that the page is left: the sync sends what stands in the store, and the clock has to be in it
  addEventListener('visibilitychange', visible, true)
  addEventListener('pagehide', hide)
  document.documentElement.classList.add('playing') // a notice goes by it (App.vue), also over a board of one's own
  if (turning.value) turned = setTimeout(arrive, timeOf('grow')); else void nextTick(ready)
  if (!session.lasts) toast(t('play.lost'), { ms: 8000 })
})
onBeforeUnmount(() => {
  here = false
  clearTimeout(turned)
  removeEventListener('visibilitychange', visible, true)
  removeEventListener('pagehide', hide)
  document.documentElement.classList.remove('playing')
})
</script>
<style>
html { --play-inset-top: env(safe-area-inset-top, 0px); --play-inset-bottom: env(safe-area-inset-bottom, 0px); }
/* The frame of the focus is for who plays with keys: it comes with the first one, and goes with the next press of a finger or the mouse. */
.play[data-pointed] :focus-visible, .play[data-pointed] .board-window[data-keyed] .board-cell:focus { outline: none; }
/* All small words round the board have one size: --word on a line of --lead. Where one stands under a sign, both together are a pixel lower
   than their boxes, because letters leave the foot of their line empty. Chinese and Korean signs fill it when it is a low one. */
.play { --word: 12px; --lead: 16px; --sink: 2px; position: relative; height: 100%; background: var(--ag-paper); }
.play:is(:lang(zh), :lang(ko)) { --sink: calc((var(--lead) - 16px) / 2); }
/* What lies over the board and under it has the edges of the board. The lens stands on the axis, whatever its room is. */
.play > :is(.play-head, .play-ruler), .play-lower > :not(.play-over, .play-lens) { width: var(--board, calc(100% - 16px)); margin-inline: auto; }
/* The ruler of tempo lies between the top line and the board. Words that the game has to say take its place, in the middle between the two. */
.play-ruler { position: relative; flex: none; height: 10px; }
.play-says > i { font-style: normal; white-space: nowrap; }
.play-says { position: absolute; z-index: 1; top: -4px; left: 50%; width: 100vw; margin-left: -50vw; padding-inline: 8px; background: var(--ag-paper); font-size: var(--word); line-height: var(--lead); text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none; }
/* The rule of a large board is longer, and has to be read to its end */
@media (max-width: 359px) { .play-says { font-size: 11px; } }
/* The board is as wide as the phone and gives way only when the keys would be too small to be hit. What is left over lies
   evenly between the parts. The height of the lower part is the same with keys, a question or the pause, so the board never moves.
   The arrows of the close view reach over the free paper under them. */
.play-board { position: relative; z-index: 1; flex: 0 1 auto; min-height: 0; width: 100%; aspect-ratio: 1; padding: 8px; }
.play[data-under='line'] { --notes: 24px; }
/* The lens is a board as well, so the tools keep their distance from it */
.play[data-under='lens'] { --notes: 150px; }
.play[data-under='lens'] > .play-lower { gap: 8px; }
.play-lower { position: relative; flex: 1 1 0; min-height: calc(var(--notes, 0px) + 52px + 16px + var(--rows) * var(--least, 44px) + env(safe-area-inset-bottom)); display: flex; flex-direction: column; justify-content: space-evenly; }
.play-lower > .play-keys { flex: 0 1 calc(var(--rows) * 76px + 12px + env(safe-area-inset-bottom)); padding: 8px 0 calc(4px + env(safe-area-inset-bottom)); }
.play-lens { flex: none; height: 134px; }
/* What lies under the paper is out of sight as soon as the paper covers it, and there again when it goes. */
.play-lower > [inert]:not(.play-over) { visibility: hidden; transition: visibility 0s var(--ink-shut); }
.play[data-layout='stack'] .play-over { container: over / size; }
/* The three modes have the columns of the board, and so do the acts under them, but never less than the longest words need: a low window has a
   smaller board. The narrowest phones need every pixel for the words. */
@media (min-width: 360px) { .play[data-layout='stack'] .play-over :is(.play-modes, .play-pause-acts) { width: max(var(--board, 100%), min(100% - 16px, 340px)); margin-inline: auto; } }
/* The line of such a button hangs under its words, so both together stand a pixel higher. */
.play .text-button { padding-bottom: 2px; }
/* The letters of a large number have a box that reaches far over its line. It must not catch a finger that means what stands over or under it. */
.play .ink-big { pointer-events: none; }

/* A window without height, as at 300 or 400 percent: the board keeps a size that can be played on, and the page scrolls. A board of
   up to 10 x 10 never has cells under 24px then; a larger one has its close view. */
.play[data-layout='stack'] > .play-board { min-height: min(100vw, var(--floor)); }
@media (max-height: 547px) { .play[data-layout='stack'] { overflow-y: auto; } }
@media (max-height: 499px) { .play[data-layout='stack'] > .play-board { flex: none; height: min(100vw, max(304px, 100dvh - 16px)); aspect-ratio: auto; } }

@media (min-width: 600px) {
  .play[data-layout='stack'] { --word: 14px; --lead: 20px; }
  .play[data-layout='stack'] > .play-head { height: 64px; }
  .play[data-layout='stack'] > .play-board { padding: 12px 24px; }
  .play[data-layout='stack'] .play-pause-acts { grid-template-columns: repeat(6, minmax(0, 1fr)); }
}
/* Larger keys only where they take nothing from the board that it needs. */
@media (min-width: 600px) and (min-height: 900px) { .play[data-layout='stack'] { --least: 60px; } }
/* Where the board leaves little height under it, every part of the paper gives some of its own. */
@container over (max-height: 239px) {
  .play-over .ink-button { --high: 48px; }
  .play-over .play-modes { --mode: 56px; }
  .play-over .play-mode > span { gap: 4px; }
  .play-pause-acts > .play-tool { min-height: 44px; }
  .play-pause-acts .play-tool-face { gap: 2px; }
  .play-pause-acts .play-tool-face > svg { width: 20px; height: 20px; }
  .play-panel-sentence { font-size: 14px; line-height: 20px; }
  [data-steps] > .play-panel-sentence { min-height: 40px; }
}
/* Under a board of 10 x 10 are only two rows of keys. On a low phone two rows of acts have no room there beside the modes and the way on, so all six
   stand in one, and the paper is as small as it may be: 52, 52 and 48 of 156. */
@container over (max-height: 191px) and (max-width: 599px) {
  .play[data-layout='stack'] .play-pause { --word: 11px; --lead: 14px; }
  .play[data-layout='stack'] .play-modes { --mode: 52px; }
  .play[data-layout='stack'] .play-pause-acts { grid-template-columns: repeat(6, minmax(0, 1fr)); }
}

/* Beside the board: the reading stands on top, what the hand needs below. The first row and the last are the paper that the board
   leaves over and under its frame, so that all three columns begin and end with it. Where height is short these two go first. */
.play:is([data-layout='wide'], [data-layout='low']) {
  --side: min(100dvh - 48px, 100vw - 2 * var(--panel) - 112px, 828px); --panel: clamp(184px, (100vw - min(100dvh - 48px, 828px) - 144px) / 2, 320px); --row: 76px;
  display: grid; grid-template: minmax(0, var(--over)) auto auto 10px minmax(0, 1fr) auto minmax(0, var(--under)) / var(--panel) var(--side) var(--panel); justify-content: center; column-gap: 32px; padding-block: calc((100dvh - var(--side)) / 2);
}
/* Four pens stand beside each other, and between their words there have to be 8px. So the words under the signs jump from 11 to 12 at a
   column of 204, and to 14 at one of 264. */
.play[data-layout='wide'] { --word: max(clamp(11px, (var(--panel) - 203px) * 99, 12px), min((var(--panel) - 263px) * 99, 14px)); --lead: clamp(16px, (var(--panel) - 263px) * 99, 20px); }
/* Under five narrow keys the maps stand below the digits: such a row is higher, where the column has the height. */
.play[data-layout='wide'][data-columns='5'] { --row: min(96px, (var(--side) - 264px) / var(--rows)); }
.play:is([data-layout='wide'], [data-layout='low']) :is(.play-head, .play-lower) { display: contents; }
.play:is([data-layout='wide'], [data-layout='low']) > .play-board { grid-area: 1 / 2 / -1 / 3; width: auto; aspect-ratio: auto; padding: 0; }
.play:is([data-layout='wide'], [data-layout='low']) .play-head-id { grid-area: 2 / 1; }
.play:is([data-layout='wide'], [data-layout='low']) .play-head-count { grid-area: 2 / 3 / 6 / 4; align-self: start; }
.play:is([data-layout='wide'], [data-layout='low']) .play-head-time { grid-area: 3 / 1; }
.play:is([data-layout='wide'], [data-layout='low']) > .play-ruler { grid-area: 4 / 1 / 6 / 2; width: auto; height: auto; margin: 0; }
.play:is([data-layout='wide'], [data-layout='low']) .play-says { top: 24px; left: 0; width: auto; max-height: calc(100% - 24px); margin: 0; padding: 0; font-size: 14px; line-height: 20px; text-align: left; text-wrap: balance; white-space: normal; }
.play:is([data-layout='wide'], [data-layout='low']) .play-says > span:not(.ink-slip) { display: block; margin-top: 8px; }
.play:is([data-layout='wide'], [data-layout='low']) .play-lower > :not(.play-over) { width: auto; margin: 0; }
.play:is([data-layout='wide'], [data-layout='low']) .play-lower > .play-tools { grid-area: 6 / 1; }
.play:is([data-layout='wide'], [data-layout='low']) .play-lower > :is(.play-keys, .play-over) { grid-area: 3 / 3 / 7 / 4; align-self: end; max-height: 100%; }
.play:is([data-layout='wide'], [data-layout='low']) .play-lower > .play-over { position: relative; inset: auto; }
.play:is([data-layout='wide'], [data-layout='low']) .play-lower > .play-keys { flex: none; height: calc(var(--rows) * var(--row)); padding: 0; }
.play[data-swapped]:is([data-layout='wide'], [data-layout='low']) :is(.play-head-id, .play-head-time, .play-lower > .play-tools) { grid-column: 3; }
.play[data-swapped]:is([data-layout='wide'], [data-layout='low']) > .play-ruler { grid-column: 3; }
.play[data-swapped]:is([data-layout='wide'], [data-layout='low']) :is(.play-head-count, .play-lower > :is(.play-keys, .play-over)) { grid-column: 1; }
/* The tape has a line to itself, the other tools share the next one. */
.play:is([data-layout='wide'], [data-layout='low']) .play-lower > .play-tools { grid-auto-flow: row; grid-template: none / repeat(var(--tools), minmax(0, 1fr)); grid-auto-rows: 52px; height: auto; row-gap: 8px; }
.play:is([data-layout='wide'], [data-layout='low']) .play-tools > .play-tape { grid-column: 1 / -1; }
.play[data-layout='wide'] .play-lower > .play-keys { height: calc(64px + var(--rows) * var(--row)); }
.play[data-layout='wide'] .play-lower > .play-keys > .play-pens { margin-bottom: 12px; }
.play[data-layout='wide'] .play-lower > .play-keys .pad { --pad-most: var(--row); }
/* The tools beside the board stay in sight, pale as long as they cannot be used. */
.play[data-layout='wide'] .play-lower > .play-tools[inert] { visibility: visible; opacity: 0.29; }
/* All papers have one height, that of the keys or of the pause, which is made of 3 x 48, 144 and 48: so nothing of one is cut when the next takes its place. */
.play[data-layout='wide'] .play-over :is(.play-panel, .play-ring) { min-height: max(336px, 64px + var(--rows) * var(--row)); }
/* That is not the foot of the window, so it leaves no room for the bar of a phone. */
.play:is([data-layout='wide'], [data-layout='low']) .play-over .ink-button { --high: 48px; --bar: 0px; padding-block: 4px; }
.play:is([data-layout='wide'], [data-layout='low']) .play-panel-foot { grid-template-columns: 1fr; }
.play:is([data-layout='wide'], [data-layout='low']) .play-panel-words { flex: 1 0 auto; justify-content: flex-end; align-items: flex-start; padding: 0 0 24px; text-align: left; }
.play:is([data-layout='wide'], [data-layout='low']) .play-panel-sentence { font-size: 14px; line-height: 20px; }
/* In a column each mode has a line of its own. */
.play:is([data-layout='wide'], [data-layout='low']) .play-modes { --beside: 0; --columns: 1fr; --mode: 0; }
.play:is([data-layout='wide'], [data-layout='low']) .play-modes .segments-field { min-height: 48px; padding: 4px 8px; }
.play:is([data-layout='wide'], [data-layout='low']) .play-mode { width: 100%; text-align: left; }
.play:is([data-layout='wide'], [data-layout='low']) .play-mode > span { justify-content: space-between; }
.play[data-layout='wide'] .play-pause-acts { flex: 1 0 144px; }

/* The finished board has the window to itself, up to its very edge. Where the window is too low for it, it scrolls as the game does, and begins at its top:
   from the middle, as the columns of the game stand, its first part would be out of reach. */
.play.play[data-done] { display: flex; justify-content: flex-start; padding: 0; overflow-y: auto; }
.app:has(> .play[data-done]) { padding-top: 0; }
/* A board opened by hand lies over the page that opened it, under the notch of a phone. */
:not(.app) > .play[data-layout='stack'] { padding-top: env(safe-area-inset-top); }

/* A phone on its side */
.play[data-layout='low'] {
  --inset: max(env(safe-area-inset-left), env(safe-area-inset-right), 12px); --free: calc(100vw - 2 * var(--inset) - 32px); --tall: calc(100dvh - 20px - env(safe-area-inset-bottom));
  /* Keys of 44px, and on short phones a little less, so that the board stays large enough. layout.ts knows this sum. */
  --side: max(min(var(--tall), var(--free) - var(--columns) * 88px), min(var(--tall), var(--free) - var(--columns) * 68px, 300px)); --panel: calc((var(--free) - var(--side)) / 2);
  column-gap: 16px; padding-block: 10px calc(10px + env(safe-area-inset-bottom));
}
.play[data-layout='low'] .play-lower > .play-tools { row-gap: 4px; }
.play[data-layout='low'] .play-head-time { justify-self: stretch; }
/* As high as the way back at the other side of the board, so that the words of both stand on the same lines. */
.play[data-layout='low'] .play-head-count { min-height: 48px; }
.play[data-layout='low'] .play-says { top: 16px; max-height: calc(100% - 16px); font-size: 12px; line-height: 16px; }
/* There is no height to spare: the paper takes the whole column, and nothing moves. The modes and the way on stand where the keys were, the acts where the tools were. */
.play[data-layout='low'] .play-over, .play[data-layout='low'] .play-over > .shutter-paper { display: contents; }
.play[data-layout='low'] .play-over > .shutter-paper::before { content: none; }
.play[data-layout='low'] .play-over:not([data-open]) { display: none; }
.play[data-layout='low'] .play-over :is(.play-panel, .play-ring) { z-index: 1; grid-area: 2 / 3 / 7 / 4; height: auto; background: var(--ag-paper); }
.play[data-layout='low'] .play-over .play-ring { grid-row-start: 4; }
.play[data-layout='low'] .play-over .play-pause { display: contents; }
.play[data-layout='low'] .play-modes { grid-area: 2 / 3 / 6 / 4; align-self: start; }
.play[data-layout='low'] .play-pause-acts { grid-area: 5 / 1 / 7 / 2; align-self: end; height: min(100%, 200px); padding-top: 8px; grid-template: repeat(3, minmax(0, 1fr)) / repeat(2, minmax(0, 1fr)); }
/* The lowest phones have 171px for the acts over their bar, and the narrowest ones 53px for the longest word. So there all of the paper is as small as it may be. */
@media (max-height: 340px), (max-width: 599px) {
  .play[data-layout='low'] .play-pause { --word: 11px; --lead: 14px; }
  .play[data-layout='low'] .play-modes .segments-field { padding-inline: 4px; }
  .play[data-layout='low'] .play-pause-acts .play-tool-face { gap: 2px; }
  .play[data-layout='low'] .play-pause-acts .play-tool-face > svg { width: 20px; height: 20px; }
}
.play[data-layout='low'] .play-pause > .ink-button { grid-area: 6 / 3; align-self: end; }
.play[data-swapped][data-layout='low'] .play-over .shutter-paper > *, .play[data-swapped][data-layout='low'] .play-pause > * { grid-column: 1; }
.play[data-swapped][data-layout='low'] .play-pause > .play-pause-acts { grid-column: 3; }
.play[data-layout='low'][data-over] .play-head-count { visibility: hidden; }
@media (max-width: 1023px) { .play[data-layout='wide'] .play-says > span:not(.ink-slip) { display: none; } .play[data-layout='wide'] .play-lower > .play-over { grid-row: 2 / 7; } .play[data-layout='wide'][data-over] .play-head-count { visibility: hidden; } }
</style>
