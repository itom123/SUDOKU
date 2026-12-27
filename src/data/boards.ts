import type { ShapeKey } from '../engine/shape.ts'
import type { Symmetry } from '../engine/dig.ts'
import type { TechniqueId } from '../engine/logic/types.ts'
import campaign from './boards/campaign.json' with { type: 'json' }

export interface BoardFile { givens: string; symmetry: Symmetry; rating: number; tier: number; effort: number; techniques: Partial<Record<TechniqueId, number>> }
export interface StageFile extends BoardFile { id: string }
export interface LevelFile { level: number; shape: ShapeKey; stages: StageFile[] }

/** The 144 boards. tools/generate.ts writes the file, tools/verify-boards.ts proves it. */
export const LEVELS = campaign.levels as unknown as LevelFile[]
export const STAGES: readonly (StageFile & { level: number; stage: number; shape: ShapeKey })[] =
  LEVELS.flatMap(l => l.stages.map((s, i) => ({ ...s, level: l.level, stage: i + 1, shape: l.shape })))
export const stageOf = (id: string) => STAGES.find(s => s.id === id)

// The old boards of the days, one for each, until the pages take those of days.ts. All that follows goes then, and with it boards/daily.json.

/** Seven lists, Monday to Sunday, of 53 boards. Weeks count from Monday 21 December 2026. */
const FIRST = Date.UTC(2026, 11, 21), DAY = 86_400_000
let days: Promise<BoardFile[][]> | undefined
/** The board of a day, given as YYYY-MM-DD; null before the first day. The file is loaded when it is first needed. */
export async function dailyBoard(date: string): Promise<BoardFile | null> {
  const n = Math.round((Date.parse(`${date}T00:00:00Z`) - FIRST) / DAY)
  if (!(n >= 0)) return null
  days ??= import('./boards/daily.json').then(m => m.default.days as unknown as BoardFile[][])
  return (await days)[n % 7]![Math.floor(n / 7) % 53]!
}
export const FIRST_DAY = '2026-12-21'
