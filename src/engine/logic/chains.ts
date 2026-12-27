/**
 * Chains. Every elimination here is read the same way: were candidate z true, the links would lead back to "z is false".
 * The nodes on the way, without z, are the chain that a player sees: one of its two ends is true.
 */
import { unitsOf } from '../shape.ts'
import { fallsOf, graphOf, has, linksAlong, stepOf, unique, unitOfLink, type Graph, type LinkKind } from './links.ts'
import type { Finder, LogicState, Mark, Node, TechniqueId } from './types.ts'

const markOf = ({ cells, digits }: Graph, p: number): Mark => ({ cell: cells[p]![0]!, digit: digits[p]! })

/** The candidates that see every one of the nodes. */
function fallWithAll(graph: Graph, nodes: readonly number[]): Mark[] {
  const out: Mark[] = []
  for (let z = 0; z < graph.count; z++)
    if (graph.single[z] && nodes.every(p => has(graph.weak, graph.words, p, z))) out.push(markOf(graph, z))
  return out
}

/** The nodes of a path for a drawing. Groups that cross in a cell and are joined by a strong link show it once, in the first. */
function nodesOf({ cells, digits }: Graph, path: readonly number[], strong: boolean): Node[] {
  return path.map((p, i) => {
    const afterStrong = i > 0 && (i % 2 === 1) === strong && digits[path[i - 1]!] === digits[p]
    return { cells: cells[p]!.filter(cell => !(afterStrong && cells[path[i - 1]!]!.includes(cell))), digit: digits[p]! }
  })
}

/** What follows from "z is true": for a node that fell the node that made it fall, for a true node the one whose fall did it. */
interface Wave { fell: Int16Array; rose: Int16Array }

/** Spreads "z is true", breadth first. `stop` is asked at every true node, with the number of strong links on the way to it. */
function spread({ count, linked, words, weak, strong }: Graph, z: number, stop: (p: number, turns: number) => boolean): Wave {
  const fell = new Int16Array(count).fill(-1), rose = new Int16Array(linked).fill(-1)
  if (z < linked) rose[z] = z
  let front = [z]
  for (let turns = 0; front.length; turns++) {
    const next: number[] = []
    for (const p of front) {
      if (stop(p, turns)) return { fell, rose }
      for (let w = 0; w < words; w++) for (let m = weak[p * words + w]!; m; m &= m - 1) {
        const q = w * 32 + 31 - Math.clz32(m & -m)
        if (fell[q]! >= 0) continue
        fell[q] = p
        if (q >= linked || q === z) continue
        for (let at = q * 4; at < q * 4 + 4 && strong[at]! >= 0; at++) {
          const s = strong[at]!
          if (rose[s]! >= 0) continue
          rose[s] = q
          next.push(s)
        }
      }
    }
    front = next
  }
  return { fell, rose }
}

/** The way back to z from a true node: true, fallen, true, fallen. Empty when it starts at z itself. */
function trace({ fell, rose }: Wave, z: number, from: number): number[] {
  const path: number[] = []
  for (let p = from; p !== z; p = fell[rose[p]!]!) path.push(p, rose[p]!)
  return path
}

/** The shortest chain that removes something, with at least `least` strong links. */
function shortest(graph: Graph, least: number): number[] | null {
  const falls = fallsOf(graph)
  let best: number[] | null = null
  for (let z = 0; z < graph.count; z++) {
    if (!graph.single[z] || !has(falls, graph.words, z, z)) continue
    const most = best ? best.length / 2 - 1 : Infinity
    let end = -1
    const wave = spread(graph, z, (p, turns) => {
      if (turns > most) return true
      if (turns >= least && has(graph.weak, graph.words, p, z)) end = p
      return end >= 0
    })
    if (end < 0) continue
    const path = trace(wave, z, end).reverse()
    // A chain that comes back to one of its nodes hides a shorter one, and that has a simpler name.
    if (new Set(path).size === path.length) best = path
  }
  return best
}

const chain = (technique: TechniqueId, kind: LinkKind, least: number): Finder => state => {
  const graph = graphOf(state, kind), path = graph && shortest(graph, least)
  if (!path) return null
  const start = path[0]!, end = path.at(-1)!
  const nodes = nodesOf(graph, path, true), links = linksAlong(nodes)
  const drop = fallWithAll(graph, [start, end])
  if (has(graph.weak, graph.words, start, end)) {
    // A closed loop: of the two nodes at each weak link one is true.
    links.push({ from: nodes.at(-1)!, to: nodes[0]!, strong: false })
    for (let i = 1; i + 1 < path.length; i += 2) drop.push(...fallWithAll(graph, [path[i]!, path[i + 1]!]))
  }
  return stepOf(state, technique, {
    drop, cells: unique(nodes.flatMap(node => node.cells)), digits: unique(nodes.map(node => node.digit)), links,
    units: links.map(link => unitOfLink(state, link)).filter(unit => unit >= 0).slice(0, 1),
  })
}

/** One digit, five links or more: the short ones are the skyscraper, the kite and the turbot fish. */
export const xChain = chain('x-chain', 'digit', 3)
/** Cells with two candidates, four or more: three are an XY-wing. */
export const xyChain = chain('xy-chain', 'cell', 4)
/** Any digits, with links in cells and in units. */
export const aic = chain('aic', 'all', 2)
/** The same, and the places of a digit where a box and a line cross can stand as one node. */
export const groupedAic = chain('grouped-aic', 'group', 2)

/** All candidates of a cell, or all places of a digit in a unit: one of them is true. */
interface Choice { nodes: number[]; unit: number }

function choicesOf({ shape }: LogicState, { count, single, cells, digits }: Graph): Choice[] {
  const { n, size, boxOf } = shape
  const inCell: Choice[] = Array.from({ length: size }, (_, cell) => ({ nodes: [], unit: 2 * n + boxOf[cell]! }))
  const inUnit: Choice[] = Array.from({ length: 3 * n * n }, (_, i) => ({ nodes: [], unit: i % (3 * n) }))
  for (let p = 0; p < count; p++) if (single[p]) {
    const cell = cells[p]![0]!
    inCell[cell]!.nodes.push(p)
    for (const unit of unitsOf(shape, cell)) inUnit[(digits[p]! - 1) * 3 * n + unit]!.nodes.push(p)
  }
  return [...inCell, ...inUnit].filter(choice => choice.nodes.length > 1)
}

/** For each candidate the choices that make it fall whatever is chosen. */
function proofsOf(state: LogicState, graph: Graph): Choice[][] {
  const { count, words } = graph, falls = fallsOf(graph)
  const proofs: Choice[][] = Array.from({ length: count }, () => [])
  for (const choice of choicesOf(state, graph)) for (let w = 0; w < words; w++) {
    let all = -1
    for (const p of choice.nodes) all &= falls[p * words + w]!
    for (; all; all &= all - 1) proofs[w * 32 + 31 - Math.clz32(all & -all)]!.push(choice)
  }
  return proofs
}

/**
 * Whatever is chosen in a cell, or as the place of a digit in a unit, the links lead to "z is false". Read backwards it is
 * a contradiction: were z true, the cell or the unit would have nothing left. (A single candidate that makes another one
 * both true and false is a chain, and found before.) The case with the fewest links is taken.
 * cells: the starts, one cell with all its candidates or all places of the digit in the unit. units: that unit, or the box
 * of the one cell. links: branch after branch, each from its start to the first candidate that goes.
 */
export const forcingChain: Finder = state => {
  const graph = graphOf(state, 'group')
  if (!graph) return null
  const { count, single, cells, digits } = graph, proofs = proofsOf(state, graph)

  let best: { z: number; choice: Choice; wave: Wave } | null = null, fewest = Infinity
  for (let z = 0; z < count; z++) {
    if (!single[z] || !proofs[z]!.length) continue
    // The wave runs from z to the choices; a branch that alone has too many links ends it early.
    const links = new Int16Array(count)
    const wave = spread(graph, z, (p, turns) => (links[p] = 2 * turns + 1) >= fewest)
    for (const choice of proofs[z]!) {
      if (choice.nodes.some(p => wave.fell[p]! < 0)) continue
      const total = choice.nodes.reduce((sum, p) => sum + links[wave.fell[p]!]!, 0)
      if (total < fewest) { best = { z, choice, wave }; fewest = total }
    }
  }
  if (!best) return null

  const { z, choice, wave } = best
  const branches = choice.nodes.map(p => [p, ...trace(wave, z, wave.fell[p]!)])
  return stepOf(state, 'forcing-chain', {
    drop: fallWithAll(graph, branches.map(branch => branch.at(-1)!)),
    cells: unique(choice.nodes.map(p => cells[p]![0]!)), digits: unique(choice.nodes.map(p => digits[p]!)), units: [choice.unit],
    links: branches.flatMap(branch => linksAlong(nodesOf(graph, [...branch, z], false), false)),
  })
}
