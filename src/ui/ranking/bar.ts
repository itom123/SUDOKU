/** What the ranking measures: how high its parts are, and how full the digits of a rank stand. */

/** The usual height of a row, and of the only one in a ranking where nobody else stands, in pixels of the page. */
export const ROW = 50, LONE = 72
/** No row is lower than a thumb, and none so high that it takes the place of the first player. */
const LEAST = 44, MOST = 62
/** `lead`: the first player. `next`: the second and the third, who stand beside each other; on a wide window they stand beside the first and are as high. */
export interface Heights { lead: number; next: number; row: number }
/** What part of the head belongs to the first player where the next two stand under him. */
const FIRST = 0.57
/**
 * The first three have up to 0.45 of the room. The others share the rest in whole rows near the usual height, so that no name is cut by the lower
 * edge. All of it ends on pixels of the screen.
 */
export function heightsFor(room: number, { dpr, wide }: { dpr: number; wide: boolean }): Heights {
  const pixels = (high: number) => Math.floor(high * dpr + 0.01) / dpr
  const head = pixels(Math.min(0.45 * room, wide ? Math.min(240, Math.max(160, 0.3 * room)) : Math.min(340, Math.max(260, 0.36 * room))))
  const lead = wide ? head : pixels(FIRST * head), next = wide ? head : pixels(head - lead), rest = room - (wide ? lead : lead + next)
  let rows = Math.round(rest / ROW)
  if (rows > 1 && rest / rows < LEAST) rows--
  if (rows < 1 || rest < LEAST) return { lead, next, row: ROW }
  // What the whole rows leave over goes to the head, or a strip of one more would stand at the edge.
  const row = pixels(Math.min(MOST, rest / rows)), over = pixels(rest - rows * row)
  return { lead: lead + over, next: wide ? next + over : next, row }
}
/** How full the digits of a player are: the share of his score in that of the first one. */
export const shareOf = (score: number, first: number): number => (first > 0 ? Math.min(1, Math.max(0, score / first)) : 0)
