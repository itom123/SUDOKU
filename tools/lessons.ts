// Finds real positions for the lessons: for every technique one example and three exercises, as clear as possible.
// node tools/safe-run.mjs tools/lessons.ts <seconds> <seed>           adds finds to scratch/lessons/<seed>.json
// node tools/safe-run.mjs tools/lessons.ts <seconds> <seed> singles   the same for the three singles alone, which need open boards
// node tools/lessons.ts write                                         writes src/data/lessons.json from all finds
import fs from 'node:fs'
import { SHAPES, bit, digitsOf, unitsOf } from '../src/engine/shape.ts'
import { decode, encode } from '../src/engine/codec.ts'
import { rng } from '../src/engine/rng.ts'
import { fill } from '../src/engine/solver.ts'
import { dig } from '../src/engine/dig.ts'
import { LADDER, type Rung } from '../src/engine/logic/ladder.ts'
import { fillable } from '../src/engine/logic/singles.ts'
import { apply, isSolved, stateOf } from '../src/engine/logic/state.ts'
import type { LogicState, Step, TechniqueId } from '../src/engine/logic/types.ts'

interface Find { id: TechniqueId; givens: string; grid: string; cand: string; step: Step; cost: number }
const shape = SHAPES['9'], KEEP = 12, dir = 'scratch/lessons'
const pack = (cand: Uint16Array) => Array.from(cand, m => m.toString(16).padStart(3, '0')).join('')

/** The less a reader has to look past, the better: few notes on the board, a small pattern, few steps in a chain. */
function cost(state: LogicState, step: Step): number {
  let notes = 0
  for (const m of state.cand) notes += digitsOf(m).length
  const lonely = step.drop.length === 1 ? 6 : 0
  return notes + 6 * (step.cells.length + (step.fins?.length ?? 0)) + 8 * (step.links?.length ?? 0) + lonely
}
const others = (state: LogicState, rung: Rung) => LADDER.filter(r => r.rating < rung.rating && r.find(state))

/**
 * A single is no pattern of notes: it is seen by looking along the lines. So its boards are open, with at least so many empty
 * cells, and what takes the other places away can be seen on them.
 */
const OPEN = 40
const isSingle = (id: TechniqueId): boolean => id.includes('single')
/** Every single of a position, with the unit or the cell in which it is seen. */
function singlesOf({ grid, cand }: LogicState): Step[] {
  const single = (technique: TechniqueId, cell: number, digit: number, units: number[]): Step => ({ technique, place: [{ cell, digit }], drop: [], cells: [cell], digits: [digit], units })
  const hidden = shape.units.flatMap((unit, u) => Array.from({ length: shape.n }, (_, i) => i + 1).flatMap(digit => {
    const places = unit.filter(cell => cand[cell]! & bit(digit))
    return places.length === 1 ? [single(u < 2 * shape.n ? 'hidden-single-line' : 'hidden-single-box', places[0]!, digit, [u])] : []
  }))
  return [...hidden, ...Array.from(cand.keys()).filter(cell => !grid[cell] && digitsOf(cand[cell]!).length === 1).map(cell => single('naked-single', cell, digitsOf(cand[cell]!)[0]!, unitsOf(shape, cell)))]
}
/** How clear a single is, from the digits on the board alone; the less the better. Null where it is no good lesson. */
function costOfSingle(grid: ArrayLike<number>, step: Step): number | null {
  const state = stateOf(shape, grid), { cell, digit } = step.place[0]!, unit = shape.units[step.units[0]!]!, empty = unit.filter(other => !grid[other])
  if (Array.from(grid).filter(value => !value).length < OPEN || empty.length < 5 || !singlesOf(state).some(({ technique, cells }) => technique === step.technique && cells[0] === cell)) return null
  // Nobody shall find it by an easier single, nor another cell of this unit that is solved too: the lesson marks the unit and asks for its cell.
  if (step.technique !== 'hidden-single-box' && fillable(state, step.technique === 'naked-single' ? 'line' : 'box').has(cell)) return null
  if ([...fillable(state, 'cell')].some(other => other !== cell && unit.includes(other))) return null
  if (step.technique === 'naked-single') {
    // Its row, its column and its box each take some of the other digits away, and the fewer of them do it twice, the clearer.
    const seen = step.units.map(u => new Set(shape.units[u]!.map(other => grid[other]!).filter(Boolean)).size)
    return Math.min(...seen) < 3 ? null : seen.reduce((sum, size) => sum + size, 0)
  }
  // The digits that keep the other cells free. Three or four of them make a clear picture.
  const against = new Set(empty.filter(other => other !== cell).flatMap(other => shape.peers[other]!.filter(peer => grid[peer] === digit)))
  return against.size < 3 ? null : 10 * Math.abs(against.size - 4) + empty.length
}

const [mode = '', seed = '1', which = ''] = process.argv.slice(2)
fs.mkdirSync(dir, { recursive: true })
if (mode === 'write') {
  const all = new Map<TechniqueId, Find[]>()
  for (const file of fs.readdirSync(dir)) for (const f of JSON.parse(fs.readFileSync(`${dir}/${file}`, 'utf8')) as Find[]) all.set(f.id, [...(all.get(f.id) ?? []), f])
  const out = LADDER.map(({ id }) => {
    const seen = new Set<string>()
    let finds = all.get(id) ?? []
    if (isSingle(id)) finds = finds.flatMap(f => { const { grid } = decode(f.grid)!, cost = costOfSingle(grid, f.step); return cost === null ? [] : [{ ...f, cand: pack(stateOf(shape, grid).cand), cost }] })
    // Four boards; of the singles each shows another digit in another place.
    const marksOf = (f: Find) => [f.givens, ...(isSingle(id) ? [`digit ${f.step.digits[0]}`, `unit ${f.step.units[0]}`] : [])]
    const best = finds.sort((a, b) => a.cost - b.cost).filter(f => { const marks = marksOf(f), fresh = !marks.some(mark => seen.has(mark)); if (fresh) marks.forEach(mark => seen.add(mark)); return fresh }).slice(0, 4)
    if (best.length < 4) console.log('too few', id, best.length)
    return { id, positions: best.map(({ givens, grid, cand, step }) => ({ givens, grid, cand, step })) }
  })
  fs.writeFileSync('src/data/lessons.json', JSON.stringify({ version: 1, lessons: out }))
  console.log('lessons', out.length, 'bytes', fs.statSync('src/data/lessons.json').size)
} else {
  const until = performance.now() + Number(mode || 40) * 1000
  const best = new Map<TechniqueId, Find[]>()
  let boards = 0
  while (performance.now() < until) {
    const random = rng(`lesson-${seed}-${boards++}`)
    const full = fill(shape, random)
    const givens = dig(shape, full, random, random.int(2) ? 'turn' : 'left-right', 0)
    const state = stateOf(shape, givens)
    if (which) {
      // Only singles are written, so the notes are always those of the rules.
      for (let singles = singlesOf(state); singles.length && state.grid.filter(value => !value).length >= OPEN; singles = singlesOf(state)) {
        for (const step of singles) {
          const worth = costOfSingle(state.grid, step), list = best.get(step.technique) ?? []
          if (worth === null || step.place.some(mark => full[mark.cell] !== mark.digit)) continue
          const rest = list.filter(f => f.givens !== encode(givens) || f.cost < worth)
          best.set(step.technique, [...rest, { id: step.technique, givens: encode(givens), grid: encode(state.grid), cand: pack(state.cand), step, cost: worth }].sort((a, b) => a.cost - b.cost).slice(0, 4 * KEEP))
        }
        apply(state, singles[random.int(singles.length)]!)
      }
      continue
    }
    while (!isSolved(state)) {
      const rung = LADDER.find(r => r.find(state))
      if (!rung) break
      const step = rung.find(state)!
      const find: Find = { id: rung.id, givens: encode(givens), grid: encode(state.grid), cand: pack(state.cand), step, cost: cost(state, step) }
      const list = best.get(rung.id) ?? []
      if (list.length < KEEP || find.cost < list.at(-1)!.cost) {
        if (step.drop.every(m => full[m.cell] !== m.digit && state.cand[m.cell]! & bit(m.digit)) && step.place.every(m => full[m.cell] === m.digit) && !others(state, rung).length) {
          const rest = list.filter(f => f.givens !== find.givens || f.cost < find.cost)
          best.set(rung.id, [...rest, find].sort((a, b) => a.cost - b.cost).slice(0, KEEP))
        } else console.log('refused', rung.id, encode(givens))
      }
      apply(state, step)
    }
  }
  fs.writeFileSync(`${dir}/${seed}.json`, JSON.stringify([...best.values()].flat()))
  console.log('seed', seed, 'boards', boards, LADDER.map(r => `${r.id}:${best.get(r.id)?.length ?? 0}`).filter(t => !t.endsWith(`:${KEEP}`)).join(' '))
}
