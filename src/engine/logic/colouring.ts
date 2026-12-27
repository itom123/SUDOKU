/** Simple colouring: pairs of places for one digit, joined into nets of two colours. All cells of one colour are true. */
import { bit, sees } from '../shape.ts'
import { node, pairsOf, stepOf, type Pair } from './links.ts'
import { placesOf } from './locked.ts'
import { sharedUnits } from './subsets.ts'
import type { Finder, Mark } from './types.ts'

/** The colour of every cell that hangs together with the start; a Map also visits what is added on the way. */
function paint(pairs: readonly Pair[], start: number): Map<number, boolean> {
  const colour = new Map([[start, true]])
  for (const [cell, side] of colour) for (const { a, b } of pairs) {
    const other = a === cell ? b : b === cell ? a : -1
    if (other >= 0 && !colour.has(other)) colour.set(other, !side)
  }
  return colour
}

/**
 * Two cells of one colour in a unit: that colour is false everywhere (cells: the true colour, fins: the false one, units:
 * where it meets itself). Otherwise a cell that sees both colours cannot hold the digit (cells and fins: the two colours,
 * units: that of the first pair). links: all pairs of the net, not one chain.
 */
export const simpleColouring: Finder = state => {
  const { shape, cand } = state, places = placesOf(state)
  for (let digit = 1; digit <= shape.n; digit++) {
    const list = pairsOf(shape, places, digit), done = new Set<number>()
    for (const { a: start } of list) {
      if (done.has(start)) continue
      const colour = paint(list, start), all = [...colour.keys()]
      all.forEach(cell => done.add(cell))
      const [ones, twos] = [true, false].map(side => all.filter(cell => colour.get(cell) === side)) as [number[], number[]]
      const net = list.filter(({ a }) => colour.has(a)), links = net.map(({ a, b }) => ({ from: node(digit, a), to: node(digit, b), strong: true }))
      const marks = (cells: number[]): Mark[] => cells.map(cell => ({ cell, digit }))
      for (const [bad, good] of [[ones, twos], [twos, ones]] as const) for (let i = 0; i < bad.length; i++) for (let j = i + 1; j < bad.length; j++)
        if (sees(shape, bad[i]!, bad[j]!))
          return stepOf(state, 'simple-colouring', { drop: marks(bad), cells: good, fins: bad, digits: [digit], units: [sharedUnits(shape, [bad[i]!, bad[j]!])[0]!], links })
      const drop: Mark[] = []
      for (let cell = 0; cell < shape.size; cell++)
        if (cand[cell]! & bit(digit) && !colour.has(cell) && ones.some(one => sees(shape, one, cell)) && twos.some(two => sees(shape, two, cell))) drop.push({ cell, digit })
      if (drop.length) return stepOf(state, 'simple-colouring', { drop, cells: ones, fins: twos, digits: [digit], units: [net[0]!.unit], links })
    }
  }
  return null
}
