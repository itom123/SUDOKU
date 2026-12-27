/**
 * The way of a finished run to the server. It is written down in this browser first, under the player it belongs to, and
 * stays until the server has answered: at most 50 runs, the oldest goes first. It is tried again at the start of the game,
 * when the connection comes back, when the page is seen again and after signing in.
 *
 *   const result = await sendRun({ stage, elapsed, run })
 *   null              it waits, or nobody is signed in: the runs of a guest stay on the device (device.ts)
 *   result.line       it does not count, and this line says why
 *   result.score      what the server makes of it, with result.rank and result.best
 *   result.late       the day of the board was over: it counts for the player, but in no ranking
 *
 * main.ts calls startOutbox() once. Whoever comes first, the ranking page or a finished board, does it as well.
 */
import { ref, watch, type Ref } from 'vue'
import { hasBegun, isOpen } from '../../data/days.ts'
import { dayOf, placeOf } from '../../game/campaign.ts'
import { packRun, type Run } from '../../game/run.ts'
import type { Shelf } from '../../game/store.ts'
import { t } from '../../i18n/index.ts'
import { rankingApi, type RankingApi, type RunAnswer, type RunRequest, type Why } from '../../net/ranking.ts'
import { readRunRequest } from '../../../worker/src/ranking-wire.ts'
import { isStage } from '../../../worker/src/wire.ts'
import { session } from '../app/session.ts'
import { toast } from '../app/toast.ts'
import { dayInWords } from '../level/days.ts'
import { emptyDevice, keepOnDevice } from './device.ts'
import { heardRank } from './standing.ts'
import { followLeaving, keepView, viewOf } from './view.ts'

export interface FinishedRun { stage: string; elapsed: number; run: Run }
export type RunResult = (RunAnswer & { line?: undefined; why?: undefined }) | { line: string; why: Why; score?: undefined; rank?: undefined; best?: undefined }

export const MOST = 50
const ROOT = 'ag-sudoku:runs:'
const FIRST_PAUSE = 30_000, LONGEST_PAUSE = 600_000

/** The world around an outbox. Tests bring their own. */
export interface OutboxWorld {
  shelf?: () => Shelf | null
  api?: Pick<RankingApi, 'send'>
  /** Whose runs these are; null for a guest. */
  player: () => string | null
  /** A run that nobody waits for any more does not count, and this is why. */
  say?: (line: string) => void
  /** The server has taken a run. `shown`: its finished board still stands there, and shows what the server says. */
  counted?: (stage: string, answer: RunAnswer, shown: boolean) => void
}
export interface Outbox {
  /** Runs that still wait to be sent. */
  waiting: Ref<number>
  send(finished: FinishedRun): Promise<RunResult | null>
  /** Sends what waits, one after the other, until all is sent or the server does not answer. Whoever calls while it runs waits for its end. */
  flush(): Promise<void>
  /** Looks again: another tab has sent something, or somebody else plays here. */
  look(): void
  /** Forgets the runs of a player who has signed out. */
  clear(player: string): void
}

/** By its id the server knows a run that it already has. packRun writes it in front of the point. */
const idOf = ({ run }: { run: string }): string => run.split('.', 1)[0]!
function lineOf(why: Why, stage: string): string {
  // The board of a day is closed only until its day begins. When it has begun by the clock of this device, one of the two clocks is wrong, and it is not that of the server.
  if (why === 'closed' && hasBegun(dayOf(stage)?.date ?? '')) return t('rank.fault.clock')
  return t(why === 'fast' || why === 'long' || why === 'closed' || why === 'taken' ? `rank.fault.${why}` : 'rank.fault.log')
}
/**
 * What is said of a run whose day was over, when no finished board says it any more: that a run which was finished in time has waited too
 * long. Whoever has played a board of the archive knows that its day is over, and hears nothing. `finish`: when he finished it first.
 */
export function lineOfLate(stage: string, finish = NaN): string {
  const date = dayOf(stage)?.date ?? ''
  return isOpen(date, finish) ? t('rank.late', { day: dayInWords(date) }) : ''
}

export function createOutbox({ shelf = () => localStorage, api = rankingApi, player, say = () => {}, counted = () => {} }: OutboxWorld): Outbox {
  /** What the browser does not take is kept until the page closes. */
  const loose = new Map<string, RunRequest[]>()
  function read(who: string): RunRequest[] {
    try {
      const list: unknown = loose.get(who) ?? JSON.parse(shelf()?.getItem(ROOT + who) ?? '[]')
      return Array.isArray(list) ? list.map(readRunRequest).filter(run => run !== null) : []
    } catch { return [] }
  }
  function write(who: string, list: RunRequest[]): void {
    try {
      const place = shelf()!
      if (list.length) place.setItem(ROOT + who, JSON.stringify(list)); else place.removeItem(ROOT + who)
      loose.delete(who)
    } catch { loose.set(who, list) }
    look()
  }
  const waiting = ref(0)
  function look(): void { const who = player(); waiting.value = who === null ? 0 : read(who).length }
  look()

  /** Finished boards that still show their score and wait for the answer. */
  const listeners = new Map<string, (result: RunResult | null) => void>()
  function tell(id: string, result: RunResult | null): void {
    const listener = listeners.get(id)
    listeners.delete(id)
    if (listener) listener(result)
    else if (result?.line) say(result.line)
  }

  let flying: Promise<void> | null = null, again = false, failures = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  function flush(): Promise<void> {
    again = true
    return flying ??= fly()
  }
  async function fly(): Promise<void> {
    clearTimeout(timer)
    try { while (again) { again = false; await round() } } finally {
      flying = null
      for (const id of [...listeners.keys()]) tell(id, null)
    }
  }
  async function round(): Promise<void> {
    const who = player(), tried = new Set<string>()
    if (who === null) return
    let stuck = 0
    for (;;) {
      const next = read(who).find(run => !tried.has(idOf(run)))
      if (!next) break
      const id = idOf(next)
      tried.add(id)
      const answer = await api.send({ ...next, player: who })
      if (player() !== who) return // somebody else plays here now; the run stays with its own player
      const done = answer.ok || answer.code === 'already_sent' || answer.code === 'not_counted'
      if (done) write(who, read(who).filter(run => idOf(run) !== id)) // others may have come in meanwhile
      if (answer.ok) { counted(next.stage, answer.value, listeners.has(id)); tell(id, answer.value) }
      else if (answer.code === 'already_sent') tell(id, null)
      else if (answer.code === 'not_counted') tell(id, { why: answer.why, line: lineOf(answer.why, next.stage) })
      else if (answer.code === 'signed_out') return // the next sign-in calls again
      // One run that the server stumbles over does not hold up the others; two of them mean that it is unwell.
      else if (answer.code !== 'server_error' || ++stuck > 1) break
    }
    if (read(who).length) timer = setTimeout(() => void flush(), Math.min(LONGEST_PAUSE, FIRST_PAUSE * 2 ** failures++))
    else failures = 0
  }

  return {
    waiting, look, flush,
    async send({ stage, elapsed, run }) {
      const who = player()
      if (who === null) return null
      // The same number as in the record of this finish, so that the server knows that both speak of one.
      const text = packRun(run), finished: RunRequest = { stage, elapsed: Math.max(0, Math.round(elapsed)), run: text }, id = idOf(finished)
      write(who, [...read(who).filter(other => idOf(other) !== id), finished].slice(-MOST))
      listeners.get(id)?.(null) // handed over twice: only the last one hears the answer
      const result = new Promise<RunResult | null>(resolve => listeners.set(id, resolve))
      void flush()
      return result
    },
    clear(who) { loose.delete(who); try { shelf()?.removeItem(ROOT + who) } catch { /* storage is off */ } look() },
  }
}

const say = (line: string): void => { if (line) toast(line, { ms: 6000 }) }
const own = createOutbox({
  player: () => session.player?.id ?? null, say,
  counted(stage, { rank, late }, shown) {
    const view = viewOf(stage)
    if (rank && placeOf(stage)) heardRank(rank.after)
    // The finished board shows this rank, and leads to the ranking in which it is one.
    if (rank && shown && view) keepView(view)
    if (late && !shown) say(lineOfLate(stage, session.records.get(stage)?.first))
  },
})
export const waiting = own.waiting
export const sendWaiting = own.flush

let begun = false
export function startOutbox(): void {
  if (begun) return
  begun = true
  followLeaving()
  const go = () => { if (waiting.value) void own.flush() }
  window.addEventListener('online', go)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) go() })
  window.addEventListener('storage', event => { if (event.key === null || event.key.startsWith(ROOT)) own.look() })
  watch(() => [session.player?.id ?? null, session.sync === 'signed-out'] as const, ([who, over], [before]) => {
    if (who !== before) {
      rankingApi.forget()
      // Signing out takes the account's data out of this browser; signing in takes those of the guest.
      if (before !== null && who === null) own.clear(before)
      if (who !== null) emptyDevice()
      own.look()
    }
    if (who !== null && !over) go()
  })
  // A guest has deleted his data.
  watch(() => session.records.size, size => { if (!size && !session.player) emptyDevice() })
  go()
}

/** Call it once for each finished board of the campaign or of a day, with the clock as it stood at the last digit. */
export function sendRun(finished: FinishedRun): Promise<RunResult | null> {
  if (!isStage(finished.stage)) return Promise.resolve(null)
  startOutbox()
  if (session.player) return own.send(finished)
  return keepOnDevice(finished).then(() => null, () => null)
}
