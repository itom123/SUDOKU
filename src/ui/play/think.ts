/** What the game has to work out. It runs in a worker (brain.worker.ts), or in the page where a browser has none. */
import { grade } from '../../engine/logic/grade.ts'
import { hintFor, solutionOf, type Hint } from '../../engine/logic/hint.ts'
import type { Step } from '../../engine/logic/types.ts'
import { SHAPES, bit, candidatesOf, type ShapeKey } from '../../engine/shape.ts'

/** A step on the way to the next digit, with the candidates that are open when it is made. */
export interface Lead { step: Step; open: Uint16Array }
export type Advice = { kind: 'mistake'; cells: number[] } | { kind: 'done' } | { kind: 'path'; leads: Lead[] }
  /** The board asks for more than the game can explain. */
  | { kind: 'none' }
/** What the grader finds out about a board that did not come with the game. */
export interface Worth { effort: number; tier: number }

export interface Questions {
  solution: { shape: ShapeKey; givens: Uint8Array }
  hint: { shape: ShapeKey; givens: Uint8Array; digits: Uint8Array; solution: Uint8Array }
  worth: { shape: ShapeKey; givens: Uint8Array }
}
export interface Answers { solution: Uint8Array | null; hint: Advice; worth: Worth | null }
export type Ask = keyof Questions

const THINK: { [A in Ask]: (question: Questions[A]) => Answers[A] } = {
  solution: ({ shape, givens }) => solutionOf(SHAPES[shape], givens),
  hint({ shape: key, givens, digits, solution }) {
    const shape = SHAPES[key]
    let hint: Hint
    // Every board of the game can be explained to its end. One that a player has opened may ask for more.
    try { hint = hintFor(shape, givens, digits, solution) } catch (error) { if (grade(shape, givens).solved) throw error; return { kind: 'none' } }
    if (hint.kind !== 'step') return hint
    const open = candidatesOf(shape, digits)
    return {
      kind: 'path', leads: hint.path.map(step => {
        const now = open.slice()
        for (const { cell, digit } of step.drop) open[cell]! &= ~bit(digit)
        return { step, open: now }
      }),
    }
  },
  worth({ shape, givens }) {
    const { solved, effort, tier } = grade(SHAPES[shape], givens)
    return solved ? { effort, tier } : null
  },
}
export const think = <A extends Ask>(ask: A, question: Questions[A]): Answers[A] => THINK[ask](question)
