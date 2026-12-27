/** How the board answers an act: the highest thing that has happened sounds, is felt and moves. The words are in speech.ts. */
import { unitKind } from '../../engine/shape.ts'
import type { Settings } from '../app/session.ts'
import { cellsWith, sparing, sweepsOf } from './news.ts'
import { buzz, sound } from './sound.ts'
import type { Act, Result } from './table.ts'

export interface Stage { glitch(cells: number[], stepMs: number): Promise<void> }

export function answerer(settings: () => Readonly<Settings>, board: () => Stage | null) {
  const moves = sparing()
  return {
    act({ by, news, game, tells }: Act): void {
      if (by === 'undo' || by === 'redo' || by === 'back' || by === 'again') return
      const { came: [first], went: [gone], units, digits: [whole], noted, unnoted } = news, { shape } = game, clash = tells && news.clash !== null, barred = tells && news.barred.length > 0
      if (settings().sound) {
        if (clash || barred) sound.clash()
        else if (whole) sound.all(whole)
        else if (units.length) for (const kind of new Set(units.map(unit => unitKind(shape, unit)))) sound[kind]()
        else if (first) sound.digit(first.digit)
        else if (gone) sound.erase(gone.digit)
        else if (noted || unnoted) sound.note(32 - Math.clz32(noted || unnoted))
      }
      if (barred && settings().touch) buzz('clash')
      if (!first) return
      if (settings().touch) buzz(clash ? 'clash' : whole ? 'all' : units.length ? 'unit' : 'digit')
      if (clash) return
      if (whole) { if (moves()) void board()?.glitch(cellsWith(game, whole), 0); return }
      for (const unit of units) if (moves()) for (const { cells, step } of sweepsOf(shape, unit, first.cell)) void board()?.glitch([...cells], step)
    },
    end({ game, last }: Result): void {
      if (settings().sound) { sound.digit(game.digits[last]!); sound.board(game.shape, game.digits, 420) }
      if (settings().touch) buzz('board')
    },
  }
}
