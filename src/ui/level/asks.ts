import { STAGES } from '../../data/boards.ts'
import type { TechniqueId } from '../../engine/logic/types.ts'

/** Every technique with the level that asks for it first, in the order in which the campaign brings them. */
const FIRST = new Map<TechniqueId, number>()
for (const { level, techniques } of STAGES) for (const id of Object.keys(techniques) as TechniqueId[]) if (!FIRST.has(id)) FIRST.set(id, level)

/** What a level asks for: the techniques that no level before it needed. A level that brings none shows the last ones it draws on. */
export function asksFor(level: number): TechniqueId[] {
  const used = new Set(STAGES.filter(s => s.level === level).flatMap(s => Object.keys(s.techniques) as TechniqueId[]))
  const all = [...FIRST.keys()].filter(id => used.has(id)), fresh = all.filter(id => FIRST.get(id) === level)
  return fresh.length ? fresh : all.slice(-4)
}
