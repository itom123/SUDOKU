import { digitsOf, popcount, type Shape, type ShapeKey } from '../../engine/shape.ts'

/*
 * The drawing of a board. Lengths are CSS pixels. Lines, cells and their places are whole numbers of device pixels, so
 * every line is sharp and all cells are equal at every size. Places are counted from the inner corner of the frame.
 * The looks come from docs/DESIGN.md, the numbers from docs/research/07-ergonomics-a11y.md, sections 4 to 6.
 */
const GRAIN = 1e-6
export const floorTo = (value: number, dpr: number): number => Math.floor(value * dpr + GRAIN) / dpr
export const roundTo = (value: number, dpr: number): number => Math.round(value * dpr - GRAIN) / dpr
/** Places in a drawing need no more than hundredths. */
export const cut = (value: number): number => Math.round(value * 100) / 100
/** A filled rectangle as a piece of a path. */
export const block = (x: number, y: number, width: number, height: number): string => `M${x} ${y}h${width}v${height}h${-width}z`

/** 1px between cells, 2px between boxes and round the board, and never less than one and two device pixels. */
export interface Rules { readonly thin: number; readonly thick: number }
export const rulesAt = (dpr = 1): Rules => ({ thin: Math.max(1, Math.floor(dpr + GRAIN)) / dpr, thick: Math.max(2, Math.floor(2 * dpr + GRAIN)) / dpr })
/** What the lines take of one axis, both sides of the frame included: `count` cells in boxes of `box` cells. */
export const ruled = (count: number, box: number, { thin, thick }: Rules): number => (count / box + 1) * thick + (count - count / box) * thin

/** The part of a board that the close view shows, in boxes across and down. A box is never cut. */
const WINDOW: Readonly<Record<ShapeKey, readonly [across: number, down: number]>> = { '9': [2, 2], '10': [1, 2], '12': [2, 2], '15': [2, 3] }
export const windowOf = ({ key, r, c }: Shape) => ({ across: WINDOW[key][0] * c, down: WINDOW[key][1] * r })
/** The first columns and the first rows at which that window can stand: at every box. */
export function stopsOf(shape: Shape): { across: number[]; down: number[] } {
  const { n, r, c } = shape, { across, down } = windowOf(shape)
  return { across: Array.from({ length: (n - across) / c + 1 }, (_, i) => i * c), down: Array.from({ length: (n - down) / r + 1 }, (_, i) => i * r) }
}
/** The stop nearest to `now` whose window of `span` lines holds the line `at`; `now` itself when there is none. */
export const stopFor = (stops: readonly number[], span: number, now: number, at: number): number =>
  stops.filter(stop => stop <= at && at < stop + span).sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0] ?? now

/** The space for a board, and how many device pixels make a CSS pixel. */
export interface Room { readonly width: number; readonly height: number; readonly dpr: number }
const BOARD_MOST = 820
const side = (room: number, count: number, box: number, rules: Rules): number => (Math.min(room, BOARD_MOST) - ruled(count, box, rules)) / count
function cellIn({ r, c }: Shape, { width, height, dpr }: Room, across: number, down: number): number {
  const rules = rulesAt(dpr)
  return Math.max(0, floorTo(Math.min(side(width, across, c, rules), side(height, down, r, rules)), dpr))
}
/** The side of a cell when the whole board fills a room. */
export const fitCell = (shape: Shape, room: Room): number => cellIn(shape, room, shape.n, shape.n)

/**
 * `needsClose`: in this room the whole board is too small to play on. Up to 10 x 10 a cell that a finger can meet is enough: where
 * its notes are dots, a line under the board spells them. `offersClose`: a closer view is a help.
 */
export interface Views { readonly cell: number; readonly needsClose: boolean; readonly offersClose: boolean }
export function viewsIn(shape: Shape, room: Room): Views {
  const cell = fitCell(shape, room), needsClose = cell < 24 || (shape.n > 10 && !noteSize(shape, cell))
  return { cell, needsClose, offersClose: needsClose || (shape.n > 10 && cell < 44) }
}

/** What a window shows of a board: all of it, the close view, or one box as under a lens. */
export type Sight = 'whole' | 'close' | 'box'
/** The measures of one drawn board. */
export interface Plan extends Rules {
  readonly sight: Sight; readonly dpr: number; readonly cell: number
  /** The left edge of every column, the top edge of every row, and the size of the whole ground. */
  readonly x: readonly number[]; readonly y: readonly number[]; readonly width: number; readonly height: number
  /** What the window shows in columns and rows, and its size inside the frame. */
  readonly across: number; readonly down: number; readonly seenWidth: number; readonly seenHeight: number
  /** The strip under the frame of the close view; 0 elsewhere. */
  readonly strip: number
}
/** The strip takes what is left under the window. A room above 480px has enough for its full height. */
const STRIP_LEAST = 28, STRIP_MOST = 44, LARGE = 480
export function planOf(shape: Shape, room: Room, sight: Sight): Plan | null {
  const { n, r, c } = shape, { dpr } = room, rules = rulesAt(dpr), close = sight === 'close'
  const { across, down } = close ? windowOf(shape) : sight === 'box' ? { across: c, down: r } : { across: n, down: n }
  const most = cellIn(shape, close ? { ...room, height: room.height - (room.height > LARGE ? STRIP_MOST : STRIP_LEAST) } : room, across, down)
  // Not every browser scrolls to parts of a CSS pixel, so the stops of the close view stand on whole ones where that is possible
  const cell = close && Number.isInteger(dpr) ? Math.floor(most + GRAIN) : most
  if (!cell) return null
  // Whole device pixels are added up and divided once, so that no rounding error grows along the board
  const own = Math.round(cell * dpr), thin = Math.round(rules.thin * dpr), thick = Math.round(rules.thick * dpr)
  const edges = (box: number) => Array.from({ length: n }, (_, i) => (i * (own + thin) + Math.floor(i / box) * (thick - thin)) / dpr)
  const x = edges(c), y = edges(r), seenWidth = x[across - 1]! + cell, seenHeight = y[down - 1]! + cell
  return {
    ...rules, sight, dpr, cell, x, y, width: x[n - 1]! + cell, height: y[n - 1]! + cell, across, down, seenWidth, seenHeight,
    strip: close ? Math.min(STRIP_MOST, floorTo(room.height - seenHeight - 2 * rules.thick, dpr)) : 0,
  }
}

// Cells and points

/** The cell at a point, on a line the nearest one; -1 when the point lies beyond the frame. */
export function cellAt({ n }: Shape, { x, y, cell, width, height, thick }: Plan, px: number, py: number): number {
  if (px < -thick || py < -thick || px > width + thick || py > height + thick) return -1
  const line = (edges: readonly number[], at: number) => Math.max(0, edges.findLastIndex((edge, i) => i > 0 && at >= (edges[i - 1]! + cell + edge) / 2))
  return line(y, py) * n + line(x, px)
}
export interface Point { readonly x: number; readonly y: number }
/** The cells that a drag passes from one point to the next. A cell counts from 0.45 of its side round its centre, so slanting ways stay clean. */
export function passed(shape: Shape, plan: Plan, from: Point, to: Point): number[] {
  const { cell, x, y } = plan, steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (cell / 5))), out: number[] = []
  for (let i = 1; i <= steps; i++) {
    const px = from.x + (to.x - from.x) * i / steps, py = from.y + (to.y - from.y) * i / steps, at = cellAt(shape, plan, px, py)
    if (at < 0 || out.includes(at)) continue
    if (Math.hypot(px - x[shape.colOf[at]!]! - cell / 2, py - y[shape.rowOf[at]!]! - cell / 2) <= cell * 0.45) out.push(at)
  }
  return out
}

// Lines and grounds

export function linesOf({ n, r, c }: Shape, { x, y, width, height, thin, thick }: Plan): { thin: string; thick: string } {
  const out = { thin: '', thick: '' }
  for (let i = 1; i < n; i++) {
    const [down, wide] = i % c ? ['thin', thin] as const : ['thick', thick] as const, [across, high] = i % r ? ['thin', thin] as const : ['thick', thick] as const
    out[down] += block(x[i]! - wide, 0, wide, height)
    out[across] += block(0, y[i]! - high, width, high)
  }
  return out
}
/** The frame round the window. It lies outside the ground. */
export function frameOf({ thick, seenWidth: wide, seenHeight: high }: Plan): string {
  const across = (y: number) => block(-thick, y, wide + 2 * thick, thick), down = (x: number) => block(x, -thick, thick, high + 2 * thick)
  return across(-thick) + across(high) + down(-thick) + down(wide)
}
/** The first column and the first row that a window shows. */
export interface Corner { readonly col: number; readonly row: number }
/** A finished row or column makes its stretch of the frame three times as thick. */
export function barsOf({ n, units }: Shape, digits: ArrayLike<number>, plan: Plan, from: Corner = { col: 0, row: 0 }): string {
  const { x, y, cell, thick, seenWidth: wide, seenHeight: high, across, down, strip } = plan, out: string[] = []
  const done = (unit: number) => units[unit]!.reduce((set, at) => (digits[at] ? set | (1 << digits[at]!) : set), 0) === (1 << (n + 1)) - 2
  for (let row = from.row; row < from.row + down; row++) if (done(row))
    for (const at of [-3 * thick, wide + thick]) out.push(block(at, y[row]! - y[from.row]!, 2 * thick, cell))
  // Under the close view stands the strip, so the lower edge has no bars there
  for (let col = from.col; col < from.col + across; col++) if (done(n + col))
    for (const at of strip ? [-3 * thick] : [-3 * thick, high + thick]) out.push(block(x[col]! - x[from.col]!, at, cell, 2 * thick))
  return out.join('')
}
export const groundOf = ({ rowOf, colOf }: Shape, { x, y, cell }: Plan, cells: Iterable<number>): string =>
  Array.from(cells, at => block(x[colOf[at]!]!, y[rowOf[at]!]!, cell, cell)).join('')

/** A rectangle in a cell that has to stay clear: where a sign stands. Counted from the corner of the cell. */
export interface Clear { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
/** The step from dot to dot, about 4px, and the side of a dot, about 1px: ink covers a sixteenth on every screen. Twice the dot follows a finger that aims. */
export function halftone(dpr: number, strong = false): { step: number; dot: number } {
  const dot = Math.max(1, Math.round(dpr)), step = Math.max(Math.round(4 * dpr), Math.ceil(3.6 * dot))
  return { step: step / dpr, dot: (strong ? Math.max(dot + 1, Math.round(2 * dpr)) : dot) / dpr }
}
/** Fine dots over one cell, the same in every cell, with room for its signs. Each line of dots is one dashed stroke. */
export function dotsOf({ cell, dpr }: Pick<Plan, 'cell' | 'dpr'>, left: number, top: number, clear: readonly Clear[], strong = false): string {
  const { step, dot } = halftone(dpr, strong), count = Math.floor((cell - 2 - dot) / step + GRAIN) + 1, first = floorTo((cell - (count - 1) * step - dot) / 2, dpr)
  let path = ''
  for (let j = 0; j < count; j++) {
    const y = first + j * step, rooms = clear.filter(c => y + dot > c.y - c.h && y < c.y + c.h)
    for (let i = 0, start = -1; i <= count; i++) {
      const x = first + i * step, free = i < count && !rooms.some(c => x + dot > c.x - c.w && x < c.x + c.w)
      if (free && start < 0) start = i
      if (!free && start >= 0) { path += `M${cut(left + first + start * step)} ${cut(top + y + dot / 2)}h${cut((i - 1 - start) * step + dot)}`; start = -1 }
    }
  }
  return path
}

/**
 * The frame round a group of cells, 4px wide on every side: two pixels inside, the line itself, and one more beyond a thin
 * line. So it is the same beside a box line. Lines between two cells of the group belong to the group; the cell `own` has a
 * whole frame for itself.
 */
export function contour({ n, rowOf, colOf }: Shape, { x, y, cell: s, thin, thick, dpr }: Plan, cells: readonly number[], own = -1): string {
  const group = new Set(cells), has = (row: number, col: number) => row >= 0 && col >= 0 && row < n && col < n && group.has(row * n + col)
  const one = Math.max(1, Math.round(dpr)) / dpr, two = Math.max(2, Math.round(2 * dpr)) / dpr
  /** The line before a column or a row, and how far a frame goes over the edge there. */
  const gap = (edges: readonly number[], i: number) => (i <= 0 || i >= n ? thick : edges[i]! - edges[i - 1]! - s)
  const over = (edges: readonly number[], i: number) => (gap(edges, i) - thin < one / 2 ? thin + one : gap(edges, i))
  let path = ''
  for (const at of group) {
    const row = rowOf[at]!, col = colOf[at]!, left = x[col]!, top = y[row]!, right = left + s, foot = top + s
    const [l, r, t, b] = [over(x, col), over(x, col + 1), over(y, row), over(y, row + 1)]
    const draw = (is: typeof has) => {
      const up = is(row - 1, col), down = is(row + 1, col), before = is(row, col - 1), after = is(row, col + 1)
      const [nw, ne, sw, se] = [is(row - 1, col - 1), is(row - 1, col + 1), is(row + 1, col - 1), is(row + 1, col + 1)]
      // Each side goes round its free corners and over the line to the next cell of the group
      const from = (turn: boolean) => (before ? left - (turn ? gap(x, col) : 0) : left - l), to = after ? right + gap(x, col + 1) : right + r
      const start = (turn: boolean) => (up ? top - (turn ? gap(y, row) : 0) : top - t), end = down ? foot + gap(y, row + 1) : foot + b
      if (!up) path += block(from(nw), top - t, to - from(nw), t + two)
      if (!down) path += block(from(sw), foot - two, to - from(sw), b + two)
      if (!before) path += block(left - l, start(nw), l + two, end - start(nw))
      if (!after) path += block(right - two, start(ne), r + two, end - start(ne))
      // Where the edge turns inwards
      if (up && before && !nw) path += block(left, top, two, two)
      if (up && after && !ne) path += block(right - two, top, two, two)
      if (down && before && !sw) path += block(left, foot - two, two, two)
      if (down && after && !se) path += block(right - two, foot - two, two, two)
    }
    draw(has)
    if (at === own && group.size > 1) draw(() => false)
  }
  return path
}
/** A frame of `band` inside one cell. */
export function ringOf({ rowOf, colOf }: Shape, { x, y, cell: s }: Plan, cell: number, band: number): string {
  const left = x[colOf[cell]!]!, top = y[rowOf[cell]!]!
  return block(left, top, s, band) + block(left, top + s - band, s, band) + block(left, top, band, s) + block(left + s - band, top, band, s)
}

/** The outline of a row, a column or a box: it covers the lines round the unit and goes `inside` into its cells. It is never thinner than the line of a box. */
export function rimOf({ n, units, rowOf, colOf }: Shape, { x, y, cell, thick }: Plan, unit: number, inside: number): string {
  const first = units[unit]![0]!, last = units[unit]!.at(-1)!
  const span = (edges: readonly number[], from: number, to: number) => {
    const start = from ? edges[from - 1]! + cell : -thick, end = to < n - 1 ? edges[to + 1]! : edges[to]! + cell + thick
    return { start, end, before: Math.max(thick, edges[from]! - start + inside), after: Math.max(thick, end - edges[to]! - cell + inside) }
  }
  const across = span(x, colOf[first]!, colOf[last]!), down = span(y, rowOf[first]!, rowOf[last]!), wide = across.end - across.start, high = down.end - down.start
  return block(across.start, down.start, wide, down.before) + block(across.start, down.end - down.after, wide, down.after)
    + block(across.start, down.start, across.before, high) + block(across.end - across.after, down.start, across.after, high)
}

/** The distance from the left, the top, the right and the lower side of a cell of side 1, as a x + b y + c: the sides of the four colours. */
const SIDES = [[1, 0, 0], [0, 1, 0], [-1, 0, 1], [0, -1, 1]] as const
/** What each of several colours takes of one cell: the part that lies nearest to its own side. Corners in shares of the side. */
export function share(colours: number, own: number): [number, number][] {
  let area: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]]
  const mine = SIDES[own - 1]!
  SIDES.forEach((other, i) => {
    if (i === own - 1 || !(colours & (1 << i))) return
    const over = ([x, y]: [number, number]) => (other[0] - mine[0]) * x + (other[1] - mine[1]) * y + other[2] - mine[2]
    area = area.flatMap((p, k): [number, number][] => {
      const q = area[(k + 1) % area.length]!, a = over(p), b = over(q)
      return [...(a >= 0 ? [p] : []), ...(a * b < 0 ? [[p[0] + (q[0] - p[0]) * a / (a - b), p[1] + (q[1] - p[1]) * a / (a - b)] as [number, number]] : [])]
    })
  })
  return area
}

// Signs and notes. JetBrains Mono: a digit is 0.73 em tall, its ink at most 0.5 em wide, and it moves on by 0.6 em.

const TALL = 0.73, INK = 0.5, WIDE = 0.6
/** From the middle of a sign to the line it stands on. */
export const drop = (size: number): number => size * TALL / 2
export const signSize = (cell: number, large = false): number => cell * (large ? 0.82 : 0.66)

const NOTE_LEAST = 9
/** The size of a note in the places of the box; 0 when it would be under 9px and has to be a dot. */
export function noteSize({ r, c }: Shape, cell: number): number {
  const most = Math.min((cell - 2) / c / WIDE, ((cell - 2) / r - 1) / TALL)
  return most < NOTE_LEAST ? 0 : Math.max(NOTE_LEAST, Math.min(most, cell * 0.3))
}

/** The middle of one note, counted from the corner of its cell. */
export interface Spot extends Point { readonly digit: number }
/** `steps`: how far it is from one note to the next beside it. */
export interface Notes { readonly size: number; readonly corner: readonly Spot[]; readonly centre: readonly Spot[]; readonly steps: { readonly corner: number; readonly centre: number } }
/**
 * Corner notes stand where their digit stands in the box and on the pad. Centre notes run in the middle, in one line or in
 * two; on boards above 9 x 9 they have the places of the box to themselves as long as there are no corner notes. Where a cell
 * has both, the rows of the corner notes make room. What does not fit goes to the places of the box. Size 0 stands for dots.
 */
export function layNotes(shape: Shape, { cell, dpr }: Pick<Plan, 'cell' | 'dpr'>, corner: number, centre: number): Notes {
  const { r, c } = shape, room = cell - 2, size = noteSize(shape, cell)
  const spread = (i: number, count: number, pitch: number) => cell / 2 + (i - (count - 1) / 2) * pitch
  /** Equal steps of whole device pixels, unless two signs would touch. */
  const step = (count: number, ink: number) => { const whole = floorTo(room / count, dpr); return whole >= ink + 1 ? whole : room / count }
  const rowOf = (digit: number) => Math.floor((digit - 1) / c)
  const inBox = (mask: number, y: (row: number) => number, ink: number): Spot[] => {
    const pitch = step(c, ink)
    return digitsOf(mask).map(digit => ({ digit, x: spread((digit - 1) % c, c, pitch), y: y(rowOf(digit)) }))
  }
  const rows = (row: number) => spread(row, r, step(r, size ? TALL * size : 2)), wide = step(c, INK * size), boxed = { corner: wide, centre: wide }
  if (!size) return { size, corner: inBox(corner | centre, rows, 2), centre: [], steps: boxed }
  if (!centre || (!corner && shape.n > 9)) return { size, corner: inBox(corner, rows, INK * size), centre: inBox(centre, rows, INK * size), steps: boxed }

  // Beside the centre notes there is always a line for corner notes above and one below, so that the middle stays the middle
  const count = popcount(centre), upper = digitsOf(corner).map(rowOf).filter((row, i, all) => row < r - 1 && all.indexOf(row) === i), above = Math.max(1, upper.length)
  const sizeIn = (lines: number) => Math.min(size, room / Math.ceil(count / lines) / WIDE, corner ? (room / (above + lines + 1) - 1) / TALL : size)
  const lines = sizeIn(2) > sizeIn(1) ? 2 : 1, own = sizeIn(lines)
  if (own < NOTE_LEAST) return { size, corner: inBox(corner & ~centre, rows, INK * size), centre: inBox(centre, rows, INK * size), steps: boxed }

  const all = above + lines + 1, tier = (i: number) => spread(i, all, room / all)
  const per = Math.ceil(count / lines), pitch = Math.min(roundTo(WIDE * own, dpr), floorTo(room / per, dpr))
  const lineAt = (line: number) => (corner ? tier(above + line) : spread(line, lines, roundTo(own * 1.1, dpr)))
  return {
    size: own, steps: { corner: step(c, INK * own), centre: pitch },
    corner: inBox(corner, row => tier(row === r - 1 ? all - 1 : upper.indexOf(row)), INK * own),
    centre: digitsOf(centre).map((digit, i) => { const line = Math.floor(i / per); return { digit, x: spread(i % per, Math.min(per, count - line * per), pitch), y: lineAt(line) } }),
  }
}
/** The place of a digit in the box shape. */
export const boxSpot = (shape: Shape, plan: Pick<Plan, 'cell' | 'dpr'>, digit: number): Spot => layNotes(shape, plan, 1 << (digit - 1), 0).corner[0]!

// Marks on notes, and chains

/** A note with the room round it: its middle, and half of its width and height. */
export interface Knot extends Point { readonly w: number; readonly h: number }
/** The square round a note. Where the next note stands near it is as narrow as it must be. */
export function knotOf({ size, centre, steps }: Notes, spot: Spot): Knot {
  if (!size) return { x: spot.x, y: spot.y, w: 3, h: 3 }
  const h = size * TALL / 2 + Math.max(1.5, size * 0.12), next = centre.includes(spot) ? steps.centre : steps.corner
  return { x: spot.x, y: spot.y, w: Math.min(h, next - size * INK / 2), h }
}
/** The room that a sign takes in its cell, with a little air. */
export const roomOf = (size: number, { x, y }: Point): Clear => ({ x, y, w: size * INK / 2 + 1.5, h: size * TALL / 2 + 1.5 })
/** One knot round several, for a group of cells that act together. */
export function around(knots: readonly Knot[]): Knot {
  const [left, right] = [Math.min(...knots.map(k => k.x - k.w)), Math.max(...knots.map(k => k.x + k.w))]
  const [top, foot] = [Math.min(...knots.map(k => k.y - k.h)), Math.max(...knots.map(k => k.y + k.h))]
  return { x: (left + right) / 2, y: (top + foot) / 2, w: (right - left) / 2, h: (foot - top) / 2 }
}
/**
 * A link from the edge of one note to the edge of the next. It bends a little to its left, so that two links on one line can
 * be told apart, and to its right where it would leave the board.
 */
export function linkPath(a: Knot, b: Knot, { width, height }: Pick<Plan, 'width' | 'height'>): string {
  const dx = b.x - a.x, dy = b.y - a.y, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2
  if (!dx && !dy) return ''
  // The curve goes half as far as its handle
  const stays = (bend: number) => { const x = mx + dy * bend / 2, y = my - dx * bend / 2; return x > 0 && y > 0 && x < width && y < height }
  const bend = stays(0.12) ? 0.12 : -0.12, cx = mx + dy * bend, cy = my - dx * bend
  const leave = (from: Knot) => {
    const x = cx - from.x, y = cy - from.y, by = Math.min(x ? from.w / Math.abs(x) : Infinity, y ? from.h / Math.abs(y) : Infinity)
    return by >= 1 ? null : { x: from.x + x * by, y: from.y + y * by }
  }
  const from = leave(a), to = leave(b)
  return from && to ? `M${cut(from.x)} ${cut(from.y)}Q${cut(cx)} ${cut(cy)} ${cut(to.x)} ${cut(to.y)}` : ''
}

// The small drawing of a board

/** Paths in device pixels, the side of the drawing, and where it stands in a square room. */
export interface Figure { readonly side: number; readonly at: number; readonly lines: string; readonly givens: string; readonly rest: string }
/** The givens of a board as squares between thin walls. All squares are equal and sharp; the drawing is as large as whole pixels allow. */
export function figureOf({ n, r, c }: Shape, givens: string, room: number, dpr: number): Figure | null {
  const line = Math.max(1, Math.floor(dpr + GRAIN)), all = Math.floor(room * dpr + GRAIN), pitch = Math.floor((all - line) / n)
  if (pitch <= line) return null
  const side = n * pitch + line, air = Math.max(0, Math.round((pitch * 0.34 - line) / 2)), square = pitch - line - 2 * air
  const walls = (box: number, draw: (at: number) => string) => Array.from({ length: n / box + 1 }, (_, i) => draw(i * box * pitch)).join('')
  const out = { givens: '', rest: '' }
  Array.from(givens, (sign, cell) => { out[sign === '.' ? 'rest' : 'givens'] += block((cell % n) * pitch + line + air, Math.floor(cell / n) * pitch + line + air, square, square) })
  return { ...out, side, at: Math.floor((all - side) / 2), lines: walls(c, x => block(x, 0, line, side)) + walls(r, y => block(0, y, side, line)) }
}
