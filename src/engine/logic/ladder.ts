import type { Finder, TechniqueId } from './types.ts'
import { hiddenSingleBox, hiddenSingleLine, nakedSingle } from './singles.ts'
import { claiming, pointing } from './locked.ts'
import { hiddenPair, hiddenQuad, hiddenTriple, nakedPair, nakedQuad, nakedTriple } from './subsets.ts'
import { finnedJellyfish, finnedSwordfish, finnedXWing, jellyfish, swordfish, xWing } from './fish.ts'
import { bug, uniqueRectangle1, uniqueRectangle2, uniqueRectangle3, uniqueRectangle4 } from './uniqueness.ts'
import { emptyRectangle, skyscraper, turbotFish, twoStringKite } from './single-digit.ts'
import { wWing, xyWing, xyzWing } from './wings.ts'
import { simpleColouring } from './colouring.ts'
import { aic, forcingChain, groupedAic, xChain, xyChain } from './chains.ts'
import { alsXz } from './als.ts'

export interface Rung {
  id: TechniqueId
  /** Our own scale. It keeps Sudoku Explainer's values where a technique has one there and its order allows it. */
  rating: number
  /** The first campaign level that may ask for it. */
  tier: number
  /** Sound only because the board has one solution. */
  uniqueness: boolean
  find: Finder
}

const rung = (id: TechniqueId, rating: number, tier: number, find: Finder, uniqueness = false): Rung => ({ id, rating, tier, find, uniqueness })

/** From easy to hard. The grader and the hints take the first rung that finds something. */
export const LADDER: readonly Rung[] = [
  rung('hidden-single-box', 1.2, 1, hiddenSingleBox),
  rung('hidden-single-line', 1.5, 1, hiddenSingleLine),
  rung('naked-single', 2.3, 1, nakedSingle),
  rung('pointing', 2.6, 2, pointing),
  rung('claiming', 2.8, 2, claiming),
  rung('naked-pair', 3.0, 3, nakedPair),
  rung('hidden-pair', 3.2, 3, hiddenPair),
  rung('naked-triple', 3.4, 3, nakedTriple),
  rung('hidden-triple', 3.6, 3, hiddenTriple),
  rung('x-wing', 3.8, 4, xWing),
  rung('skyscraper', 4.0, 4, skyscraper),
  rung('two-string-kite', 4.1, 4, twoStringKite),
  rung('turbot-fish', 4.2, 5, turbotFish),
  rung('empty-rectangle', 4.3, 5, emptyRectangle),
  rung('xy-wing', 4.4, 5, xyWing),
  rung('swordfish', 4.5, 5, swordfish),
  rung('xyz-wing', 4.6, 6, xyzWing),
  rung('w-wing', 4.7, 6, wWing),
  rung('unique-rectangle-1', 4.8, 6, uniqueRectangle1, true),
  rung('unique-rectangle-2', 4.9, 6, uniqueRectangle2, true),
  rung('unique-rectangle-3', 5.0, 6, uniqueRectangle3, true),
  rung('unique-rectangle-4', 5.0, 6, uniqueRectangle4, true),
  rung('naked-quad', 5.1, 6, nakedQuad),
  rung('bug', 5.2, 6, bug, true),
  rung('hidden-quad', 5.4, 6, hiddenQuad),
  rung('simple-colouring', 5.5, 7, simpleColouring),
  rung('finned-x-wing', 5.6, 7, finnedXWing),
  rung('jellyfish', 5.7, 7, jellyfish),
  rung('finned-swordfish', 5.8, 7, finnedSwordfish),
  rung('finned-jellyfish', 6.0, 7, finnedJellyfish),
  rung('x-chain', 6.2, 7, xChain),
  rung('xy-chain', 6.6, 8, xyChain),
  rung('als-xz', 6.9, 8, alsXz),
  rung('aic', 7.1, 8, aic),
  rung('grouped-aic', 7.5, 9, groupedAic),
  rung('forcing-chain', 8.2, 9, forcingChain),
]
export const RUNG: Readonly<Record<TechniqueId, Rung>> = Object.fromEntries(LADDER.map(r => [r.id, r])) as Record<TechniqueId, Rung>
