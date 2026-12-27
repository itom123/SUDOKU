import type { Shape } from '../shape.ts'

export type TechniqueId =
  | 'naked-single' | 'hidden-single-box' | 'hidden-single-line'
  | 'pointing' | 'claiming'
  | 'naked-pair' | 'hidden-pair' | 'naked-triple' | 'hidden-triple' | 'naked-quad' | 'hidden-quad'
  | 'x-wing' | 'swordfish' | 'jellyfish'
  | 'skyscraper' | 'two-string-kite' | 'turbot-fish' | 'empty-rectangle'
  | 'finned-x-wing' | 'finned-swordfish' | 'finned-jellyfish'
  | 'xy-wing' | 'xyz-wing' | 'w-wing'
  | 'unique-rectangle-1' | 'unique-rectangle-2' | 'unique-rectangle-3' | 'unique-rectangle-4' | 'bug'
  | 'simple-colouring' | 'x-chain' | 'xy-chain' | 'als-xz'
  | 'aic' | 'grouped-aic' | 'forcing-chain'

export interface Mark { cell: number; digit: number }
/** One end of a link: a digit in one cell, or in a group of cells that lie in one box and one line. */
export interface Node { cells: number[]; digit: number }
export interface Link { from: Node; to: Node; strong: boolean }

export interface Step {
  technique: TechniqueId
  place: Mark[]
  drop: Mark[]
  /** The cells, digits and units that make the pattern. */
  cells: number[]
  digits: number[]
  units: number[]
  /** Extra cells: fins, the roof of a rectangle, the second set of two. */
  fins?: number[]
  /** A chain, link by link. */
  links?: Link[]
}

/** A position: digits, and for each empty cell the candidates that are still open. */
export interface LogicState { readonly shape: Shape; grid: Uint8Array; cand: Uint16Array }
export type Finder = (state: LogicState) => Step | null
