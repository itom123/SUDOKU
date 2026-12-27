/**
 * The game and the hand once more in the plainest way, to be compared with src/game/. It is written from section 7 of
 * docs/research/06-apps.md and from docs/DESIGN.md: every position is kept whole, and every note knows whether a digit has struck it out.
 */
import type { Rng } from '../../src/engine/rng.ts'
import type { Shape } from '../../src/engine/shape.ts'
import {
  LAYERS, backToRight, check, completeUnits, conflicts, countHint, dropWrong, fillNotes, follow, isClean, isFinished, isFull, isStarted, missingIn, remaining, setAuto, tell,
  toldCells, wipe, type Board, type Game, type Pen, type Policy,
} from '../../src/game/game.ts'
import { EMPTY_HAND, arm, choose, commandOf, lift, obey, pressSign, releasePen, stroke, takePen, type KeyPress, type Play } from '../../src/game/input.ts'
import { LONGEST, pack, unpack } from '../../src/game/save.ts'

// The board

/** For each digit noted in a cell: whether it is struck out. */
type Notes = Map<number, boolean>
type NotePen = 'corner' | 'centre'
interface Cell { digit: number; entry: number; corner: Notes; centre: Notes; colours: Set<number> }
interface Position { cells: Cell[]; auto: boolean }

const copyOf = ({ cells, auto }: Position): Position =>
  ({ auto, cells: cells.map(c => ({ digit: c.digit, entry: c.entry, corner: new Map(c.corner), centre: new Map(c.centre), colours: new Set(c.colours) })) })
const sorted = <T>(items: Iterable<T>) => [...items].sort()
const textOf = (cell: Cell) => JSON.stringify([cell.digit, sorted(cell.corner), sorted(cell.centre), sorted(cell.colours)])

const sight = new Map<Shape, boolean[][]>()
/** Who sees whom, worked out from rows, columns and boxes. */
function sightOf(shape: Shape): boolean[][] {
  const { n, r, c, size } = shape, cells = Array.from({ length: size }, (_, i) => i)
  const row = (cell: number) => Math.floor(cell / n), col = (cell: number) => cell % n, box = (cell: number) => `${Math.floor(row(cell) / r)} ${Math.floor(col(cell) / c)}`
  if (!sight.has(shape)) sight.set(shape, cells.map(a => cells.map(b => a !== b && (row(a) === row(b) || col(a) === col(b) || box(a) === box(b)))))
  return sight.get(shape)!
}

export class Plain {
  readonly board: Board
  readonly sees: boolean[][]
  now: Position
  past: Position[] = []
  future: Position[] = []
  /** The entries of which the player was told that they are wrong. Each is one mistake, for good. */
  told = new Set<number>()
  hints = 0
  entries = 0
  hand = { pen: 'digit' as Pen, cells: [] as number[], armed: 0, cursor: 0, before: null as Pen | null, wrote: false }

  constructor(board: Board, auto = false) {
    this.board = board
    this.sees = sightOf(board.shape)
    this.now = { auto, cells: Array.from(board.givens, digit => ({ digit, entry: 0, corner: new Map(), centre: new Map(), colours: new Set() })) }
    if (auto) this.fill(false)
  }

  digit(cell: number): number { return this.now.cells[cell]!.digit }
  shows(cell: number, pen: NotePen): boolean { return [...this.now.cells[cell]![pen].values()].includes(false) }
  /** The cells that the player can write in, each once. */
  own(cells: readonly number[]): number[] { return [...new Set(cells)].filter(cell => this.board.givens[cell] === 0) }
  seen(cell: number, digit: number): boolean { return this.now.cells.some((other, i) => other.digit === digit && this.sees[cell]![i]) }
  wrong(at = this.now): number[] { return at.cells.flatMap(({ digit }, cell) => (digit && digit !== this.board.solution[cell] ? [cell] : [])) }

  /** One act. It is a step for undo if it changed anything. */
  act(edit: () => void): void {
    const before = this.now
    this.now = copyOf(before)
    edit()
    if (this.now.auto === before.auto && this.now.cells.every((cell, i) => textOf(cell) === textOf(before.cells[i]!))) { this.now = before; return }
    this.past.push(before)
    this.future = []
  }
  /** All digits are put down first. Then the new ones strike notes out, and a struck note is back when no digit rules it out any more. */
  put(digits: ReadonlyMap<number, number>): void {
    const fresh = [...digits].filter(([cell, digit]) => this.board.givens[cell] === 0 && this.digit(cell) !== digit)
    for (const [cell, digit] of fresh) Object.assign(this.now.cells[cell]!, { digit, entry: digit ? ++this.entries : 0 })
    if (fresh.length) this.now.cells.forEach((cell, i) => { for (const notes of [cell.corner, cell.centre]) for (const [digit, struck] of notes) {
      if (fresh.some(([other, written]) => written === digit && this.sees[i]![other])) notes.set(digit, true)
      else if (struck && !this.seen(i, digit)) notes.set(digit, false)
    } })
  }
  /** docs/DESIGN.md, open point 3: the game notes with the pen of the player, corner notes if the board has some or has none at all. */
  gamePen(): NotePen { const some = (pen: NotePen) => this.now.cells.some((_, i) => this.shows(i, pen)); return some('corner') || !some('centre') ? 'corner' : 'centre' }
  /** Every candidate of the givens is noted; the player's own digits strike out what they rule out. */
  fillCell(cell: number, pen: NotePen): void {
    const { n } = this.board.shape, ruledOut = (digit: number) => this.board.givens.some((given, i) => given === digit && this.sees[cell]![i])
    const all = Array.from({ length: n }, (_, i) => i + 1).filter(digit => !ruledOut(digit)).map((digit): [number, boolean] => [digit, this.seen(cell, digit)])
    Object.assign(this.now.cells[cell]!, { corner: new Map(pen === 'corner' ? all : []), centre: new Map(pen === 'centre' ? all : []) })
  }
  fill(keep: boolean): void {
    const pen = this.gamePen()
    this.now.cells.forEach((_, i) => { if (!this.board.givens[i] && !(keep && (this.shows(i, 'corner') || this.shows(i, 'centre')))) this.fillCell(i, pen) })
  }

  write(cells: readonly number[], digit: number): void {
    const own = this.own(cells), all = own.every(cell => this.digit(cell) === digit)
    this.act(() => this.put(new Map(own.map(cell => [cell, all ? 0 : digit]))))
  }
  note(cells: readonly number[], digit: number, pen: NotePen): void {
    const own = this.own(cells).filter(cell => !this.digit(cell)), all = own.every(cell => this.now.cells[cell]![pen].get(digit) === false)
    this.act(() => { for (const cell of own) { const notes = this.now.cells[cell]![pen]; if (all) notes.delete(digit); else notes.set(digit, false) } })
  }
  paint(cells: readonly number[], colour: number): void {
    const all = cells.every(cell => this.now.cells[cell]!.colours.has(colour))
    this.act(() => { for (const cell of cells) { const { colours } = this.now.cells[cell]!; if (all) colours.delete(colour); else colours.add(colour) } })
  }
  /** Rule 4: a digit cannot be right in two cells that see each other, so it becomes a corner note there. */
  penOn(pen: Pen, cells: readonly number[]): Pen {
    const own = this.own(cells)
    return pen === 'digit' && own.some(a => own.some(b => this.sees[a]![b])) ? 'corner' : pen
  }
  /** `told`: the player hears of every wrong digit as soon as one is written. */
  use(pen: Pen, cells: readonly number[], value: number, told: boolean): void {
    const now = this.penOn(pen, cells)
    if (now === 'digit') { this.write(cells, value); if (told) this.tell() }
    else if (now !== 'colour') this.note(cells, value, now)
    else if (value <= 4) this.paint(cells, value)
  }
  erase(cells: readonly number[], pen: Pen): void {
    const own = this.own(cells), open = own.filter(cell => !this.digit(cell)), noted = (which: NotePen) => open.some(cell => this.shows(cell, which))
    const colours = () => this.act(() => { for (const cell of cells) this.now.cells[cell]!.colours.clear() })
    const notes = (...which: NotePen[]) => this.act(() => { for (const cell of open) for (const one of which) this.now.cells[cell]![one].clear() })
    if (pen === 'colour' && cells.some(cell => this.now.cells[cell]!.colours.size)) colours()
    else if ((pen === 'corner' || pen === 'centre') && noted(pen)) notes(pen)
    else if (open.length < own.length) this.act(() => this.put(new Map(own.map(cell => [cell, 0]))))
    else if (noted('corner') || noted('centre')) notes('corner', 'centre')
    else colours()
  }
  wipe(): void {
    this.act(() => {
      this.put(new Map(this.own([...this.now.cells.keys()]).map(cell => [cell, 0])))
      for (const cell of this.now.cells) { cell.corner.clear(); cell.centre.clear(); cell.colours.clear() }
      if (this.now.auto) this.fill(false)
    })
  }
  dropWrong(): void { this.act(() => this.put(new Map(this.wrong().map(cell => [cell, 0])))) }
  /** To the last position without a wrong digit. When the game remembers none, only the wrong digits go. */
  backToRight(): void {
    if ([...this.past, this.now].every(at => this.wrong(at).length)) this.dropWrong()
    while (this.wrong().length) this.move(this.past, this.future)
  }
  follow(place: readonly { cell: number; digit: number }[], drop: readonly { cell: number; digit: number }[]): void {
    this.act(() => {
      const drops = drop.filter(({ cell }) => this.board.givens[cell] === 0 && !this.digit(cell)), pen = this.gamePen()
      for (const { cell } of drops) if (!this.shows(cell, 'corner') && !this.shows(cell, 'centre')) this.fillCell(cell, pen)
      for (const { cell, digit } of drops) for (const pen of ['corner', 'centre'] as const) if (this.now.cells[cell]![pen].get(digit) === false) this.now.cells[cell]![pen].delete(digit)
      this.put(new Map(place.map(({ cell, digit }) => [cell, digit])))
    })
  }
  tell(): void { for (const cell of this.wrong()) this.told.add(this.now.cells[cell]!.entry) }
  /** Undo and redo: from one pile to the other. */
  move(from: Position[], to: Position[]): boolean {
    const next = from.pop()
    if (next) { to.push(this.now); this.now = next }
    return next !== undefined
  }

  // The hand

  choose(cells: number[]): void {
    Object.assign(this.hand, { cells, armed: 0, cursor: cells.at(-1) ?? this.hand.cursor })
  }
  take(pen: Pen): void {
    if ((pen === 'colour') !== (this.hand.pen === 'colour')) this.hand.armed = 0
    this.hand.pen = pen
  }
  hold(pen: Pen): void {
    if (this.hand.before === null) Object.assign(this.hand, { before: this.hand.pen, wrote: false })
    this.take(pen)
  }
  release(): void {
    const { before, wrote } = this.hand
    if (before !== null && wrote) this.take(before)
    this.hand.before = null
  }
  sign(value: number, told: boolean, pen = this.hand.pen): void {
    const { cells, armed } = this.hand
    if (cells.length) { this.use(pen, cells, value, told); this.hand.wrote = true }
    else if (value <= (this.hand.pen === 'colour' ? 4 : this.board.shape.n)) this.hand.armed = armed === value ? 0 : value
  }
  /** The pointer goes down, over these cells, and up. */
  sweep(path: readonly number[], add: boolean, told: boolean): void {
    const { cells: chosen, armed, pen } = this.hand, first = path[0]!, cells: number[] = []
    for (const cell of path) { if (cells.includes(cell)) cells.splice(cells.indexOf(cell), 1); cells.push(cell) }
    if (!armed) {
      const others = add ? chosen.filter(cell => !cells.includes(cell)) : [], again = chosen.length === 1 && path.length === 1 && chosen[0] === first
      this.choose(again ? [] : add && chosen.includes(first) ? others : [...others, ...cells])
    } else if (pen !== 'colour' && this.digit(first) && this.digit(first) !== armed) {
      this.choose([])
      this.hand.armed = this.digit(first)
    } else {
      const now = this.penOn(pen, cells)
      const has = (cell: number) => (now === 'digit' ? this.digit(cell) === armed : now === 'colour' ? this.now.cells[cell]!.colours.has(armed) : !this.digit(cell) && this.now.cells[cell]![now].get(armed) === false)
      this.use(now, cells.filter(cell => has(cell) === has(first)), armed, told)
      Object.assign(this.hand, { cursor: cells.at(-1), wrote: true })
    }
  }
  /** Undo and redo show where something happened, unless a digit is armed or it happened all over the board. */
  show(before: Position): void {
    const differs = (what: (cell: Cell) => unknown) => this.now.cells.flatMap((cell, i) => (what(cell) === what(before.cells[i]!) ? [] : [i]))
    const digits = differs(cell => cell.digit), cells = digits.length ? digits : differs(textOf)
    if (!this.hand.armed && cells.length && cells.length <= this.board.shape.n) this.choose(cells)
  }
}

// One wish of the player, carried out by both

const NAV = ['End', 'ArrowDown', 'PageDown', 'ArrowLeft', 'Clear', 'ArrowRight', 'Home', 'ArrowUp', 'PageUp']
const key = (name: string, code: string, more: Partial<KeyPress> & { numLock?: boolean } = {}): KeyPress =>
  ({ key: name, code, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, getModifierState: lock => lock === 'NumLock' && Boolean(more.numLock), ...more })
const HANGUL: Readonly<Record<string, string>> = { a: 'ㅁ', b: 'ㅠ', c: 'ㅊ', d: 'ㅇ', e: 'ㄷ', f: 'ㄹ', u: 'ㅕ', y: 'ㅛ', j: 'ㅓ', z: 'ㅋ', x: 'ㅌ', v: 'ㅍ', n: 'ㅜ' }
/** A letter as different keyboards send it. */
function letterKey(letter: string, random: Rng, more: Partial<KeyPress> = {}): KeyPress {
  const code = `Key${letter.toUpperCase()}`, luck = random.int(4)
  return key(luck < 2 ? (more.shiftKey ? letter.toUpperCase() : letter) : luck < 3 ? HANGUL[letter]! : 'Process', code, more)
}
/** The keys that write a sign, by the hands that people have: a row of digits, a number block, a French keyboard, one on the screen. */
function signKey(value: number, pen: 'hand' | NotePen, random: Rng): KeyPress {
  const more = pen === 'corner' ? { shiftKey: true } : pen === 'centre' ? (random() < 0.5 ? { ctrlKey: true } : { metaKey: true }) : {}
  if (value > 9) return letterKey('abcdef'[value - 10]!, random, more)
  const row = `Digit${value}`, block = `Numpad${value}`, luck = random.int(5)
  if (pen === 'corner' && luck < 2) return key(NAV[value - 1]!, block, { numLock: true })
  if (pen === 'corner') return key('!@#$%^&*('[value - 1]!, row, more)
  return luck < 2 ? key(String(value), row, more) : luck < 3 ? key(String(value), block, { ...more, numLock: random() < 0.5 }) : luck < 4 ? key(`&é"'(-è_ç`[value - 1]!, row, more) : key(String(value), '', more)
}

export interface Pair { play: Play; model: Plain; what: string }
const typed = (play: Play, event: KeyPress, policy?: Policy): Play => {
  const command = commandOf(event, play.game.shape.n)
  return command ? obey(play, command, policy) : play
}
const withGame = (play: Play, change: (game: Game) => Game): Play => ({ ...play, game: change(play.game) })

type Hint = (game: Game) => { place: { cell: number; digit: number }[]; drop: { cell: number; digit: number }[] } | null
/**
 * `steady`: how often the player just writes the right digit in the next empty cell, or in place of a wrong one when none is empty,
 * so that boards are finished. `hint`: where help comes from.
 */
export interface Manner { steady?: number; hint?: Hint }
/** One random wish. */
export function wish(play: Play, model: Plain, random: Rng, { steady = 0, hint }: Manner = {}): Pair {
  const { shape: { n, size, r }, solution } = model.board, { hand } = model, luck = random.int(1000), any = () => random.int(size)
  const policy: Policy = (['off', 'conflicts', 'instant'] as const)[random() < 0.12 ? 2 : random.int(2)]!, told = policy === 'instant'
  const good = hand.cells.length && random() < 0.6 ? solution[hand.cells.at(-1)!]! : 1 + random.int(n)
  const done = (what: string, next: Play): Pair => ({ play: next, model, what })

  if (random() < steady) {
    const empty = Array.from({ length: size }, (_, i) => (hand.cursor + i + 1) % size).find(one => !model.digit(one)), cell = empty ?? model.wrong()[0]
    if (cell === undefined) return done('nothing left', play)
    model.choose([cell])
    model.take('digit')
    model.sign(solution[cell]!, told)
    const there = empty === undefined ? { ...play, hand: choose(play.hand, [cell]) } : typed(play, letterKey('j', random)), ready = { ...there, hand: takePen(there.hand, 'digit') }
    return done(`right digit in ${cell}`, typed(ready, signKey(solution[cell]!, 'hand', random), policy))
  }

  if (luck < 230) { // the pointer: a tap or a sweep, worked out again with every further cell
    const add = random() < 0.2, path = [any()]
    while (random() < 0.35) { const from = path.at(-1)!, to = random() < 0.7 ? from + (random() < 0.5 ? 1 : n) : any(); if (to < size) path.push(to) }
    let next = play
    for (let i = 1; i <= path.length; i++) next = stroke(play, path.slice(0, i), { add, policy })
    model.sweep(path, add, told)
    return done(`sweep ${path}${add ? ' added' : ''}`, lift(play, next, path))
  }
  if (luck < 330) { model.sign(good, told); return done(`pad ${good}`, pressSign(play, good, policy)) }
  if (luck < 520) {
    const pen = random() < 0.7 || (good > 9 && random() < 0.5) ? 'hand' : good > 9 || random() < 0.5 ? 'corner' : 'centre'
    model.sign(good, told, pen === 'hand' ? hand.pen : pen)
    return done(`key ${good} ${pen}`, typed(play, signKey(good, pen, random), policy))
  }
  if (luck < 545) { model.choose([]); model.hand.armed = good; return done(`arm ${good}`, { ...play, hand: arm(play.hand, good) }) }
  if (luck < 600) { model.erase(hand.cells, hand.pen); model.hand.wrote = true; return done('erase', typed(play, [key('Backspace', 'Backspace'), key('Delete', 'Delete'), key('0', 'Digit0'), key('Delete', 'NumpadDecimal')][random.int(4)]!)) }
  if (luck < 640) { const pen = (['digit', 'corner', 'centre', 'colour'] as const)[random.int(4)]!; model.take(pen); return done(`pen ${pen}`, { ...play, hand: takePen(play.hand, pen) }) }
  if (luck < 690) {
    if (hand.before !== null && random() < 0.7) { model.release(); return done('pen key up', { ...play, hand: releasePen(play.hand) }) }
    const letter = 'zxvn'[random.int(4)]!
    model.hold(({ z: 'digit', x: 'corner', v: 'centre', n: 'colour' } as const)[letter]!)
    return done(`pen key ${letter} down`, typed(play, letterKey(letter, random)))
  }
  if (luck < 700) { const by = random() < 0.5 ? 1 : 3, pens = ['digit', 'corner', 'centre', 'colour'] as const; model.take(pens[(pens.indexOf(hand.pen) + by) % 4]!); return done('next pen', typed(play, key(' ', 'Space', { shiftKey: by > 1 }))) }
  if (luck < 760) {
    const [name, dy, dx] = ([['ArrowLeft', 0, -1], ['ArrowRight', 0, 1], ['ArrowUp', -1, 0], ['ArrowDown', 1, 0], ['PageUp', -r, 0], ['PageDown', r, 0], ['Home', 0, -n], ['End', 0, n]] as const)[random.int(8)]!
    const add = random() < 0.3, within = (at: number) => Math.min(n - 1, Math.max(0, at)), cell = within(Math.floor(hand.cursor / n) + dy) * n + within(hand.cursor % n + dx)
    model.choose([...(add ? hand.cells.filter(other => other !== cell) : []), cell])
    return done(`${name}${add ? ' added' : ''}`, typed(play, key(name, name, { shiftKey: add })))
  }
  if (luck < 770) {
    const back = random() < 0.5, order = Array.from({ length: size }, (_, i) => (hand.cursor + (back ? size - i - 1 : i + 1)) % size), cell = order.find(one => !model.digit(one))
    if (cell !== undefined) model.choose([cell])
    return done('next empty', typed(play, letterKey('j', random, { shiftKey: back })))
  }
  if (luck < 775) { model.choose(Array.from({ length: size }, (_, cell) => cell)); return done('all', typed(play, key('a', 'KeyA', { ctrlKey: true }))) }
  if (luck < 790) { model.choose([]); return done('escape', typed(play, key('Escape', 'Escape'))) }
  if (luck < 960) {
    const back = luck < 900, before = model.now, [from, to] = back ? [model.past, model.future] : [model.future, model.past]
    if (model.move(from, to)) { model.show(before); if (told) model.tell() }
    const command = [{ ctrlKey: true }, {}, { ctrlKey: true, shiftKey: true }][random.int(3)]!, undo = !command.ctrlKey ? letterKey('u', random) : key('z', 'KeyZ', { ctrlKey: true })
    const next = typed(play, back ? undo : command.shiftKey ? key('Z', 'KeyZ', command) : letterKey('y', random, command), policy), shown = next.hand.cells
    // Which of these cells is the last one is not laid down
    if (shown.length === hand.cells.length && shown.every(cell => hand.cells.includes(cell))) model.hand.cells = [...shown]
    if (shown.length) model.hand.cursor = shown.at(-1)!
    return done(back ? 'undo' : 'redo', next)
  }
  // What the page offers besides
  if (luck < 966) { const keep = random() < 0.5; model.act(() => model.fill(keep)); return done(`fill, keep ${keep}`, withGame(play, game => fillNotes(game, keep))) }
  if (luck < 970) { const on = random() < 0.5; model.act(() => { if (model.now.auto !== on) { model.now.auto = on; if (on) model.fill(true) } }); return done(`auto ${on}`, withGame(play, game => setAuto(game, on))) }
  if (luck < 972) { model.wipe(); return done('start again', withGame(play, wipe)) }
  if (luck < 975) { model.dropWrong(); return done('drop wrong', withGame(play, dropWrong)) }
  if (luck < 978) { model.backToRight(); return done('back to right', withGame(play, backToRight)) }
  if (luck < 986) { model.tell(); return done('check', withGame(play, tell)) }
  if (luck < 993) {
    // Help: a real hint, or a few candidates that fall as in one
    const falls = ({ cell, digit }: { cell: number; digit: number }) => !model.board.givens[cell] && !model.digit(cell) && digit !== solution[cell] && !model.seen(cell, digit)
    const found = (random() < 0.5 && hint?.(play.game)) || { place: [], drop: Array.from({ length: 1 + random.int(6) }, () => ({ cell: any(), digit: 1 + random.int(n) })).filter(falls) }
    model.hints++
    model.follow(found.place, found.drop)
    return done(`hint ${JSON.stringify(found)}`, withGame(play, game => follow(countHint(game), found)))
  }
  // The page is closed and opened again: the game is there, the hand is empty. Where there is little room, the steps that lie farthest away are gone.
  model.hand = { pen: 'digit', cells: [], armed: 0, cursor: 0, before: null, wrote: false }
  const { game } = play, room = random() < 0.3 ? pack({ ...game, past: [], future: [] }).length + random.int(600) : LONGEST
  const text = pack(game, room), back = unpack(text, model.board, game.elapsed)
  if (!back || text.length > room || pack(back, room) !== text || pack(back) !== text) throw new Error(`The game did not come back: ${text}`)
  model.past.splice(0, game.past.length - back.past.length)
  model.future.splice(0, game.future.length - back.future.length)
  return done(room < LONGEST ? 'reload with little room' : 'reload', { game: back, hand: EMPTY_HAND })
}

/** The first thing in which the two differ; null when they are the same in all that a player or a page can see. */
export function difference({ game, hand }: Play, model: Plain): string | null {
  const { board: { shape, givens, solution }, now: { cells, auto } } = model, says = (what: string, mine: unknown, plain: unknown) => (JSON.stringify(mine) === JSON.stringify(plain) ? null : `${what}: ${JSON.stringify(mine)} instead of ${JSON.stringify(plain)}`)
  const set = (digits: Iterable<number>) => [...digits].reduce((mask, digit) => mask | 1 << (digit - 1), 0)
  const notes = (pen: NotePen, struck: boolean) => cells.map(cell => set([...cell[pen]].filter(([, is]) => is === struck).map(([digit]) => digit)))
  const digits = cells.map(cell => cell.digit), wrong = model.wrong(), full = digits.every(Boolean), placed = (digit: number) => digits.filter(one => one === digit).length
  const units = shape.units.map(unit => unit.map(cell => digits[cell]!)), missing = units.map(unit => Array.from({ length: shape.n }, (_, i) => i + 1).filter(digit => !unit.includes(digit)))
  const twice = digits.flatMap((digit, a) => (digit && digits.some((other, b) => other === digit && model.sees[a]![b]) ? [a] : [])), told = cells.flatMap((cell, i) => (cell.entry && model.told.has(cell.entry) ? [i] : []))
  const layers = { digits, told: cells.map((_, i) => Number(told.includes(i))), corner: notes('corner', false), cornerLost: notes('corner', true), centre: notes('centre', false), centreLost: notes('centre', true), colours: cells.map(cell => set(cell.colours)) }
  for (const layer of LAYERS) for (let cell = 0; cell < shape.size; cell++) if (game[layer][cell] !== layers[layer][cell]) return `${layer} of cell ${cell}: ${game[layer][cell]} instead of ${layers[layer][cell]}`
  return says('counts', [game.auto, game.hints, game.mistakes, game.past.length, game.future.length], [auto, model.hints, model.told.size, model.past.length, model.future.length])
    ?? says('hand', [hand.pen, hand.cells, hand.armed, hand.cursor, hand.held?.before ?? null], [model.hand.pen, model.hand.cells, model.hand.armed, model.hand.cursor, model.hand.before])
    ?? says('questions', [[...check(game)], [...toldCells(game)], sorted(conflicts(game)), isFull(game), isFinished(game), isClean(game), isStarted(game)],
      [wrong, told, sorted(twice), full, full && !wrong.length, full && !wrong.length && !model.hints && !model.told.size, model.past.length + model.future.length + model.hints > 0])
    ?? says('units', [completeUnits(game), units.map((_, unit) => missingIn(game, unit))], [missing.flatMap((left, unit) => (left.length ? [] : [unit])), missing.map(set)])
    ?? says('remaining', remaining(game), [placed(0), ...Array.from({ length: shape.n }, (_, i) => Math.max(0, shape.n - placed(i + 1)))])
    ?? says('givens', [...game.givens], [...givens]) ?? says('solution', [...game.solution], [...solution])
}
