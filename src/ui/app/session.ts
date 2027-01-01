/**
 * The session: who plays, what is done, what is under way, and the settings. One reactive object for all pages.
 *
 *   import { session, stateOf, loadGame, saveGame, finishGame } from '../app/session.ts'
 *
 * Read `session.…` in templates and computeds; it follows every change, also those that another tab or device has made.
 * Never write to it: the functions below do that. Everything is read from this browser before the app is mounted, so a
 * page can use it in its setup without waiting. All of it works offline and without an account.
 */
import { computed, reactive, ref, shallowRef } from 'vue'
import { stageOf } from '../../data/boards.ts'
import { encode } from '../../engine/codec.ts'
import { openLevels, playNext, stageStates, type StageState } from '../../game/campaign.ts'
import { archiveOf, fitFactor, fitOn, isNoteOf, isRung, noteOf, offerFor, readNote, withoutOpen, type Archive, type Fitting, type Offer } from '../../game/daily.ts'
import type { Policy } from '../../game/game.ts'
import { totalsOf, type Finished as Finish, type StageRecord, type Totals } from '../../game/records.ts'
import { splitRun } from '../../game/run.ts'
import { peek } from '../../game/save.ts'
import { MODES, type Mode } from '../../game/score.ts'
import type { Skill } from '../../game/skill.ts'
import { isOurs, nameOf, openStore, type Copy, type Shelf } from '../../game/store.ts'
import { api as server, type Api, type LoginRequest, type Player, type Refusal } from '../../net/api.ts'
import { onSkill } from '../../net/ranking.ts'
import { createSync, toldIn, type Conflict, type Page, type Sync, type SyncState } from '../../net/sync.ts'
import { today as todayHere } from '../level/days.ts'

/** What the dial, a level and the calendar show of a board. */
export type { StageState } from '../../game/campaign.ts'
export type { StageRecord, Totals } from '../../game/records.ts'
/** A board in progress, as src/game/save.ts packed it. */
export type { Copy } from '../../game/store.ts'
/** Which board of a day the player gets, and why; the days that there are. */
export type { Archive, Fitting, Offer, Reason } from '../../game/daily.ts'
export type { Player, Refusal } from '../../net/api.ts'
/** `Conflict`: two copies of one board that grew apart. */
export type { Conflict, SyncState } from '../../net/sync.ts'

export interface Settings {
  /** How a new run is played: the game says nothing, shows broken rules, or helps. */
  mode: Mode
  /** In a guided run every wrong digit is marked at once. */
  instant: boolean
  /** Notes in the cells. Without them there is no pen and no key for notes; those that are there already stay, out of sight. */
  notes: boolean
  /** The time is shown while playing. It is always measured. */
  timer: boolean
  /** The digit of the chosen cell is inverted everywhere. */
  sameDigit: boolean
  /** Row, column and box of the chosen cell are tinted. */
  peers: boolean
  /** Each key says how many are left. */
  counts: boolean
  /** Larger and bolder signs on the board. */
  large: boolean
  /** Single letters choose pens and tools on a keyboard. */
  shortcuts: boolean
  /** Wide screens: the pad stands left and the tools right. */
  swapped: boolean
  /** A cell speaks its value and state, not its place. */
  briefSpeech: boolean
  sound: boolean
  /** A short vibration on entry, where the device has it. */
  touch: boolean
  /** Two fingers enlarge the page, as in a browser. Else they do not, because most who do it did not mean to (docs/PHONE.md). */
  pinch: boolean
  /** Lessons that were done to the end, by technique id. */
  lessons: readonly string[]
  /** The name on the certificate; empty stands for the display name of the account. */
  signature: string
  /** The rung of the boards of the days, 1 to 12. 0: the one that fits the player. */
  daily: number
}
export const DEFAULTS: Readonly<Settings> = {
  mode: 'classic', instant: false, notes: true, timer: true, sameDigit: true, peers: true, counts: true, large: false,
  shortcuts: true, swapped: false, briefSpeech: false, sound: false, touch: false, pinch: false, lessons: [], signature: '', daily: 0,
}
/** What the game says unasked about wrong digits. It follows from the mode of the run. */
export const policyFor = (mode: Mode, instant: boolean): Policy => (mode === 'strict' ? 'off' : mode === 'guided' && instant ? 'instant' : 'conflicts')
/** What is stored may come from another version of the game: of each setting only a value of the right kind is taken. */
function tidy(value: object): Settings {
  const kept = value as Record<string, unknown>
  const fits = (key: string, standard: unknown) => (key === 'mode' ? MODES.includes(kept[key] as Mode) : key === 'daily' ? isRung(kept[key])
    : key === 'lessons' ? Array.isArray(kept[key]) && kept[key].every(id => typeof id === 'string') : typeof kept[key] === typeof standard)
  return Object.fromEntries(Object.entries(DEFAULTS).map(([key, standard]) => [key, fits(key, standard) ? kept[key] : standard])) as unknown as Settings
}

export interface Session {
  /** Null for a guest. */
  readonly player: Player | null
  /** `saved`: the account has everything. `offline`: kept here and sent later. `signed-out`: the session is over, the player has to sign in again. */
  readonly sync: SyncState
  /** False when this browser keeps nothing: the last changes are lost when the page is closed. */
  readonly lasts: boolean
  /** Finished boards by id: `7-3`, `d-2026-12-27-5`. */
  readonly records: ReadonlyMap<string, StageRecord>
  /** Boards in progress by id, each with `elapsed` and `at`, the time of the last move. */
  readonly games: ReadonlyMap<string, Copy>
  /** Those of them that can be gone on with. A copy that cannot be read, or that was begun on another board than the one that stands there now, counts as not started. */
  readonly underWay: ReadonlyMap<string, Copy>
  /** All 144 stages. For a board of a day, or one board, use stateOf(id). */
  readonly states: ReadonlyMap<string, StageState>
  readonly openLevels: ReadonlySet<number>
  /** The stage to play next: the last one that was left unfinished, else the one after the last finished. Null after all 144. */
  readonly next: string | null
  /** The rung that fits the player today, whatever he has chosen. For the board of a day use rungFor(date). */
  readonly fit: Fitting
  /** The days that can be played, and those that he has played. */
  readonly archive: Archive
  readonly settings: Readonly<Settings>
  readonly totals: Totals
  /** Open questions about boards with two copies. App.vue asks them; the clock of a game whose board is among them stands still. */
  readonly conflicts: readonly Conflict[]
}
/** `record`; `firstTime`; `best`: no time was better so far; `opened`: the levels that this board has opened. */
export type Finished = Omit<Finish, 'records'>

/** What the pages remember beside the progress: a board opened by hand, the pen and the chosen cells, the view of the large boards (src/ui/play/slots.ts), the page that was left (left.ts), and the other level that the player was told of last (src/ui/level/rung.ts). */
const BESIDE = ['ag-sudoku:own', 'ag-sudoku:hand', 'ag-sudoku:view', 'ag-sudoku:left', 'ag-sudoku:told']
/** The player who has just signed in for the first time in this browser, as long as his account has not answered. */
const NEWCOMER = 'ag-sudoku:newcomer'

/** The world around a session. Tests bring their own. `today`: the date where the player is; what reads it hears when it changes. */
export interface World { shelf?: () => Shelf | null; api?: Api; page?: Page; now?: () => number; today?: () => string }

/** The boards of the days never change, so only those of the campaign are compared. */
function canGoOn({ stage, state }: Copy): boolean {
  const saved = peek(splitRun(state).game), board = stageOf(stage)
  return saved !== null && (!board || encode(saved.givens) === board.givens)
}
/** Every move brings the whole list anew, and each copy in it is looked at once. */
const seen = new WeakMap<Copy, boolean>()
function goesOn(copy: Copy): boolean {
  const known = seen.get(copy) ?? canGoOn(copy)
  seen.set(copy, known)
  return known
}

export function createSession({ shelf = () => localStorage, api = server, page, now = Date.now, today = () => todayHere.value }: World = {}) {
  const store = openStore(shelf)
  const player = shallowRef(store.player()), sync = ref<SyncState>(player.value ? 'saving' : 'guest'), lasts = ref(true)
  const records = shallowRef<ReadonlyMap<string, StageRecord>>(new Map()), games = shallowRef<ReadonlyMap<string, Copy>>(new Map())
  const settings = shallowRef<Readonly<Settings>>(DEFAULTS), conflicts = shallowRef<readonly Conflict[]>([])
  /** What the sync remembers, with what the server has said of the player's skill; and what he has chosen for a day in this visit. */
  const notes = shallowRef<string | null>(null), chosen = shallowRef<ReadonlyMap<string, number>>(new Map())

  const byStage = <T extends { stage: string }>(list: T[]) => new Map(list.map(item => [item.stage, item]))
  /** Brings the reactive object up to what the store holds. */
  function look(): void {
    const who = store.player()
    if (who?.id !== player.value?.id || who?.displayName !== player.value?.displayName) player.value = who
    records.value = byStage(store.records())
    games.value = byStage(store.games())
    settings.value = tidy(store.settings()?.value ?? {})
    notes.value = store.notes()
    lasts.value = store.lasts()
  }
  look()

  const underWay = computed((): ReadonlyMap<string, Copy> => new Map([...games.value].filter(([, copy]) => goesOn(copy))))
  const states = computed(() => stageStates(records.value, underWay.value))
  const progress = computed(() => ({ records: records.value, games: games.value })), told = computed(() => toldIn(notes.value))
  /** The first offer of a day stays, so it is written down here. That of the server counts for more, once it has spoken of this day. Of a newcomer nobody knows anything that could change. */
  const fit = computed((): Fitting => {
    const day = today(), last = readNote(store.offer()), over = withoutOpen(progress.value, now()), fit = fitOn(day, over, told.value, last)
    if (!fit.start && !isNoteOf(last, day)) store.keepOffer(noteOf(fit, day, over))
    return fit
  })
  /** What he has chosen for one day goes for this day alone. But as long as nobody knows how strong he is, his last choice says more than the first rung, so it goes for the other days as well, unless the settings hold one for all. */
  const lastChosen = (): number | undefined => (chosen.value.size && !settings.value.daily && fit.value.start ? [...chosen.value.values()].at(-1) : undefined)
  const rungFor = (date: string): Offer => offerFor(date, progress.value, { chosen: chosen.value.get(date) ?? lastChosen(), fixed: settings.value.daily }, () => fit.value)
  const session = reactive({
    player, sync, lasts, records, games, underWay, states, fit, settings, conflicts,
    openLevels: computed(() => openLevels(records.value)),
    next: computed(() => playNext(records.value, underWay.value)),
    totals: computed(() => totalsOf(records.value, underWay.value.values())),
    archive: computed(() => archiveOf(records.value, today())),
  }) as Session

  const listeners = new Set<(id: string) => void>()
  /** Looks again, and tells of every board that is another one now. */
  function lookAgain(): void {
    const before = games.value
    look()
    for (const id of new Set([...before.keys(), ...games.value.keys()]))
      if (before.get(id)?.state !== games.value.get(id)?.state) listeners.forEach(then => then(id))
  }

  /**
   * The engine keeps in its memory what the account has. When another tab goes on, that memory is out of date. So this tab
   * is quiet as soon as it hears of a change made elsewhere, and starts afresh when the player is here again.
   */
  let engine: Sync | null = null, begun = false
  /** A guest has just signed in. His settings wait until the account has spoken, or they would take the place of those it has. The mark in the storage outlasts a page that is opened anew before that. */
  let newcomer = false
  const isNewcomer = (): boolean => newcomer || Boolean(inPlace(place => { const id = place.getItem(NEWCOMER); return id !== null && id === store.player()?.id }))
  function mark(id: string | null): void { newcomer = id !== null; inPlace(place => (id === null ? place.removeItem(NEWCOMER) : place.setItem(NEWCOMER, id))) }
  const line: Api = { ...api, async sync(...request) { const answer = await api.sync(...request); if (answer.ok && isNewcomer()) mark(null); return answer } }
  function rest(): void { engine?.stop(); engine = null; conflicts.value = [] } // a new engine finds open questions again
  function start(): Promise<void> {
    begun = true
    rest()
    engine = createSync({
      store: {
        ...store,
        settings: () => (isNewcomer() ? null : store.settings()),
        handOver,
        keepNotes(text) { store.keepNotes(text); notes.value = text },
        countsAsLeft(stage) { const note = readNote(store.offer()); return isNoteOf(note, today()) && note.left.includes(stage) },
        takeRecords(news) { store.takeRecords(news); look() },
        takeGame(id, copy) { store.takeGame(id, copy); lookAgain() },
        takeSettings,
      },
      onState: state => { sync.value = state },
      onConflicts: list => { conflicts.value = list },
      api: line, ...(page && { page }),
    })
    return engine.start()
  }
  /** The storage without the store. It may be forbidden or full; then nothing happens. */
  function inPlace<T>(work: (place: Shelf) => T): T | null { try { const place = shelf(); return place && work(place) } catch { return null } }
  /**
   * The progress changes hands. When one player follows another, the store drops the entries of both. That of the first is put
   * back when something in it waits for his account, and that of the second in any case: it can only be there because it has
   * waited for him.
   */
  function handOver(to: Player | null, keep: boolean, waits = false): void {
    // The server also hands over to the player who is here already, to tell his name. That changes nothing.
    if (to?.id !== store.player()?.id) mark(keep && to && !player.value ? to.id : null)
    const names = keep || !to ? [] : [nameOf(to), ...(waits ? [nameOf(store.player())] : [])]
    const entries = names.map(name => [name, inPlace(place => place.getItem(name))] as const)
    store.handOver(to, keep)
    for (const [name, text] of entries) if (text !== null) inPlace(place => place.setItem(name, text))
    if (!to) for (const name of BESIDE) inPlace(place => place.removeItem(name))
    if (!keep) chosen.value = new Map()
    lookAgain()
  }
  /** Of each setting the newer value wins, and a lesson that was done anywhere stays done. */
  function takeSettings(news: { value: object; at: number }): void {
    const mine = store.settings(), [older, newer] = mine && mine.at > news.at ? [news.value, mine.value] : [mine?.value ?? {}, news.value]
    const lessons = [...new Set([older, newer].flatMap(value => tidy(value).lessons))], all = { ...older, ...newer, lessons }
    store.takeSettings(news)
    if (lessons.length > tidy(newer).lessons.length || Object.keys(older).some(key => !(key in newer))) store.changeSettings(all, now())
    look()
  }
  function changed(): void {
    lasts.value = store.lasts()
    if (engine) engine.changed()
    else if (begun) void start()
  }
  const running = async (): Promise<Sync> => { if (!engine) await start(); return engine! }

  return {
    session,
    start,
    /** Another tab has changed the store. */
    elsewhere(): void { rest(); lookAgain() },
    /** The player is in this tab again. */
    back(): void { if (begun && !engine) void start() },

    /** The state of any board, those of the days too. Reactive like the session. */
    stateOf(id: string): StageState {
      const record = records.value.get(id)
      return states.value.get(id) ?? (record ? (record.clean ? 'clean' : 'done') : underWay.value.has(id) ? 'started' : 'open')
    },
    /**
     * Which of the twelve boards of a day the player gets, and why. Reactive like the session. dayId(date, rung) is its id, and
     * boardOf(id) in src/game/daily.ts has the board.
     */
    rungFor,
    /**
     * One rung harder, or with -1 easier, than what this day shows: for this day alone, and until the page is closed. A board that is started
     * or finished stays the one of its day. `from`: the rung that he sees there now, when he looks at another board of such a day.
     */
    changeRung(date: string, by: 1 | -1, from = rungFor(date).rung): void {
      const rung = from + by, all = new Map(chosen.value)
      all.delete(date) // so that the last choice stands at the end
      if (isRung(rung)) chosen.value = all.set(date, rung)
    },
    /** `fit` in the facts of a run on this board, for its score (scoreOf). Undefined for a board of the campaign, which has no such factor. */
    fitFor: (id: string): number | undefined => fitFactor(id, today(), withoutOpen(progress.value, now()), told.value, fit.value),

    /** The board as it was left, to go on with on this page; null when there is none. */
    loadGame: (id: string): Copy | null => store.open(id),
    /**
     * Keeps the board at once in this browser; the account gets it a moment later. Call it after every move and when the page is
     * left. The copy that stands in the store afterwards comes back: null when the board was finished or cleared in another tab.
     */
    saveGame(id: string, packed: string, elapsed: number): Copy | null {
      const kept = store.saveGame({ stage: id, state: packed, elapsed, at: now() })
      games.value = byStage(store.games())
      changed()
      return kept
    },
    /** Writes the record and takes the board out of those in progress. `clean` is isClean(game), `hints` is game.hints. */
    finishGame(id: string, result: { elapsed: number; clean: boolean; hints: number }): Finished {
      const { records: _, ...finished } = store.finish({ stage: id, ...result }, now())
      look()
      changed()
      return finished
    },
    /** Forgets the board in progress; a record stays. */
    clearGame(id: string): void { store.clearGame(id); look(); changed() },
    /**
     * Calls back when another copy has taken the place of a board: it came from another device, tab or file, or the player chose it.
     * The game on the screen then loads it anew with loadGame. Returns the way to stop.
     */
    onReplaced(then: (id: string) => void): () => void {
      listeners.add(then)
      return () => { listeners.delete(then) }
    },

    setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
      store.changeSettings({ [key]: value }, now())
      // Whoever sets a level for all days has chosen anew, and what he chose for one of them before counts no more.
      if (key === 'daily') chosen.value = new Map()
      look()
      changed()
    },

    /** Null when it worked. What this browser holds of a guest is then merged into the account. */
    signIn: async (request: LoginRequest): Promise<Refusal | null> => (await running()).signIn(request),
    /**
     * Sends what is left, ends the session and takes the account's data out of this browser. `unsaved`: something could not be
     * sent, and nothing has happened yet; `anyway` gives it up. Any other code: the server was not reached and the player is still signed in.
     * `wanted` is asked once more when everything is sent: `called-off` when the answer is no.
     */
    signOut: async (anyway = false, wanted?: () => boolean): Promise<Refusal | 'unsaved' | 'called-off' | null> => (await running()).signOut(anyway, wanted),
    /** Whether something here has not reached the account yet. */
    isBehind: (): boolean => engine?.isBehind() ?? false,
    /** Deletes everything stored for the player here, on the server and in this browser. Null when it worked. The shared account stays. */
    async erase(): Promise<Refusal | null> {
      if (player.value) return (await running()).erase()
      handOver(null, false)
      return null
    },
    /** What the server makes of the player with a run, and when that was sent. */
    hearSkill(who: string, stage: string, skill: Skill | null, sent?: number): void { engine?.hear(who, stage, skill, sent) },
    /** `here` keeps this browser's copy, `other` takes the one from the other device. */
    chooseCopy: async (conflict: Conflict, which: 'here' | 'other'): Promise<void> => (await running()).choose(conflict.stage, which),

    /** All progress as a file. */
    exportFile: (): Blob => new Blob([store.toFile()], { type: 'application/json' }),
    /** Merges the text of a file into what is here. False when it is no such file. */
    importFile(text: string): boolean {
      if (!store.fromFile(text)) return false
      lookAgain()
      changed()
      return true
    },
  }
}

const own = createSession()
export const { session, stateOf, rungFor, changeRung, fitFor, loadGame, saveGame, finishGame, clearGame, onReplaced, setSetting, signIn, signOut, isBehind, erase, chooseCopy, exportFile, importFile } = own

let hear = (): void => {}
/** The server has said who is here, or could not. */
export const answered = new Promise<void>(done => { hear = done })
/** main.ts calls it once: asks the server who is here, and follows the other tabs. */
export function startSession(): void {
  void own.start().finally(hear)
  onSkill(own.hearSkill)
  window.addEventListener('storage', event => { if (isOurs(event.key)) own.elsewhere() })
  window.addEventListener('focus', own.back)
  // A page that the browser had put aside has heard nothing meanwhile
  window.addEventListener('pageshow', event => { if (event.persisted) { own.elsewhere(); own.back() } })
  document.addEventListener('visibilitychange', () => { if (!document.hidden) own.back() })
}

// The sheets of the account. App.vue shows them on every page.

export type Sheet = 'sign-in' | 'sign-out' | 'erase' | 'settings' | 'icon' | 'name'
export const sheet = ref<Sheet | null>(null)
/** Opens the sign-in sheet from anywhere: the header, the first result of a guest, the record page. */
export const askSignIn = (): void => { sheet.value = 'sign-in' }
/** Opens the settings from anywhere. */
export const askSettings = (): void => { sheet.value = 'settings' }
/** Shows how the game gets an icon of its own, where a browser gives no page the whole screen. */
export const askIcon = (): void => { sheet.value = 'icon' }
/** Asks a player without a name under which one the others shall see him. */
export const askName = (): void => { sheet.value = 'name' }
/** Asks before all data of the player is deleted. */
export const askErase = (): void => { sheet.value = 'erase' }
