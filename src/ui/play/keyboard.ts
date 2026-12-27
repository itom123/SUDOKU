/** The keyboard on the game page, after docs/DESIGN.md, Input. The board itself moves its cursor; everything else comes here. */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { symbol } from '../../engine/codec.ts'
import { unitsOf } from '../../engine/shape.ts'
import { PEN_KEYS, commandOf, letterOf, type Command } from '../../game/input.ts'
import { t } from '../../i18n/index.ts'
import { missingInWords, unitInWords, whereInWords } from './speech.ts'
import type { Table } from './table.ts'
import type { Say } from './voice.ts'

export type Reading = 'where' | 'missing' | 'row' | 'column' | 'box'
export interface Page {
  table: Table
  say: Say
  /** Says it and shows it: a key that changes nothing on the board must not seem dead. */
  tell: Say
  /** Single letters are commands. */
  letters: () => boolean
  /** Something else has the keyboard: a sheet, the finished board. */
  busy: () => boolean
  /** Before anything is done with a key. */
  wake: () => void
  /** A pen was taken up or laid down. */
  penned: () => void
  /** A sign or an erasure has met nothing but givens. */
  refused: () => void
  /** Closes what lies over the tools; false when there was nothing. */
  close: () => boolean
  toggle: () => void
  list: () => void
  view: () => void
  focus: () => void
}

/** The cell that is spoken of: the last chosen one, or where the cursor was. */
export const cellOf = ({ hand }: Table): number => hand.value.cells.at(-1) ?? hand.value.cursor
export function readAloud(table: Table, what: Reading): string {
  const game = table.game.value, cell = cellOf(table), [row, column, box] = unitsOf(game.shape, cell)
  return what === 'where' ? whereInWords(game, table.view.value, cell, table.tells.value) : what === 'missing' ? missingInWords(game, cell) : unitInWords(game, { row, column, box }[what])
}
/** A digit was taken into the hand or let go. */
export const heldInWords = (table: Table, before: number): string => { const { armed } = table.hand.value; return t(armed ? 'say.locked' : 'say.unlocked', { sign: symbol(armed || before) }) }

/** The cell with the focus of the browser; null when it is elsewhere. */
function focused(): number | null {
  const cell = document.activeElement?.closest<HTMLElement>('.board-cell')?.dataset.cell
  return cell === undefined ? null : Number(cell)
}

export function useKeyboard(page: Page) {
  const { table, say, tell } = page, { hand, game } = table
  /**
   * The last thing the player did was a key: moving over the board with the arrows never writes, and what has the focus
   * shows it. Before the first key, and after a press of a finger or the mouse, it does not.
   */
  const keyed = ref(false)

  /** What is typed goes into the cell that has the focus, chosen or not. Only where there is none a digit is taken into the hand. */
  function choose(): void { const cell = hand.value.cells.length || hand.value.armed ? null : focused(); if (cell !== null) table.touch([cell], 'one', true) }
  function obey(command: Command): void {
    switch (command.do) {
      case 'nothing': return
      case 'hint': table.askHint(); return
      case 'check': table.askCheck(); return
      case 'view': page.view(); return
      case 'where': case 'missing': case 'row': case 'column': case 'box': tell(readAloud(table, command.do)); return
      // The digit under the cursor stays in the hand; the same key lets it go
      case 'only': { const digit = hand.value.armed || game.value.digits[cellOf(table)]!; if (digit) { table.lock(digit); say(heldInWords(table, digit)) } return }
      case 'sign': choose(); if (!table.sign(command.value, command.once)) page.refused(); return
      case 'pen': case 'turn': table.command(command); page.penned(); return
      case 'empty': if (!game.value.digits.includes(0)) { tell(t('say.noEmpty')); return } break
      case 'erase': choose(); if (!table.erase()) page.refused(); return
      case 'undo': if (!table.steps.value.past) tell(t('say.nothing')); break
      case 'redo': if (!table.steps.value.future) tell(t('say.nothingAgain')); break
    }
    table.command(command)
    if (command.do === 'move' || command.do === 'empty') page.focus()
  }
  function down(event: KeyboardEvent): void {
    const { target } = event, on = (selector: string) => target instanceof Element && target.closest(selector) !== null
    if (event.defaultPrevented || page.busy() || document.querySelector('dialog[open]') || on('input, textarea, select, [contenteditable]')) return
    if ((event.key === ' ' || event.key === 'Enter') && on('a, button')) return
    const command = commandOf(event, game.value.shape.n, page.letters())
    if (!command) return
    event.preventDefault()
    page.wake()
    if (command.do === 'out') { if (!page.close()) table.out() }
    else if (command.do === 'pause') page.toggle()
    else if (command.do === 'keys') page.list()
    else if (!table.paused.value) obey(command)
  }
  function up(event: KeyboardEvent): void { if (hand.value.held && PEN_KEYS[letterOf(event)]) table.release() }

  const byKey = () => { keyed.value = true }, byPointer = () => { keyed.value = false; page.wake() }, away = () => { if (hand.value.held) table.release() }
  onMounted(() => { addEventListener('keydown', byKey, true); addEventListener('pointerdown', byPointer, true); addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('blur', away) })
  onBeforeUnmount(() => { removeEventListener('keydown', byKey, true); removeEventListener('pointerdown', byPointer, true); removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', away) })
  return { keyed }
}
