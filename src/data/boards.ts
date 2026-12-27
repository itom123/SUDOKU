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
