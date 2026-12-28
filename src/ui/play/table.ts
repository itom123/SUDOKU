/**
 * The table a board is played on: the game, the hand, the run and the clock, and what each act does to them. It draws nothing
 * and hears no keys; GameTable.vue does that. What it needs of the world comes from outside, so tests can play whole boards.
 */
import { computed, getCurrentScope, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { bit, digitsOf, type Shape } from '../../engine/shape.ts'
import { clockFrom, setPaused, setVisible, tick, type Clock } from '../../game/clock.ts'
import {
  backToRight, check, conflicts, countHint, fillNotes, follow as carryOut, isClean, isFinished, isFull, isNotesOnly, isStarted, newGame, penFor, remaining, standing as standingIn, tell, toldCells, wipe, withTime,
  cellsOf, type Board, type Change, type Game, type NotePen, type Pen,
} from '../../game/game.ts'
import { EMPTY_HAND, alike, arm, choose, letGo, obey, pressSign, releasePen, stroke, takePen, type Command, type Hand, type Play } from '../../game/input.ts'
import { follow, joinRun, newRun, packRun, replay, splitRun, stepDown, unpackRun, withHint, type Fault, type Run } from '../../game/run.ts'
import { pack, unpack } from '../../game/save.ts'
import { MODES, parTime, scoreOf, type Mode, type RunFacts, type Score } from '../../game/score.ts'
import { policyFor, type Finished, type Settings } from '../app/session.ts'
import type { BoardMarks, BoardView } from '../board/contract.ts'
import type { Brain, Lead } from './brain.ts'
import { newsOf, type News } from './news.ts'

/** A board as it is put on the table. `effort` is 0 while nobody knows how hard it is, and without `tier` its par is that of the formula. */
export interface Sheet { stage: string; shape: Shape; givens: Uint8Array; effort: number; tier?: number }
/** Where a board is kept between two visits. */
export interface Slot {
  load(): { state: string; elapsed: number } | null
  /** What stands there afterwards: this state, a newer one from another tab, or null when the board was finished or cleared there. */
  save(state: string, elapsed: number): { state: string; elapsed: number } | null
  /** Null where no record is kept. */
  finish(result: { elapsed: number; clean: boolean; hints: number }): Finished | null
  /** For a board of a day how well it fits the player. It is asked after `finish`. */
  fit?(): number | undefined
  clear(): void
  /** Calls back when another copy has taken the place of this one. Returns the way to stop. */
  onReplaced(then: () => void): () => void
}
export type By = 'write' | 'erase' | 'undo' | 'redo' | 'fill' | 'hint' | 'back' | 'again'
/** What the world hears of an act: to speak, to sound and to move. `cells`: where undo and redo took place. */
export interface Act { by: By; news: News; game: Game; tells: boolean; cells: readonly number[] }
export interface World {
  slot: Slot
  brain: Brain
  settings: () => Readonly<Settings>
  remember: (mode: Mode) => void
  heard: (act: Act) => void
  /** A short notice that needs no answer. `replaced`: what was kept belongs to an older board, or to an older form of the game. */
  notice: (what: 'right' | 'gone' | 'newer' | 'replaced') => void
  /** Something else stands before the board, so the clock has to wait. */
  covered?: () => boolean
  now?: () => number
}

/** What stands in the place of the keys. The pause itself is `paused`; a question asked from there goes back to it. */
export type Panel =
  | { is: 'hint' }
  /** This act needs more help than the mode of the run allows. */
  | { is: 'ask'; what: 'hint' | 'check' | 'fill' | 'help'; go: () => void }
  | { is: 'mode'; mode: Exclude<Mode, 'strict'> }
  | { is: 'fill' } | { is: 'again' } | { is: 'full' }
  | { is: 'wrong' | 'mistake'; count: number }
export interface Hint { leads: readonly Lead[]; at: number; stage: 1 | 2 | 3 }
export interface Result {
  game: Game; run: Run
  /** The cell that was filled last. */
  last: number
  /** Null where no record is kept. */
  finished: Finished | null
  facts: RunFacts | null
  score: Score | null
  /** Why there is no score. `part`: the run was not kept from the first digit. */
  fault: Fault | 'part' | null
  /** The page was loaded anew: all this has been seen and heard before. */
  old?: boolean
}
/** A finished board as plain data, so that a page which is loaded anew can show it once more. */
export interface Kept extends Omit<Result, 'game' | 'run' | 'old'> { game: string; run: string; elapsed: number }
export type Table = ReturnType<typeof openTable>

/** Back after so long, the board stays covered until the player goes on. */
const AWAY = 60_000
const SAVE_MS = 80
interface Position { run: string; at: string }
/** The run and the position that the last hint was counted for. Whoever closes it or reads its lesson can ask again at no cost. */
let given: Position = { run: '', at: '' }
/** The hint whose words stood there when the player left, as he does for the lesson that they name. When he comes back it stands there again. */
let read: Position & { hint: Hint } | null = null

export function openTable(sheet: Sheet, world: World) {
  const { shape, givens, stage } = sheet, now = world.now ?? (() => performance.now()), settings = world.settings
  /** The solution comes from the brain a moment later. Until then nobody can ask for it. */
  let board: Board = { stage, shape, givens, solution: new Uint8Array(shape.size) }
  const effort = ref(sheet.effort), known = ref(false)

  const play = shallowRef<Play>({ game: newGame(board), hand: EMPTY_HAND }), run = shallowRef<Run>(newRun(settings().mode))
  /** The run was kept from the first digit on. A game that is too long, or whose run was damaged, goes on without one. */
  let whole = true
  const paused = ref(false), panel = shallowRef<Panel | null>(null), hint = shallowRef<Hint | null>(null), thinking = ref(false), failed = ref(false), result = shallowRef<Result | null>(null)
  const game = computed(() => play.value.game), hand = computed(() => play.value.hand)

  // The clock

  let clock: Clock = clockFrom(0, now(), typeof document === 'undefined' || !document.hidden), beat: ReturnType<typeof setTimeout> | undefined, left = 0
  const elapsed = ref(0)
  const still = computed(() => paused.value || result.value !== null || (world.covered?.() ?? false))
  /** Looks at the clock now, and again at the next full second. */
  function look(): number {
    clock = tick(clock, now())
    elapsed.value = Math.round(clock.elapsed)
    clearTimeout(beat)
    if (!still.value && clock.visible) beat = setTimeout(look, 1000 - elapsed.value % 1000 + 5)
    return elapsed.value
  }
  watch(still, still => { look(); clock = setPaused(clock, still, now()); look() }, { flush: 'sync' })
  function seen(visible: boolean): void {
    if (clock.visible === visible) return
    look()
    if (!visible) left = now()
    else if (now() - left > AWAY && !still.value && isStarted(game.value)) pause()
    clock = setVisible(clock, visible, now())
    look()
    if (!visible) flush(true)
  }

  // From and to the place where the board is kept

  function put(copy: { state: string; elapsed: number } | null, keepHand = false): void {
    const { game: text, run: kept } = copy ? splitRun(copy.state) : { game: '', run: null }, there = copy && unpack(text, board, copy.elapsed)
    whole = !there || kept !== null
    play.value = { game: there || newGame(board), hand: keepHand ? play.value.hand : EMPTY_HAND }
    run.value = (there && kept) || newRun(settings().mode)
    clock = setPaused(clockFrom(there ? there.elapsed : 0, now(), clock.visible), still.value, now())
    hint.value = null; panel.value = null; result.value = null
    // A drag that is under way must not go on from the board before
    start = null
    if (known.value && policy.value === 'instant') play.value = { ...play.value, game: tell(play.value.game) }
    look()
    if (copy && !there) world.notice('replaced')
  }
  /** The game as it stands at this moment. */
  const present = (): Play => ({ ...play.value, game: withTime(play.value.game, look()) })
  let waiting: ReturnType<typeof setTimeout> | undefined
  /** An act is kept a moment after it was drawn, and at once when the page is left. */
  function save(): void { waiting ??= setTimeout(flush, SAVE_MS) }
  function flush(time = false): void {
    if (waiting === undefined && !time) return
    clearTimeout(waiting)
    waiting = undefined
    if (result.value) return
    const { game } = present()
    if (!isStarted(game)) return
    const state = joinRun(pack(game), whole ? run.value : null), kept = world.slot.save(state, game.elapsed)
    if (kept?.state === state) return
    put(kept, true)
    world.notice(kept ? 'newer' : 'gone')
  }
  const forget = world.slot.onReplaced(() => {
    clearTimeout(waiting)
    waiting = undefined
    if (result.value) return
    const copy = world.slot.load(), lost = !copy && isStarted(play.value.game)
    put(copy, true)
    if (lost) world.notice('gone')
  })

  // What the game may say

  const mode = computed(() => run.value.mode), policy = computed(() => policyFor(run.value.mode, settings().instant && known.value))
  const tells = computed(() => policy.value !== 'off')
  /** The time of a practised player, 0 as long as nobody knows how hard the board is. */
  const par = computed(() => (effort.value ? parTime(effort.value, { size: shape.n, ...(sheet.tier && { tier: sheet.tier }) }) : 0))
  /** Before anything was done, every mode is open. */
  const free = computed(() => !isStarted(game.value) && !run.value.log.length)
  const opens = (to: Mode): boolean => free.value || MODES.indexOf(to) >= MODES.indexOf(run.value.mode)
  function setMode(to: Mode): void {
    if (to === run.value.mode || !opens(to)) return
    if (!free.value) { if (to !== 'strict') panel.value = { is: 'mode', mode: to }; return }
    run.value = { ...run.value, mode: to }
    world.remember(to)
  }
  /** The answer to the question whether the run goes on with more help. */
  function stepTo(to: Mode): void { run.value = stepDown(run.value, to); resume(); save() }
  /** Another choice in the settings counts from the next run on, or for this one while nothing was done. */
  watch(() => settings().mode, to => { if (free.value) run.value = { ...run.value, mode: to } })
  watch(policy, now => { if (now === 'instant') mark() })
  watch(() => settings().notes, notes => { if (!notes && (hand.value.pen === 'corner' || hand.value.pen === 'centre')) hold(takePen(hand.value, 'digit')) })
  /** Does what needs help. A run that is not guided asks once before it becomes that. */
  function guided(what: 'hint' | 'check' | 'fill' | 'help', act: () => void): void {
    if (run.value.mode === 'guided') { panel.value = null; act(); return }
    panel.value = { is: 'ask', what, go() { run.value = stepDown(run.value, 'guided'); panel.value = null; save(); act() } }
  }

  // Acts

  const hold = (hand: Hand): void => { play.value = { ...play.value, hand } }
  /** Takes what an act has made: writes it down, says it, keeps it, and looks whether the board is done. `cells`: where undo and redo took place. */
  function take(next: Play, by: By, cells: readonly number[] = []): void {
    const before = play.value.game, after = withTime(next.game, elapsed.value)
    if (after.past === before.past && after.future === before.future && after.told === before.told) { hold(next.hand); return }
    run.value = follow(run.value, before, after, by === 'hint' ? 'hint' : 'player')
    play.value = { game: after, hand: next.hand }
    hint.value = null
    if (panel.value?.is !== 'mode') panel.value = null
    world.heard({ by, news: newsOf(before, after), game: after, tells: tells.value, cells })
    save()
    if (!isFull(after)) return
    if (known.value ? isFinished(after) : !conflicts(after).size) finish(newsOf(before, after).came.at(-1)?.cell)
    else if (isFull(after) && !isFull(before)) panel.value = { is: 'full' }
  }
  function finish(cell?: number): void {
    const { game } = play.value, { solution: _, ...rest } = board, clean = isClean({ ...game, solution: game.digits })
    clearTimeout(waiting)
    waiting = undefined
    const finished = world.slot.finish({ elapsed: game.elapsed, clean, hints: game.hints }), fit = world.slot.fit?.()
    const replayed = !effort.value ? null : whole ? replay({ ...rest, solution: game.digits, effort: effort.value, ...(sheet.tier && { tier: sheet.tier }) }, run.value, game.elapsed, finished ? !finished.firstTime : false) : 'part'
    const facts = typeof replayed === 'string' || !replayed ? null : { ...replayed, ...(fit !== undefined && { fit }) }
    result.value = {
      game, run: run.value, finished, facts, score: facts && scoreOf(facts), fault: typeof replayed === 'string' ? replayed : null,
      last: cell ?? run.value.log.at(-1)?.cell ?? givens.lastIndexOf(0),
    }
  }
  function keep(): Kept | null {
    if (!result.value) return null
    const { game, run, last, finished, facts, score, fault } = result.value
    return { game: pack({ ...game, past: [], future: [] }), run: packRun(run), elapsed: game.elapsed, last, finished, facts, score, fault }
  }
  /** Shows a finished board once more. False when this is none, or none of these givens. */
  function restore({ game: text, run: log, elapsed: time, ...rest }: Kept): boolean {
    const game = unpack(text, board, time), kept = unpackRun(log)
    if (!game || !kept || !isFull(game)) return false
    play.value = { game, hand: EMPTY_HAND }
    run.value = kept
    clock = clockFrom(time, now(), clock.visible)
    result.value = { ...rest, game, run: kept, old: true }
    look()
    return true
  }

  // Undo and redo. While the notes are off, steps that changed nothing else are as much out of sight as the notes: they are passed over.

  const shows = (change: Change): boolean => settings().notes || !isNotesOnly(change)
  /** How many steps the player can take back and bring again. */
  const steps = computed(() => ({ past: game.value.past.filter(shows).length, future: game.value.future.filter(shows).length }))
  function turn(way: 'undo' | 'redo'): void {
    let next = present()
    const list = way === 'undo' ? next.game.past : next.game.future, at = list.findLastIndex(shows)
    if (at < 0) return
    for (let i = list.length; i > at; i--) next = obey(next, { do: way }, policy.value)
    take(next, way, cellsOf(list[at]!))
  }
  /** Notes are switched off: nothing may write one, not even a digit for several cells that see each other. */
  const mayWrite = (from: Play, once?: NotePen): boolean => {
    const pen = once ?? penFor(from.game, from.hand.pen, from.hand.cells)
    return settings().notes || (pen !== 'corner' && pen !== 'centre')
  }
  /** A sign from the pad or the keyboard. Says whether it could do anything in the chosen cells. */
  function sign(value: number, once?: NotePen): boolean {
    if (still.value) return true
    const from = present()
    if (!mayWrite(from, once)) return true
    const next = pressSign(from, value, policy.value, once)
    take(next, 'write')
    return !refused(from, next)
  }
  /** Says the same. */
  function erase(): boolean {
    if (still.value) return true
    const from = present(), next = obey(from, { do: 'erase' }, policy.value)
    take(next, 'erase')
    return !refused(from, next)
  }
  /** Nothing has changed, because the act has met givens. */
  const refused = (from: Play, next: Play): boolean => next.game === from.game && from.hand.pen !== 'colour' && from.hand.cells.some(cell => givens[cell])
  /** The play at the moment when the pointer went down: a whole movement with a held digit is one step for undo. */
  let start: Play | null = null
  /**
   * The board hands over its whole new choice. `keyed`: it was made with the keyboard, which never writes by moving. A finger on
   * the board wants to go on: whatever stands in the place of the keys makes room for them.
   */
  function touch(cells: readonly number[], how: 'one' | 'add' | 'drag', keyed: boolean): void {
    if (still.value) return
    if (!keyed) dismiss()
    // While a digit is held no cell is chosen, so there is nothing to let go. The board hands over an empty choice when a second thumb comes down on it before the first has lifted.
    if (!cells.length && hand.value.armed) return
    if (!hand.value.armed || keyed) { hold(choose(hand.value, cells)); return }
    if (how !== 'drag' || !start) start = present()
    const from = start, all = settings().notes ? cells : cells.slice(0, 1)
    look()
    take(stroke(from, all, { policy: policy.value }), 'write')
  }
  /** A double click: all cells like this one. */
  function like(cell: number): void { if (!still.value && !hand.value.armed) hold(choose(hand.value, alike(shownGame.value, cell))) }
  /** This digit alone: it is held, whatever was chosen, or let go again, and nothing is written. */
  function lock(value: number): void { if (!still.value) hold(hand.value.armed === value ? { ...hand.value, armed: 0 } : arm(hand.value, value)) }
  function command(command: Command): void {
    if (still.value) return
    if (command.do === 'sign') { sign(command.value, command.once); return }
    if (command.do === 'undo' || command.do === 'redo') { turn(command.do); return }
    if (command.do === 'erase') { erase(); return }
    if (command.do === 'pen' && !settings().notes && (command.pen === 'corner' || command.pen === 'centre')) return
    let next = obey(present(), command, policy.value)
    // Without notes the round of the pens has only two stations
    while (command.do === 'turn' && !settings().notes && (next.hand.pen === 'corner' || next.hand.pen === 'centre')) next = obey(next, command)
    take(next, 'write')
  }
  /**
   * Closes what stands in the place of the keys. A hint that is still being looked for is given up. The marks of one that was found
   * stay in sight, and the next press brings its words back; only the digit that it proposes goes, because nobody has written it.
   */
  function dismiss(): void {
    if (thinking.value) { asked++; thinking.value = false }
    if (hint.value?.stage === 3) hint.value = { ...hint.value, stage: 2 }
    panel.value = null
  }
  /** One step out: a question, the marks of a hint, the held digit, the chosen cells. */
  function out(): void {
    if (panel.value) { dismiss(); return }
    if (paused.value) { paused.value = false; return }
    if (hint.value) { hint.value = null; return }
    hold(letGo(hand.value))
  }
  function pause(): void { if (!result.value) { dismiss(); paused.value = true } }
  function resume(): void { dismiss(); paused.value = false }

  // Help

  let asked = 0
  const here = (): Position => { const { digits, corner, centre } = play.value.game; return { run: run.value.id, at: [digits, corner, centre].join(' ') } }
  const isHere = ({ run, at }: Position): boolean => { const now = here(); return run === now.run && at === now.at }
  /** The player has come back to where he was, and so has the hint that he was reading, at the same step. */
  function recall(): void { if (read && isHere(read) && !result.value) { hint.value = read.hint; panel.value = { is: 'hint' } } }
  /** The first press asks, each further one shows more, the last one does it. */
  function askHint(): void {
    if (result.value || paused.value) return
    if (panel.value?.is === 'hint') { more(); return }
    if (hint.value) { panel.value = { is: 'hint' }; return }
    guided('hint', () => void findHint())
  }
  async function findHint(): Promise<void> {
    const { game } = play.value, turn = ++asked
    panel.value = { is: 'hint' }
    thinking.value = true
    failed.value = false
    const fresh = () => turn === asked && play.value.game.digits === game.digits && !result.value
    try {
      const { solution } = await ready, advice = await world.brain.ask('hint', { shape: shape.key, givens, digits: game.digits as Uint8Array, solution: solution as Uint8Array })
      if (!fresh()) return
      if (advice.kind === 'none') { failed.value = true; return }
      if (advice.kind !== 'path') { panel.value = advice.kind === 'mistake' ? { is: 'mistake', count: advice.cells.length } : null; return }
      // A step that the player has already made in the notes helps no more
      const at = Math.max(0, advice.leads.findIndex(lead => !isMade(lead)))
      hint.value = { leads: advice.leads, at, stage: 1 }
      if (isHere(given)) return
      given = here()
      play.value = { ...play.value, game: countHint(play.value.game) }
      run.value = withHint(run.value)
      save()
    } catch (error) { console.error(error); if (fresh()) failed.value = true } finally { if (turn === asked) thinking.value = false }
  }
  function isMade({ step: { place, drop } }: Lead): boolean {
    const { corner, centre } = play.value.game, noted = (cell: number) => corner[cell]! | centre[cell]!
    return settings().notes && !place.length && drop.every(({ cell, digit }) => noted(cell) !== 0 && !(noted(cell) & bit(digit)))
  }
  const step = computed(() => (hint.value ? hint.value.leads[hint.value.at]!.step : null))
  /** Without notes an elimination leaves no trace on the board, so the hint itself leads on to the digit. */
  const leadsOn = computed(() => step.value !== null && !step.value.place.length && !settings().notes)
  function more(): void {
    const now = hint.value
    if (!now) return
    if (now.stage < 3) { hint.value = { ...now, stage: now.stage + 1 as 2 | 3 }; return }
    if (leadsOn.value) { hint.value = { ...now, at: now.at + 1, stage: 1 }; return }
    const from = present(), { place, drop } = step.value!
    // The run counts every digit that a hint has written, so after this one the same hint has its price again
    given = { run: '', at: '' }
    take({ game: carryOut(from.game, { place, drop }), hand: place.length ? choose(from.hand, [place[0]!.cell]) : from.hand }, 'hint')
  }
  function askCheck(): void {
    if (result.value) return
    resume()
    guided('check', async () => {
      await ready
      const wrong = check(play.value.game).size
      if (wrong) panel.value = { is: 'wrong', count: wrong }; else world.notice('right')
    })
  }
  function mark(): void {
    const { game, hand } = play.value, next = tell(game)
    if (next !== game) { play.value = { game: next, hand }; save() }
  }
  /** Shows the wrong digits, or takes the board back to where none was. */
  function mend(how: 'show' | 'back'): void {
    guided('help', async () => {
      await ready
      if (how === 'show') { mark(); return }
      const from = present()
      take({ game: backToRight(from.game), hand: letGo(from.hand) }, 'back')
    })
  }
  function askFill(): void {
    if (result.value) return
    resume()
    guided('fill', () => {
      const { corner, centre } = play.value.game
      if (corner.some(Boolean) || centre.some(Boolean)) panel.value = { is: 'fill' }; else fill(false)
    })
  }
  function fill(keep: boolean): void { const from = present(); panel.value = null; take({ game: fillNotes(from.game, keep), hand: from.hand }, 'fill') }
  function askAgain(): void { if (isStarted(game.value)) panel.value = { is: 'again' }; else resume() }
  /**
   * Starting again is no new run: the board is emptied, in one act that undo takes back, while the clock, the slips, the hints
   * and the mode go on. Else one could play with help and then copy the answer as a clean run. Only a finished board is
   * played anew, and that run knows that it is not the first.
   */
  function again(): void {
    if (result.value) { world.slot.clear(); put(null); return }
    resume()
    take({ game: wipe(present().game), hand: EMPTY_HAND }, 'again')
  }

  // What the page shows

  /** Notes that are switched off stay in the game and out of sight. */
  const shownGame = computed((): Game => (settings().notes ? game.value : { ...game.value, corner: NONE, centre: NONE }))
  const NONE = new Uint16Array(shape.size)
  const view = computed((): BoardView => { const { digits, colours } = game.value, { corner, centre } = shownGame.value; return { shape, givens, digits, corner, centre, colours } })
  const clashes = computed(() => (tells.value ? conflicts(game.value) : undefined)), wrong = computed(() => toldCells(game.value))
  /** The digits that count as placed. What stands in red does not. */
  const standing = computed(() => standingIn(game.value, clashes.value))
  /** How many of digit d are still to come, at place d; place 0 counts the empty cells. */
  const missing = computed(() => [remaining(game.value)[0]!, ...remaining({ shape, digits: standing.value }).slice(1)])
  /** The pen that the next sign will use. */
  const pen = computed((): Pen => penFor(game.value, hand.value.pen, hand.value.cells))
  /** What the chosen cells have in common, for the keys of the pad. */
  const held = computed(() => {
    const { colours, digits } = game.value, { corner, centre } = shownGame.value
    if (pen.value === 'colour') return hand.value.cells.reduce((all, cell) => all & colours[cell]!, hand.value.cells.length ? -1 : 0)
    const cells = hand.value.cells.filter(cell => !digits[cell]), layer = (cell: number) => (pen.value === 'corner' ? corner[cell]! : pen.value === 'centre' ? centre[cell]! : corner[cell]! | centre[cell]!)
    return cells.reduce((all, cell) => all & layer(cell), cells.length ? -1 : 0)
  })
  /** The words of the hint are being read. Afterwards its marks stay aside, and the board answers the player as always. */
  const led = computed(() => hint.value !== null && panel.value?.is === 'hint')
  const marks = computed((): BoardMarks | undefined => {
    if (!hint.value) return undefined
    const { leads, at, stage } = hint.value, { step: { technique, units, cells, fins, links, digits, drop, place }, open } = leads[at]!, how = { aside: !led.value, alone: led.value }
    if (stage === 1) return technique === 'naked-single' || !units.length ? { cells: (place.length ? place.map(mark => mark.cell) : cells).slice(0, 1), ...how } : { units: units.slice(0, 1), ...how }
    const keep = [...cells, ...fins ?? []].flatMap(cell => digitsOf(open[cell]!).filter(digit => digits.includes(digit)).map(digit => ({ cell, digit })))
    return { units, cells, fins, links, keep, ...how, ...(stage === 3 && { drop, place }) }
  })
  /** The digit that is inverted everywhere: that of a hint about one digit, the held one, or that of the cursor. */
  const active = computed(() => {
    const { armed, cells, pen } = hand.value, last = cells.at(-1)
    if (hint.value && (led.value || (!armed && last === undefined))) { const { technique, digits } = step.value!; return technique !== 'naked-single' && new Set(digits).size === 1 ? digits[0]! : 0 }
    return armed && pen !== 'colour' ? armed : settings().sameDigit && last !== undefined ? game.value.digits[last]! : 0
  })

  // The brain begins at once, the board does not wait for it
  const ready = world.brain.ask('solution', { shape: shape.key, givens }).then(solution => {
    if (!solution) throw new Error('This board has not exactly one solution.')
    board = { ...board, solution }
    play.value = { ...play.value, game: { ...play.value.game, solution } }
    known.value = true
    return board
  })
  ready.catch(error => console.error(error))
  if (!sheet.effort) world.brain.ask('worth', { shape: shape.key, givens }).then(worth => { effort.value = worth?.effort ?? 0 }).catch(() => { /* then the board has no score */ })
  put(world.slot.load())

  /** The player leaves. A hint that comes now is seen by nobody, and does not count. */
  function close(): void { read = hint.value && panel.value?.is === 'hint' ? { ...here(), hint: hint.value } : null; asked++; flush(true); forget(); clearTimeout(beat) }
  if (getCurrentScope()) onScopeDispose(close)

  return {
    sheet, shape, effort, par, known, ready,
    play, game, hand, run, mode, elapsed, still, paused, panel, hint, step, leadsOn, thinking, failed, result, steps,
    view, clashes, wrong, standing, missing, pen, held, marks, active, tells, free,
    opens, setMode, stepTo, sign, erase, touch, like, lock, command, out, dismiss, pause, resume, hold, keep, restore,
    release: () => hold(releasePen(hand.value)),
    askHint, more, recall, askCheck, mend, askFill, fill, askAgain, again,
    seen, flush, close,
  }
}
