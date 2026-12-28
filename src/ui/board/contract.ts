import type { Shape } from '../../engine/shape.ts'
import type { Link, Mark } from '../../engine/logic/types.ts'

/** What Board.vue draws. The game, the lessons, the certificate and the record all use this one part. */
export interface BoardView {
  shape: Shape
  /** 0 where nothing is given. */
  givens: ArrayLike<number>
  digits: ArrayLike<number>
  /** Sets of digits as bit masks. */
  corner?: ArrayLike<number>
  centre?: ArrayLike<number>
  /** Up to four colours as a bit mask: 1 teal, 2 orange, 4 purple, 8 coral. */
  colours?: ArrayLike<number>
}
/** What a hint or a lesson points at. */
export interface BoardMarks {
  /** Units to look at, as numbered in Shape. */
  units?: readonly number[]
  /** The cells of the pattern, and its extra cells. */
  cells?: readonly number[]
  fins?: readonly number[]
  /** Notes that carry the pattern, notes that fall, digits that follow. */
  keep?: readonly Mark[]
  drop?: readonly Mark[]
  place?: readonly Mark[]
  links?: readonly Link[]
  /** The marks stay in sight while the player goes on: row, column and box of his own cell show as always. */
  aside?: boolean
  /** Their words are being read, and they have the board to themselves: the cell that the player had chosen before has no frame meanwhile. */
  alone?: boolean
}
/**
 * A digit or a note that the player has just written and that cannot stand there, and the cells with the same digit that rule it out.
 * A digit that is wrong for another reason, and of which the player is told at once, has none.
 */
export interface Barred extends Mark { readonly by: readonly number[] }
/*
 * Board.vue
 *   props: view: BoardView; marks?: BoardMarks; chosen?: readonly number[] (the last one has the focus);
 *          active?: number (digit to invert everywhere, 0 for none); conflicts?: ReadonlySet<number>; wrong?: ReadonlySet<number>;
 *          barred?: readonly Barred[] (digits and notes that shake their heads and are struck, together with the digits that rule them out);
 *          peers?: boolean; mode?: 'play' | 'show' (show: no focus, no input, role img); covered?: boolean (paused);
 *          zoom?: 'fit' | 'close'; large?: boolean; label: string; brief?: boolean (cells speak no place); about?: string (id of the text about the keys)
 *   emits: choose(cells: number[], how: 'one' | 'add' | 'drag'), press(cell: number) (tap or Enter), hold(cell: number) (double tap or long press),
 *          aim(cell: number) (the cell under a finger that still looks for its place, -1 without one)
 *   exposes: focus(), glitch(cells: number[], stepMs: number): Promise<void>, shake(cells: number[]) (they cannot be changed)
 * Figure.vue: the small drawing of a board's givens.
 *   props: shape; givens: string; state?: SpokeState; size fills its room (SVG, square)
 */
