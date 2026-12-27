/** The lesson that stands under the needle, by its number from 0. It is remembered as long as the tab is open, and where the browser keeps nothing, as long as the page is. */
const KEY = 'ag-sudoku:lesson'
let kept: number | null = null

export function lastLesson(): number | null {
  try { const text = sessionStorage.getItem(KEY); if (text !== null) kept = Number(text) } catch { /* storage is off */ }
  return kept
}
export function keepLesson(at: number): void {
  kept = at
  try { sessionStorage.setItem(KEY, String(at)) } catch { /* storage is off */ }
}
