/**
 * What the page knows of the ranking. It outlives the page, so that everything stands at once when the player comes back, and
 * the last answer stays in sight while the next one is asked for or cannot be had.
 */
import { ref, shallowReactive, watch } from 'vue'
import { rankingApi, type PlayerCard, type Ranking, type RankingRefusal, type Span } from '../../net/ranking.ts'
import { session } from '../app/session.ts'
import { today } from '../level/days.ts'
import { heardRank } from './standing.ts'

/** `at`: when it came, ms epoch. */
export interface Heard { value: Ranking; at: number }
export const heard = shallowReactive<Partial<Record<Span, Heard>>>({})
export const cards = shallowReactive(new Map<string, PlayerCard>())
/** Why the last question had no answer. */
export const trouble = ref<RankingRefusal | null>(null)

export function forgetAll(): void {
  for (const span of Object.keys(heard) as Span[]) delete heard[span]
  cards.clear()
  trouble.value = null
  rankingApi.forget()
}
watch(() => session.player?.id, forgetAll)
// At midnight there is another board, and nobody has played it yet.
watch(today, () => { delete heard.day })

export async function ask(span: Span): Promise<void> {
  const who = session.player?.id, day = today.value
  if (!who) return
  const answer = await rankingApi.ranking(span, day)
  if (session.player?.id !== who || today.value !== day) return
  trouble.value = answer.ok ? null : answer.code
  if (!answer.ok) return
  heard[span] = { value: answer.value, at: Date.now() }
  if (span !== 'all') return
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
