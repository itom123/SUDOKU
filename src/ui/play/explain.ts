import { symbol } from '../../engine/codec.ts'
import type { Shape } from '../../engine/shape.ts'
import type { Step, TechniqueId } from '../../engine/logic/types.ts'
import { t, type Key } from '../../i18n/index.ts'

/** The three sentences of a hint: where to look, what is there, what follows. */
export interface Explained { where: string; see: string; follow: string }

type Where = 'unit' | 'digit' | 'two' | 'rectangle' | 'start'
const SAYS: Record<TechniqueId, readonly [Where, string]> = {
  'hidden-single-box': ['unit', 'hidden-single'], 'hidden-single-line': ['unit', 'hidden-single'], 'naked-single': ['start', 'naked-single'],
  'pointing': ['unit', 'pointing'], 'claiming': ['unit', 'claiming'],
  'naked-pair': ['unit', 'naked'], 'naked-triple': ['unit', 'naked'], 'naked-quad': ['unit', 'naked'],
  'hidden-pair': ['unit', 'hidden'], 'hidden-triple': ['unit', 'hidden'], 'hidden-quad': ['unit', 'hidden'],
  'x-wing': ['digit', 'fish'], 'swordfish': ['digit', 'fish'], 'jellyfish': ['digit', 'fish'],
  'finned-x-wing': ['digit', 'finned'], 'finned-swordfish': ['digit', 'finned'], 'finned-jellyfish': ['digit', 'finned'],
  'skyscraper': ['digit', 'pairs'], 'two-string-kite': ['digit', 'pairs'], 'turbot-fish': ['digit', 'pairs'], 'empty-rectangle': ['digit', 'empty-rectangle'],
  'xy-wing': ['two', 'xy-wing'], 'xyz-wing': ['two', 'xyz-wing'], 'w-wing': ['two', 'w-wing'],
  'unique-rectangle-1': ['rectangle', 'rectangle-1'], 'unique-rectangle-2': ['rectangle', 'rectangle-2'], 'unique-rectangle-3': ['rectangle', 'rectangle-3'], 'unique-rectangle-4': ['rectangle', 'rectangle-4'],
  'bug': ['two', 'bug'], 'simple-colouring': ['digit', 'colouring'], 'x-chain': ['digit', 'chain'], 'xy-chain': ['two', 'chain'], 'als-xz': ['unit', 'als-xz'],
  'aic': ['start', 'chain'], 'grouped-aic': ['start', 'chain'], 'forcing-chain': ['start', 'forcing'],
}
const list = (digits: readonly number[]): string => {
  const signs = [...new Set(digits)].sort((a, b) => a - b).map(symbol)
  return signs.length < 2 ? signs.join('') : signs.slice(0, -1).join(t('list.comma')) + t('list.and') + signs.at(-1)
}
export function unitInWords(shape: Shape, unit: number): string {
  const kind = unit < shape.n ? 'row' : unit < 2 * shape.n ? 'col' : 'box'
  return t(`unit.${kind}`, { n: unit % shape.n + 1 })
}
export const cellInWords = (shape: Shape, cell: number): string => t('unit.cell', { row: shape.rowOf[cell]! + 1, col: shape.colOf[cell]! + 1 })
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

/** `bare`: the player plays without notes, so the last sentence speaks of the cells and not of notes in them. */
export function explain(step: Step, shape: Shape, bare = false): Explained {
  const [where, see] = SAYS[step.technique]
  const cell = cellInWords(shape, step.place[0]?.cell ?? step.cells[0]!)
  const values = {
    unit: step.units.length ? unitInWords(shape, step.units[0]!) : '', unit2: step.units.length > 1 ? unitInWords(shape, step.units[1]!) : '',
    d: symbol(step.digits[0] ?? step.place[0]?.digit ?? 0), digits: list(where === 'rectangle' ? step.digits.slice(0, 2) : step.digits), cell, Cell: capital(cell),
    falls: list(step.drop.map(m => m.digit)), n: step.drop.length,
  }
  return {
    where: t(`where.${where}` as Key, values),
    see: t(`see.${see}` as Key, values),
    follow: step.place.length ? t('follow.place', { ...values, d: symbol(step.place[0]!.digit) })
      : bare ? t('follow.bare', { ...values, n: new Set(step.drop.map(m => m.cell)).size }) : t('follow.drop', values),
  }
}
