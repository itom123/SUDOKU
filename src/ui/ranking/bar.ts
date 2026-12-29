/** What a row of the ranking measures: its own height, and the length of its bar. */

/** The usual height of a row, in pixels of the page. */
export const ROW = 72
/** Near the usual one, and so high that the list ends after a whole row: no name is cut by its edge. It ends on a pixel of the screen. */
export function rowHeight(room: number, dpr: number): number {
  const rows = Math.round(room / ROW)
  return rows < 2 ? ROW : Math.floor(room * dpr / rows + 0.01) / dpr
}
/** How long the bar of a player is: the share of his score in that of the first one. */
export const shareOf = (score: number, first: number): number => (first > 0 ? Math.min(1, Math.max(0, score / first)) : 0)
