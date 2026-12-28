/**
 * Keeps the progress in this browser and the progress in the account the same.
 *
 * The store holds what the player has. Beside it sync keeps notes: what the server had when it last answered. All that
 * differs from the notes is sent, so nothing has to be marked as changed, and a request that got lost is simply made
 * again. A board carries the `rev` it grew from; when another device was faster, the server refuses it and the player
 * chooses between the two copies.
 */
import { dateHere } from '../game/records.ts'
import { readSkill, type Skill } from '../game/skill.ts'
import { isStage, isState, LIMITS, readSettings, type LoginRequest, type Player, type SavedGame, type SentGame, type Settings, type StageRecord, type SyncAnswer, type SyncRequest } from '../../worker/src/wire.ts'
import { api as server, KEEPALIVE, zoneHere, type Api, type Refusal } from './api.ts'

/** `saved`: the account has everything. `offline`: kept here and sent later. `signed-out`: the session is over, the player has to sign in again. */
export type SyncState = 'guest' | 'saved' | 'saving' | 'offline' | 'signed-out'
/** A board in progress in this browser. */
export interface Copy { stage: string; state: string; elapsed: number; at: number }
/** Two copies of one board that grew apart. */
export interface Conflict { stage: string; here: Copy; other: Copy }

/** What sync needs from the store. Every call takes effect at once, and the store keeps the result in this browser. */
export interface SyncStore {
  /** Whose progress this is; null for a guest. */
  player(): Player | null
  /**
   * From now on the progress belongs to this player, or to a guest. With `keep` it stays as it is, else it is dropped and the
   * store is empty. `waits`: it is that of somebody else, whose account has not got all of it. Then it is not dropped: it
   * waits in this browser, out of sight, until he signs in here again.
   */
  handOver(player: Player | null, keep: boolean, waits?: boolean): void
  records(): Iterable<StageRecord>
  /** Boards in progress. One that was finished or cleared is simply missing. */
  games(): Iterable<Copy>
  /** With the time of the last change by the player; null when he never made one. */
  settings(): Settings | null
  /** Merges records that came from the server into those that are here. */
  takeRecords(records: StageRecord[]): void
  /** Puts the server's copy in the place of the one here; null takes the board away. */
  takeGame(stage: string, copy: Copy | null): void
  /**
   * Settings from another device. The store keeps the newer ones, by `at`. It may join what must not get lost, such as the
   * lessons that were done; if that changes anything, `at` is the present time, and the result is sent.
   */
  takeSettings(settings: Settings): void
  /**
   * A text that sync remembers between visits. Keep it in the same entry as the boards, so that both are lost or found
   * together: a board that the notes know and the store does not is taken for finished or cleared.
   */
  notes(): string | null
  keepNotes(text: string): void
  /** Whether the offer of today, as this browser has shown it, counts this board as one that he had left. */
  countsAsLeft?(stage: string): boolean
}

/**
 * What the sync hears of the browser around the game. `hidden`: the page is left. `visible`: it is seen again. `here`: it was in
 * sight all the time, and the player is at it again. `online`: the connection is back.
 */
export type PageEvent = 'hidden' | 'visible' | 'here' | 'online'
export type Page = (then: (event: PageEvent) => void) => () => void
/** After so long without a sign of him the player may come from another device. In less time nothing gets from there to the server and to us. */
const PAUSE = 5_000
const browserPage: Page = then => {
  let last = Date.now()
  const seen = () => { last = Date.now(); then(document.visibilityState === 'hidden' ? 'hidden' : 'visible') }, online = () => then('online')
  const sign = () => {
    const now = Date.now()
    if (Math.abs(now - last) > PAUSE) setTimeout(then, 50, 'here') // what the player does with it is drawn first
    last = now
  }
  // All of them on the window. visibilitychange comes there last, and by then a board that is left has written down its clock.
  const all: readonly (readonly [type: string, hear: () => void, first?: true])[] =
    [['visibilitychange', seen], ['focus', seen], ['online', online], ['pointermove', sign, true], ['pointerdown', sign, true], ['keydown', sign, true]]
  for (const [type, hear, first] of all) window.addEventListener(type, hear, first)
  return () => { for (const [type, hear, first] of all) window.removeEventListener(type, hear, first) }
}

export interface SyncOptions {
  store: SyncStore
  onState?: (state: SyncState) => void
  /** All open conflicts, whenever something in them has changed. The player may go on playing while one is open. */
  onConflicts?: (conflicts: Conflict[]) => void
  api?: Api
  page?: Page
}

export interface Sync {
  /** Call it once, when the store is ready. */
  start(): Promise<void>
  /** Call it after every change in the store that the player made. */
  changed(): void
  /** Sends now what is left. True when the account has everything. */
  flush(): Promise<boolean>
  /** Whether something here is not in the account of the player yet. Signing out would lose it. */
  isBehind(): boolean
  /** Null when it worked. What a guest has here is merged into the account. */
  signIn(request: LoginRequest): Promise<Refusal | null>
  /**
   * Sends what is left, ends the session and empties the store. `unsaved`: something here is not in the account yet, and
   * nothing was done; ask the player, then call it with `anyway`. Any other code: the server could not be told, so the player is still signed in.
   * `wanted` is asked right before the server is told, because the last saves can take their time: `called-off` when the player has changed his mind.
   */
  signOut(anyway?: boolean, wanted?: () => boolean): Promise<Refusal | 'unsaved' | 'called-off' | null>
  /** Deletes the player's progress on the server and here. */
  erase(): Promise<Refusal | null>
  /** `here` keeps the copy in this browser, `other` takes the one from the server. */
  choose(stage: string, which: 'here' | 'other'): void
  /** What the server has said of this player's skill in its answer to the run of a board. `sent`: when the run went out. */
  hear(player: string, stage: string, skill: Skill | null, sent?: number): void
  /** For good. Answers that are still on their way change nothing any more, and another sync can take over from the notes. */
  stop(): void
}

/** MOMENT: several events tell of one return to the page, one right after the other. They ask once. */
const SOON = 2_000, BEAT = 60_000, MOMENT = 300
/** After a failure: 5 s, 10 s, 20 s and so on up to 5 minutes. */
const patience = (failures: number): number => Math.min(5_000 * 2 ** (failures - 1), 300_000) * (0.75 + Math.random() / 2)

/** What the server has of one board. `print` stands for the packed game and is empty when there is none. */
interface Known {
  rev: number
  print: string
  elapsed: number
  /** Prints of copies that were sent and not answered yet. The server may have them. */
  sent?: string[]
  /** When the board was found missing here. */
  gone?: number
}
/** `settings`: the print of what the store has held since the server and this browser last agreed, and the server's time. */
interface Notes {
  player: string
  cursor: number
  records: { [stage: string]: string }
  games: { [stage: string]: Known }
  settings: { print: string; at: number }
  told?: Told
}
/** What the server has made of all that it had: null when that was nothing. `day`: when it said so. `since`: boards that it has got after that. */
interface Told { skill: Skill | null; day: string; since: string[] }
const blank = (player: string): Notes => ({ player, cursor: 0, records: {}, games: {}, settings: { print: '', at: -1 } })

/** What the notes say of the player's skill, the day on which the server said so, and whether a finished board is counted in it. There are none of a guest. */
export function toldIn(notes: string | null): { skill: Skill | null; day: string; has(stage: string): boolean } {
  try {
    const { records, told } = JSON.parse(notes ?? '{}') as Partial<Notes>, counted = new Set(Object.keys(records ?? {}))
    for (const stage of told?.since ?? []) counted.delete(stage)
    return { skill: readSkill(told?.skill), day: String(told?.day ?? ''), has: stage => counted.has(stage) }
  } catch { return { skill: null, day: '', has: () => false } }
}

/** 53 bits that stand for a text (cyrb53). Enough to tell the copies of one board apart. */
export function printOf(text: string | null): string {
  if (text === null) return ''
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 2654435761)
    b = Math.imul(b ^ text.charCodeAt(i), 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (b & 2097151) + (a >>> 0)).toString(36)
}
const markOf = ({ first, best, clean, plays, hints }: StageRecord): string => `${first} ${best} ${Number(clean)} ${plays} ${hints ?? ''}`
/** The server takes whole numbers from 0 only. */
const whole = (value: number): number => Math.min(Math.max(0, Math.round(value) || 0), Number.MAX_SAFE_INTEGER)
const bytes = (value: unknown): number => new Blob([JSON.stringify(value)]).size

export function createSync({ store, onState = () => {}, onConflicts = () => {}, api = server, page = browserPage }: SyncOptions): Sync {
  let notes = blank('')
  /** The server's copies that wait for the player's choice. */
  const open = new Map<string, SavedGame>()
  /** `asked`: when the last request went out. `spoke`: when the last answer came in that told the skill. `begun`: the last day on which there was an answer. */
  let failures = 0, over = false, stopped = false, asked = 0, spoke = 0, begun = ''
  let state: SyncState | null = null, told = ''
  let timer: ReturnType<typeof setTimeout> | undefined, beat: ReturnType<typeof setInterval> | undefined, leave = () => {}
  let again = false, flying: Promise<void> | null = null

  /** Whether there is anybody to send for. */
  const active = (): boolean => !stopped && !over && store.player() !== null

  // What is here and not there

  const gamesHere = () => new Map(Array.from(store.games(), game => [game.stage, game]))
  /** Prints are asked for after every move, so a board that has not changed keeps its own. */
  const prints = new Map<string, [state: string, print: string]>()
  function printHere(game: Copy | undefined): string {
    if (!game) return ''
    const kept = prints.get(game.stage)
    if (kept?.[0] === game.state) return kept[1]
    const print = printOf(game.state)
    prints.set(game.stage, [game.state, print])
    return print
  }
  /** From now on the board here counts as grown from this copy of the server. */
  function learn({ stage, rev, state: packed, elapsed }: SavedGame): void {
    open.delete(stage)
    notes.games[stage] = { rev, print: printOf(packed), elapsed }
  }
  function take(copy: SavedGame): void {
    learn(copy)
    const { stage, state: packed, elapsed, at } = copy
    store.takeGame(stage, packed === null ? null : { stage, state: packed, elapsed, at })
  }

  /** Everything that differs from the notes. `pace`: 0 only a clock has gone on, 1 there is a move, 2 a board was finished or cleared. */
  function pending(): { records: StageRecord[]; games: SentGame[]; settings: Settings | null; pace: 0 | 1 | 2 } {
    let pace: 0 | 1 | 2 = 0
    const records = Array.from(store.records(), ({ stage, first, best, clean, plays, hints }: StageRecord) => ({ stage, first: whole(first), best: whole(best), clean, plays: whole(plays), ...(hints !== undefined && { hints: whole(hints) }) }))
      .filter(record => isStage(record.stage) && notes.records[record.stage] !== markOf(record))
    if (records.length) pace = 2

    const games: SentGame[] = [], here = gamesHere()
    for (const copy of [...open.values()]) if (!here.has(copy.stage)) learn(copy) // finished or cleared before the player chose
    for (const stage of new Set([...here.keys(), ...Object.keys(notes.games)])) {
      const game = here.get(stage), known = notes.games[stage]
      if (open.has(stage) || (!game && !known?.print) || (game && !(isStage(stage) && isState(game.state)))) continue
      if (!game) known!.gone ??= Date.now(); else delete known?.gone
      const copy: SentGame = game
        ? { stage, state: game.state, elapsed: whole(game.elapsed), at: whole(game.at), base: known?.rev ?? 0 }
        : { stage, state: null, elapsed: known!.elapsed, at: known!.gone!, base: known!.rev }
      const moved = printHere(game) !== (known?.print ?? '')
      if (!moved && copy.elapsed === known?.elapsed) continue
      if (moved) pace = game && pace < 2 ? 1 : 2
      games.push(copy)
    }
    games.sort((a, b) => b.at - a.at)

    // A change that was made after the server's settings had been seen is newer than they are, whatever the clock says.
    const mine = store.settings(), changed = mine !== null && printOf(JSON.stringify(mine.value)) !== notes.settings.print
    const settings = changed ? readSettings({ value: mine.value, at: Math.max(whole(mine.at), notes.settings.at + 1) }) : null
    if (settings && !pace) pace = 1
    return { records, games, settings, pace }
  }

  /**
   * One request with as much as fits, the boards with the latest moves first. `rest`: there is more.
   *
   * With the first request of his day the server writes down which rung he is offered on it. This browser may have offered him one
   * already, hours ago and without a network. A board that he had left the evening before spoke against him then, and for the server it
   * does so until it hears that he went on with it today. So that board waits for the next request, and both offer the same.
   */
  function pack(player: Player, leaving: boolean): { request: SyncRequest; rest: boolean } {
    const all = pending(), most = leaving ? KEEPALIVE : LIMITS.body, today = dateHere(Date.now()), isFirst = !leaving && notes.told?.day !== today
    const waits = new Set(isFirst && begun !== today ? all.games.filter(({ stage, at }) => store.countsAsLeft?.(stage) && dateHere(at) === today).map(({ stage }) => stage) : [])
    const [records, games] = [all.records, all.games].map(list => list.filter(({ stage }) => !waits.has(stage))) as [StageRecord[], SentGame[]]
    const request: SyncRequest = {
      since: notes.cursor, player: player.id, zone: zoneHere(), records: records.slice(0, LIMITS.records), games: [], ...(all.settings && { settings: all.settings }),
      // Once on each of his days: a board that he has left counts from the day after on. Nobody hears the answer to the last request of a page.
      ...(isFirst && { skill: true as const }),
    }
    let size = bytes(request)
    for (const game of games) {
      size += bytes(game) + 1
      if (size > most || request.games.length === LIMITS.games) break
      request.games.push(game)
    }
    return { request, rest: waits.size > 0 || (request.records.length + request.games.length > 0 && (request.records.length < records.length || request.games.length < games.length)) }
  }

  // One exchange with the server

  /** Sends once and takes in the answer. True: there is more to send at once. */
  async function exchange(leaving = false): Promise<boolean | Refusal> {
    const player = store.player()!, before = notes, { request, rest } = pack(player, leaving)
    for (const { stage, state: sent } of request.games) {
      const known = (notes.games[stage] ??= { rev: 0, print: '', elapsed: 0 })
      known.sent = [...(known.sent ?? []), printOf(sent)].slice(-8)
    }
    keep()
    asked = Date.now()
    const answer = await api.sync(request, leaving)
    // The answer is nobody's when the player has signed out meanwhile, or another tab goes on. The same player with new notes is no exception: it leaves out what is older.
    if (stopped || notes !== before || store.player()?.id !== player.id) return false
    if (!answer.ok) return answer.code
    begun = dateHere(asked)
    // The server knows less than it has told us, or holds an older copy of a board than ours grew from: it went back to a backup. Compare everything.
    const bases = new Map(request.games.map(game => [game.stage, game.base]))
    if (answer.value.cursor < request.since || answer.value.conflicts.some(copy => copy.rev < bases.get(copy.stage)!)) { notes = blank(player.id); keep(); return true }
    const rebased = absorb(request, answer.value)
    keep()
    return rest || rebased
  }

  const tell = (skill: unknown): void => { notes.told = { skill: readSkill(skill), day: dateHere(Date.now()), since: [] } }
  /** Takes an answer in. Answers may come late, twice or in the wrong order. True: a board was refused only because we did not know its new rev. */
  function absorb(request: SyncRequest, answer: SyncAnswer): boolean {
    const news = request.records.map(record => record.stage).filter(stage => !Object.hasOwn(notes.records, stage))
    for (const record of [...request.records, ...answer.records]) notes.records[record.stage] = markOf(record)
    if (answer.records.length) store.takeRecords(answer.records)
    // Without a skill the answer has none that is new. That to the run of a finished board will have one, if it comes.
    if (answer.skill !== undefined && answer.cursor >= notes.cursor) { tell(answer.skill); spoke = Date.now() }
    else notes.told?.since.push(...news)
    const noteOf = ({ value, at }: Settings) => ({ print: printOf(JSON.stringify(value)), at })
    const sent = request.settings && noteOf(request.settings), theirs = answer.settings && noteOf(answer.settings)
    notes.settings = theirs ?? sent ?? notes.settings
    // Our own settings come back too. The store has them, or newer ones already.
    if (theirs && !(sent?.print === theirs.print && sent.at === theirs.at)) {
      const before = store.settings()
      store.takeSettings(answer.settings!)
      const taken = store.settings()
      // The store may have written them in its own way, with a new setting or without an old one. That is no change by the player.
      if (taken?.at === theirs.at && before?.at !== theirs.at) notes.settings = noteOf(taken)
    }
    const here = gamesHere(), copies = [...answer.games, ...answer.conflicts], told = new Set(copies.map(copy => copy.stage))
    for (const copy of copies) settle(copy, here.get(copy.stage))
    // Of a board that the answer does not speak of, the server had the same copy already, under a rev that we may have missed.
    for (const { stage, state: sent, elapsed } of request.games) if (!told.has(stage)) Object.assign(notes.games[stage]!, { print: printOf(sent), elapsed })
    notes.cursor = Math.max(notes.cursor, answer.cursor)
    const left = new Set(pending().games.map(game => game.stage))
    return answer.conflicts.some(copy => left.has(copy.stage))
  }

  /** The server has this copy of a board. What becomes of the one here? */
  function settle(copy: SavedGame, here: Copy | undefined): void {
    const known = notes.games[copy.stage], mine = printHere(here), theirs = printOf(copy.state)
    if (known && copy.rev <= known.rev) return
    if (mine === theirs) (here && here.elapsed < copy.elapsed ? take : learn)(copy) // the same board: the longer time counts
    // The one here has grown from this copy: it was sent from here, or it is the one we knew, and only its clock has gone on elsewhere
    else if (known?.sent?.includes(theirs) || (theirs && theirs === known?.print)) learn(copy)
    else if (mine === (known?.print ?? '')) take(copy) // nothing has happened here
    else if (!here || copy.state === null) (copy.at > (here?.at ?? known?.gone ?? Date.now()) ? take : learn)(copy) // finished or cleared on one side: the later act counts
    else open.set(copy.stage, copy)
  }

  // When to send

  /** Sends until nothing is left, one request at a time. While it runs, another call only asks for one more round. */
  function run(): Promise<void> {
    again = true
    return flying ??= Promise.resolve().then(async () => {
      rest()
      try {
        while (again && active()) {
          again = false
          report()
          again = ended(await exchange()) || again
        }
      } catch { ended('server_error') } finally { flying = null; again = false; report() }
    })
  }
  /** Notes how an exchange ended. True: there is more to send at once. */
  function ended(more: boolean | Refusal): boolean {
    if (more === 'signed_out') { over = true; rest() }
    else if (typeof more === 'string') wait(patience(++failures))
    else {
      failures = 0
      if (!active() || !pending().pace) rest()
      else if (timer === undefined) wait(SOON)
      return more
    }
    again = false
    return false
  }
  function wait(time: number): void {
    rest()
    if (active()) timer = setTimeout(() => { timer = undefined; void run() }, time)
  }
  function rest(): void {
    clearTimeout(timer)
    timer = undefined
  }

  function changed(): void {
    if (!active()) return
    const { pace } = pending()
    if (pace && !failures) wait(pace === 2 ? 0 : SOON) // after a failure the next try is planned already
    report()
  }
  /** The page may never come back: whatever is left goes now, beside a request that may still be on its way. */
  function leaving(): void {
    if (isEmpty(pending())) return
    exchange(true).catch((): Refusal => 'server_error').then(more => {
      // When that other request was faster, the server has refused the clock. It goes once more now, and not with the next beat.
      if (ended(more) || (more === false && !isEmpty(pending()))) wait(0)
      report()
    })
  }
  function onPage(event: PageEvent): void {
    if (!active()) return
    if (event === 'hidden') leaving()
    // After a failure the next try is planned already, and only a return to the page is a reason not to wait for it.
    else if (event === 'online' || (failures ? event === 'visible' : Math.abs(Date.now() - asked) > MOMENT)) { failures = 0; void run() }
  }

  // What the interface hears

  function report(): void {
    if (stopped) return
    const now: SyncState = !store.player() ? 'guest' : over ? 'signed-out' : failures ? 'offline' : pending().pace ? 'saving' : 'saved'
    if (now !== state) onState(state = now)
    const here = gamesHere()
    const list = [...open.values()].flatMap(({ stage, state: packed, elapsed, at }) => (here.has(stage) && packed !== null ? [{ stage, here: here.get(stage)!, other: { stage, state: packed, elapsed, at } }] : []))
    const text = list.map(({ stage, here: mine, other }) => `${stage} ${printHere(mine)} ${printOf(other.state)}`).join()
    if (text !== told) { told = text; onConflicts(list) }
  }

  // The account

  /** Most exchanges bring nothing new, and then the store has nothing to write. */
  function keep(): void { const text = JSON.stringify(notes); if (text !== store.notes()) store.keepNotes(text) }
  /** The notes of the last visit, if they are of this player and the store still has what they speak of: a record never vanishes. */
  function recall(player: Player): Notes {
    try {
      const kept = JSON.parse(store.notes() ?? 'null') as Notes | null, stages = new Set(Array.from(store.records(), record => record.stage))
      if (kept?.player === player.id && Number.isSafeInteger(kept.cursor) && Object.values(kept.games).every(known => known.rev >= 0) && kept.settings.at >= -1
        && Object.keys(kept.records).every(stage => stages.has(stage)) && (!kept.told || Array.isArray(kept.told.since))) return kept
    } catch { /* damaged: everything is compared again */ }
    return blank(player.id)
  }
  function admit(player: Player): Promise<void> {
    const before = store.player(), same = !before || before.id === player.id
    // Somebody else signs in where a session has ended. More than a clock may wait for the one before. But the same name with
    // another id is an account that was erased and begun anew, and nothing of the old one may come back.
    store.handOver(player, same, !same && before.username !== player.username && (open.size > 0 || pending().pace > 0))
    notes = recall(player)
    open.clear()
    failures = 0
    over = false
    return run()
  }
  function dismiss(): void {
    rest()
    open.clear()
    notes = blank('')
    failures = 0
    over = false
    store.handOver(null, false)
    report()
  }
  async function flush(): Promise<boolean> {
    if (!store.player()) return true
    if (active()) await run()
    return !isBehind()
  }
  const isBehind = (): boolean => open.size > 0 || !isEmpty(pending())
  const isEmpty = ({ records, games, settings }: ReturnType<typeof pending>): boolean => !records.length && !games.length && !settings

  return {
    async start() {
      leave = page(onPage)
      beat = setInterval(() => { if (!failures && active() && pending().games.length) void run() }, BEAT)
      const player = store.player()
      if (player) return admit(player)
      report()
      // A session without its progress: the page was closed in the middle of the sign-in.
      const answer = await api.me()
      if (answer.ok && answer.value && !stopped && !store.player()) await admit(answer.value)
    },
    changed,
    flush,
    isBehind,
    async signIn(request) {
      const answer = await api.login(request)
      if (!answer.ok) return answer.code
      void admit(answer.value)
      return null
    },
    async signOut(anyway = false, wanted = () => true) {
      if (!store.player()) return null
      if (!(await flush()) && !anyway) return 'unsaved'
      if (!wanted()) return 'called-off'
      const answer = await api.logout()
      if (!answer.ok) return answer.code
      dismiss()
      return null
    },
    async erase() {
      const player = store.player()
      if (!player) return null
      const answer = await api.erase(player.id)
      if (!answer.ok) return answer.code
      dismiss()
      return null
    },
    choose(stage, which) {
      const copy = open.get(stage)
      if (!copy) return
      ;(which === 'other' ? take : learn)(copy)
      keep()
      void run()
    },
    hear(player, stage, skill, sent = Date.now()) {
      if (stopped || notes.player !== player) return
      // The first answer of a day to us says which rung he is offered on it. A run that went out before that, as one that has waited over
      // night does, may have been judged earlier, and its answer would put another rung in its place. Nothing is lost: the record of the
      // board goes with our own requests.
      if (notes.told?.day !== dateHere(Date.now()) || sent < spoke) return
      // The run may be there before its record is. Then the board counts, and its record is still to be sent.
      if (Array.from(store.records()).some(record => record.stage === stage)) notes.records[stage] ??= ''
      tell(skill)
      keep()
    },
    stop() { stopped = true; rest(); clearInterval(beat); leave() },
  }
}
