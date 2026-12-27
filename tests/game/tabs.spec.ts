/**
 * Several tabs of one browser, each with a page as the app has it: it shows one board, saves after every act and again when it is
 * left, and opens the board anew when it hears that another tab has changed it. The news may come late, and the clock of the
 * computer jumps. The player acts in one tab at a time and always sees what he acts on.
 */
import { describe, expect, it } from 'vitest'
import { SHAPES, type ShapeKey } from '../../src/engine/shape.ts'
import { dig } from '../../src/engine/dig.ts'
import { rng, type Rng } from '../../src/engine/rng.ts'
import { fill } from '../../src/engine/solver.ts'
import { erase, isStarted, newGame, note, redo, undo, write, type Board, type Game } from '../../src/game/game.ts'
import { pack, unpack } from '../../src/game/save.ts'
import { openStore, type Shelf } from '../../src/game/store.ts'

function boardOf(key: ShapeKey, seed: string): Board {
  const shape = SHAPES[key], random = rng(seed), solution = fill(shape, random)
  return { stage: '1-1', shape, givens: dig(shape, solution, random, 'turn', Math.round(shape.size * 0.42)), solution }
}
/** Few cells and digits, so that the same position comes up again and again. */
function act(game: Game, random: Rng): Game {
  const cells = [...game.givens.keys()].filter(cell => !game.givens[cell]).slice(0, 3), cell = cells[random.int(3)]!, luck = random.int(10)
  return luck < 3 ? write(game, [cell], 1 + random.int(2)) : luck < 4 ? note(game, [cell], 1, 'corner') : luck < 5 ? erase(game, [cell]) : luck < 8 ? undo(game) : redo(game)
}

/** The computer: what its browser holds, and its clock. */
function openComputer(board: Board) {
  const map = new Map<string, string>(), shelf: Shelf = { getItem: key => map.get(key) ?? null, setItem: (key, value) => { map.set(key, value) }, removeItem: key => { map.delete(key) } }
  const computer = { time: 1_800_000_000_000, tabs: [] as ReturnType<typeof openTab>[], stands: () => openStore(() => shelf).games().find(copy => copy.stage === board.stage)?.state }
  function openTab() {
    const store = openStore(() => shelf)
    let game = newGame(board), elapsed = 0
    function load(): void {
      const copy = store.open(board.stage)
      game = copy ? unpack(copy.state, board)! : newGame(board)
      elapsed = copy?.elapsed ?? 0
    }
    load()
    const told = () => { for (const other of computer.tabs) if (other !== tab) other.news = true }
    const save = () => store.saveGame({ stage: board.stage, state: pack(game), elapsed, at: computer.time })
    const tab = {
      news: false,
      get state() { return isStarted(game) ? pack(game) : undefined },
      /** Another tab has changed something: the app looks at all boards, and the page opens its own. */
      hear(): void { if (!tab.news) return; tab.news = false; store.games(); load() },
      act(random: Rng): void {
        const next = act(game, random)
        if (next === game) return
        game = next
        elapsed += random.int(5_000)
        expect(save()?.state).toBe(tab.state) // every act counts
        told()
      },
      /** The page is left: the browser says so twice. Nothing has been done since the last act. */
      leave(random: Rng): void {
        const before = computer.stands()
        elapsed += random.int(5_000)
        for (let i = 0; i < 2; i++) if (isStarted(game)) expect(save()?.state).toBe(before)
      },
      begin(): void { store.clearGame(board.stage); game = newGame(board); elapsed = 0; told() },
      /** The finished board stays on the screen while the page is left and seen again. Then the player opens it once more. */
      finish(): number {
        const { record } = store.finish({ stage: board.stage, elapsed, clean: true }, computer.time)
        expect(save()).toBeNull()
        load()
        told()
        return record.plays
      },
    }
    computer.tabs.push(tab)
    return tab
  }
  return { computer, openTab }
}

describe.each<ShapeKey>(['9', '15'])('several tabs with one board, %s', key => {
  it('every act counts, and a page that was left behind does no harm, whatever the clock says', () => {
    const board = boardOf(key, `tabs-${key}`), random = rng(`tabs-${key}`)
    for (let round = 0; round < 25; round++) {
      const { computer, openTab } = openComputer(board)
      openTab(); openTab(); openTab()
      let stands: string | undefined, plays = 0
      for (let i = 0; i < 120; i++) {
        computer.time += random() < 0.1 ? (random.int(3) - 1) * random.int(86_400_000) : random.int(60_000)
        const at = random.int(3), tab = computer.tabs[at]!, luck = random()
        if (luck < 0.62) { tab.hear(); tab.act(random); if (tab.state || stands) stands = tab.state }
        else if (luck < 0.9) tab.leave(random)
        else if (luck < 0.94) { tab.hear(); tab.begin(); stands = undefined }
        else if (luck < 0.97) { tab.hear(); if (tab.state) { expect(tab.finish()).toBe(++plays); stands = undefined } }
        else { computer.tabs.splice(at, 1); openTab() } // closed and opened again
        expect(computer.stands()).toBe(stands)
      }
    }
  })
})
