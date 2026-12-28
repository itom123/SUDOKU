/**
 * What the page knows of the ranking. It outlives the page, so that everything stands at once when the player comes back, and
 * the last answer stays in sight while the next one is asked for or cannot be had.
 */
import { ref, shallowReactive, watch } from 'vue'
import { dayAfter } from '../../game/records.ts'
import { rankingApi, type PlayerCard, type Ranking, type RankingRefusal } from '../../net/ranking.ts'
import { session } from '../app/session.ts'
import { today } from '../level/days.ts'
import { pageStands } from '../motion/transition.ts'
import { heardRank } from './standing.ts'
import { dateIn, type View } from './view.ts'

/** `at`: when it came, ms epoch. */
export interface Heard { value: Ranking; at: number }
export const heard = shallowReactive<Partial<Record<View, Heard>>>({})
export const cards = shallowReactive(new Map<string, PlayerCard>())
/** Why the last question had no answer. */
export const trouble = ref<RankingRefusal | null>(null)

export function forgetAll(): void {
  for (const view of Object.keys(heard) as View[]) delete heard[view]
  cards.clear()
  trouble.value = null
  rankingApi.forget()
}
watch(() => session.player?.id, forgetAll)
// At midnight the ranking of today becomes that of yesterday, and nobody has played the new boards yet.
watch(today, (now, before) => {
  const last = heard.day
  delete heard.day
  if (last && dayAfter(before) === now) heard.yesterday = last; else delete heard.yesterday
})

export async function ask(view: View): Promise<void> {
  const who = session.player?.id, date = dateIn(view)
  if (!who) return
  const answer = await rankingApi.ranking(view === 'yesterday' ? 'day' : view, date)
  // An answer that is quicker than the edge of its page is put there when that has passed.
  await pageStands()
  if (session.player?.id !== who || dateIn(view) !== date) return
  trouble.value = answer.ok ? null : answer.code
  if (!answer.ok) return
  heard[view] = { value: answer.value, at: Date.now() }
  if (view !== 'all') return
  const mine = answer.value.rows.find(row => row.me)
  heardRank(mine?.boards ? mine.rank : null)
}
export async function askCard(id: string): Promise<RankingRefusal | null> {
  const who = session.player?.id, answer = await rankingApi.player(id)
  if (session.player?.id !== who) return null
  if (answer.ok) cards.set(id, answer.value)
  else if (answer.code === 'not_found') {
    // Whoever has left is gone from this page too, at once.
    cards.delete(id)
    if (heard.all) heard.all = { ...heard.all, value: { ...heard.all.value, rows: heard.all.value.rows.filter(row => row.id !== id) } }
  }
  return answer.ok ? null : answer.code
}
