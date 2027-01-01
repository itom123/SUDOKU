/** How the others see the player in the ranking: whether at all, and under which name. The settings and the question after the sign-in both go this way. */
import { watch } from 'vue'
import { dateHere } from '../../game/records.ts'
import type { Key } from '../../i18n/index.ts'
import { rankingApi, type Appearance, type Ranking, type RankingAnswer, type RankingRefusal } from '../../net/ranking.ts'
import { session } from '../app/session.ts'

/** `seen`: the name that the others read, or '' where they read only our word for a player without one. The server never shows the name for signing in. */
export interface Face extends Appearance { seen: string }
export const faceIn = ({ mine, rows }: Ranking): Face => ({ ...mine, seen: mine.name ?? rows.find(row => row.me)?.name ?? '' })
/** He stands in the ranking, and nobody can tell him from the others without a name. */
export const isNameless = ({ shown, seen }: Face): boolean => shown && !seen

const ROOT = 'ag-sudoku:named:'
/** This player needs no question. It is written down here, so that the server is not asked again at each visit. */
export function isNamed(player: string): boolean { try { return localStorage.getItem(ROOT + player) !== null } catch { return false } }
function keep(player: string, named: boolean): void {
  try { if (named) localStorage.setItem(ROOT + player, '1'); else localStorage.removeItem(ROOT + player) } catch { /* storage is off */ }
}
// Signing out takes the account's data out of this browser.
watch(() => session.player?.id, (_, before) => { if (before) keep(before, false) })

export async function askFace(player: string): Promise<RankingAnswer<Face>> {
  const answer = await rankingApi.ranking('all', dateHere(Date.now()))
  if (!answer.ok) return answer
  const value = faceIn(answer.value)
  if (session.player?.id === player) keep(player, value.shown && Boolean(value.seen))
  return { ok: true, value }
}
/** `player`: whose appearance it is. In another tab somebody else may have signed in meanwhile. */
export async function showAs(as: Appearance, player: string | undefined): Promise<RankingAnswer<true>> {
  const answer = await rankingApi.show({ ...as, ...(player !== undefined && { player }) })
  if (answer.ok && player !== undefined && session.player?.id === player) keep(player, as.shown && as.name !== null)
  return answer
}
export const wordsFor = (code: RankingRefusal): Key => (code === 'signed_out' || code === 'slow_down' ? `refused.${code}` : code === 'offline' ? 'set.offline' : 'refused.server_error')
