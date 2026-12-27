/**
 * The progress in this browser: one entry for the guest and one for each player, `ag-sudoku:v1:guest` and `ag-sudoku:v1:p<id>`.
 * Every call reads the entry afresh and writes it at once, so several tabs share one truth. An entry is written whole: records,
 * boards, settings and the notes of the sync are always of the same moment. It serves as the SyncStore of src/net/sync.ts.
 */
import { isStage, isState, readSettings, type Player, type Settings, type StageRecord } from '../../worker/src/wire.ts'
import { addFinish, mergeRecords, type Finish, type Finished, type Records } from './records.ts'

/** What we need of the browser's localStorage. */
export interface Shelf {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}
/** A board in progress. `state` comes from `pack`, `at` is the time of the last move in ms since 1970. */
export interface Copy { stage: string; state: string; elapsed: number; at: number }
/** `offer`: which rung the player was offered on his last day (readNote in daily.ts). It speaks of just this progress. */
interface Entry { records: Records; games: ReadonlyMap<string, Copy>; settings: Settings | null; notes: string | null; offer: unknown }

const ROOT = 'ag-sudoku:v1:'
/** The key of an entry; without a player that of the guest. */
export const nameOf = (player: Pick<Player, 'id'> | null): string => ROOT + (player ? `p${player.id}` : 'guest')
const WHO = `${ROOT}who`
/** Marks a file of ours. */
const GAME = 'ag-sudoku'
/** Whether a `storage` event is about us: another tab has changed something. The key is null when everything was cleared. */
export const isOurs = (key: string | null): boolean => key === null || key.startsWith(ROOT)

// Storage that may be full or forbidden

/**
 * A shelf that never throws. What the browser does not take is kept until the page closes. If another tab has written there
 * meanwhile, `join` makes one text of the two.
 */
function patient(open: () => Shelf | null, join: (key: string, mine: string | null, there: string) => string | null) {
  /** What stood there when this page looked last; what the browser did not take, and what stood there then. */
  const known = new Map<string, string | null>(), loose = new Map<string, { mine: string | null; there: string | null }>()
  let shelf: Shelf | null = null
  try { shelf = open() } catch { /* forbidden */ }
  const attempt = (work: (shelf: Shelf) => void): boolean => {
    if (!shelf) return false
    try { work(shelf); return true } catch { return false }
  }
  function look(key: string): string | null {
    // What cannot be read is not written over either: it may be all the progress there is. The page goes on with what it knows.
    if (!attempt(s => { known.set(key, s.getItem(key)) })) shelf = null
    return known.get(key) ?? null
  }
  /** Null removes the key. */
  function set(key: string, text: string | null): boolean {
    const there = look(key), kept = attempt(s => (text === null ? s.removeItem(key) : s.setItem(key, text)))
    if (kept) { known.set(key, text); loose.delete(key) } else loose.set(key, { mine: text, there })
    return kept
  }
  function get(key: string): string | null {
    const there = look(key), own = loose.get(key)
    if (!own) return there
    if (there !== null && there !== own.there) loose.set(key, { mine: join(key, own.mine, there), there })
    return loose.get(key)!.mine
  }
  return { get, set, lasts: () => shelf !== null && loose.size === 0 }
}

// Entries

const isObject = (value: unknown): value is { [key: string]: unknown } => typeof value === 'object' && value !== null && !Array.isArray(value)
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
const whole = (value: number): number => Math.min(Math.max(0, Math.round(value) || 0), Number.MAX_SAFE_INTEGER)

function readRecord(value: unknown): StageRecord | null {
  if (!isObject(value)) return null
  const { stage, first, best, clean, plays, hints } = value
  return isStage(stage) && isCount(first) && isCount(best) && typeof clean === 'boolean' && isCount(plays) ? { stage, first, best, clean, plays, ...(isCount(hints) && { hints }) } : null
}
function readCopy(value: unknown): Copy | null {
  if (!isObject(value)) return null
  const { stage, state, elapsed, at } = value
  return isStage(stage) && typeof state === 'string' && isState(state) && isCount(elapsed) && isCount(at) ? { stage, state, elapsed, at } : null
}
/** The good items of a list, and whether all of them were good. */
function readList<T extends { stage: string }>(value: unknown, read: (item: unknown) => T | null): { items: Map<string, T>; sound: boolean } {
  const list = Array.isArray(value) ? value.map(read) : [null], good = list.filter(item => item !== null)
  return { items: new Map(good.map(item => [item.stage, item])), sound: good.length === list.length }
}
const EMPTY: Entry = { records: new Map(), games: new Map(), settings: null, notes: null, offer: null }
function parse(text: string | null): { [key: string]: unknown } | null {
  try {
    const value: unknown = JSON.parse(text ?? 'null')
    return isObject(value) ? value : null
  } catch { return null }
}
/** Damaged parts are left out, and so is what an older or newer version may have written there. */
function entryOf(value: { [key: string]: unknown } | null): Entry {
  if (!value) return EMPTY
  const records = readList(value.records, readRecord), games = readList(value.games, readCopy)
  // To the sync a board that its notes know and the store does not is a finished one. So when something was lost here, the notes go too.
  const notes = records.sound && games.sound && typeof value.notes === 'string' ? value.notes : null
  return { records: records.items, games: games.items, settings: readSettings(value.settings), notes, offer: value.offer ?? null }
}
const plain = ({ records, games, settings, notes, offer }: Entry) =>
  ({ records: [...records.values()], games: [...games.values()], settings, ...(notes !== null && { notes }), ...(offer !== null && { offer }) })
const textOf = (entry: Entry): string => JSON.stringify(plain(entry))

/** Two entries in one. Boards and settings: the newer one. The notes stay with the first, because they speak of an account. What was offered for one of them does not fit both. */
function merge(mine: Entry, other: Entry): Entry {
  const games = new Map(mine.games)
  for (const copy of other.games.values()) if (copy.at > (games.get(copy.stage)?.at ?? -1)) games.set(copy.stage, copy)
  const settings = (other.settings?.at ?? -1) > (mine.settings?.at ?? -1) ? other.settings : mine.settings
  return { records: mergeRecords(mine.records, other.records.values()), games, settings, notes: mine.notes, offer: null }
}
const without = (games: ReadonlyMap<string, Copy>, stage: string): ReadonlyMap<string, Copy> => {
  const left = new Map(games)
  left.delete(stage)
  return left
}

// The store

export type Store = ReturnType<typeof openStore>

export function openStore(open: () => Shelf | null) {
  const shelf = patient(open, (key, mine, there) => (key === WHO ? there : textOf(merge(entryOf(parse(mine)), entryOf(parse(there))))))

  function player(): Player | null {
    const { id, username, displayName } = parse(shelf.get(WHO)) ?? {}
    return typeof id === 'string' && typeof username === 'string' && typeof displayName === 'string' ? { id, username, displayName } : null
  }

  let last: { text: string | null; entry: Entry } = { text: null, entry: EMPTY }
  function read(name = nameOf(player())): Entry {
    const text = shelf.get(name)
    if (last.text !== text) last = { text, entry: entryOf(parse(text)) }
    return last.entry
  }
  function write(entry: Entry, name = nameOf(player())): boolean {
    const text = textOf(entry)
    last = { text, entry }
    return shelf.set(name, text)
  }
  /** The states of each board that this page may be showing: the one it opened or saved last, and those it has seen here since. */
  const shown = new Map<string, readonly string[]>()
  function see({ stage, state }: Copy): void {
    const states = shown.get(stage) ?? []
    if (!states.includes(state)) shown.set(stage, [...states, state].slice(-9))
  }

  function moveInto(from: string, to: string): void {
    const text = shelf.get(from)
    if (from === to || text === null) return
    const entry = merge(read(to), entryOf(parse(text)))
    if (write(entry, to)) { shelf.set(from, null); return }
    // There was no room for both. The old entry makes room, and comes back if that does not help.
    shelf.set(from, null)
    if (!write(entry, to)) shelf.set(from, text)
  }
  /** Merges what the guest has into the player's entry and empties that of the guest. */
  const moveGuestInto = (to: Pick<Player, 'id'>): void => moveInto(nameOf(null), nameOf(to))

  return {
    /** Whose progress this is; null for a guest. */
    player,
    /** From now on the progress belongs to this player, or to a guest. With `keep` it is taken along, else it is dropped and the store is empty. */
    handOver(to: Player | null, keep: boolean): void {
      const before = nameOf(player()), after = nameOf(to)
      if (keep) for (const name of [before, nameOf(null)]) moveInto(name, after)
      else for (const name of [before, after]) shelf.set(name, null)
      shelf.set(WHO, to && JSON.stringify({ id: to.id, username: to.username, displayName: to.displayName }))
    },
    moveGuestInto,
    /** False when the browser did not take the last changes: they are lost when the page closes. */
    lasts: (): boolean => shelf.lasts(),

    records: (): StageRecord[] => [...read().records.values()],
    games(): Copy[] {
      const all = [...read().games.values()]
      all.forEach(see)
      return all
    },
    /** With the time of the last change; null when there was none. */
    settings: (): Settings | null => read().settings,

    /** The board as it was left, to go on with on this page. Null: the page begins a new game. */
    open(stage: string): Copy | null {
      const there = read().games.get(stage)
      shown.set(stage, there ? [there.state] : [])
      return there ?? null
    },
    /**
     * Keeps a board of the campaign or of a day. What stands in the store afterwards comes back: this copy, or a newer one that
     * another tab has saved, or null when the board was finished or cleared meanwhile and nothing has been done here since. So a
     * page that has fallen behind does no harm when it is closed.
     */
    saveGame(copy: Copy): Copy | null {
      const { stage, state } = copy, elapsed = whole(copy.elapsed), now = whole(copy.at)
      if (!isStage(stage) || !isState(state)) return null
      const entry = read(), there = entry.games.get(stage), known = shown.get(stage) ?? []
      const keep = (at: number): Copy => {
        const kept = { stage, state, elapsed, at }
        shown.set(stage, [state])
        write({ ...entry, games: new Map(entry.games).set(stage, kept) })
        return kept
      }
      if (there?.state === state) { see(there); return there.elapsed < elapsed ? keep(there.at) : there }
      // An old state once more is no move: this page was only left, and what stands there is newer
      if (known.includes(state)) return there ?? null
      if (!there) return keep(now)
      // A move from a copy that this page has seen is newer, whatever the clocks of two devices say. Else the last move counts.
      if (known.includes(there.state)) return keep(Math.max(now, there.at + 1))
      return there.at > now ? there : keep(now)
    },
    /** Forgets a board in progress. A record stays, and so does a copy from another tab that this page has not seen. */
    clearGame(stage: string): void {
      const entry = read(), there = entry.games.get(stage), known = shown.get(stage) ?? []
      shown.delete(stage)
      if (there && known.includes(there.state)) write({ ...entry, games: without(entry.games, stage) })
    },
    /** Writes the record of a finished board and takes the board out of those in progress, both in one. */
    finish(finish: Finish, now: number): Finished {
      const entry = read(), finished = addFinish(entry.records, { ...finish, elapsed: whole(finish.elapsed) }, whole(now))
      if (isStage(finish.stage)) write({ ...entry, records: finished.records, games: without(entry.games, finish.stage) })
      return finished
    },
    /** Changes single settings and leaves the others as they are, also those that another tab has changed. */
    changeSettings(changes: object, at: number): void {
      const entry = read(), before = entry.settings
      write({ ...entry, settings: { value: { ...before?.value, ...changes }, at: Math.max(whole(at), (before?.at ?? -1) + 1) } })
    },

    // From the server

    takeRecords(records: Iterable<StageRecord>): void {
      const entry = read(), merged = mergeRecords(entry.records, records)
      if (merged !== entry.records) write({ ...entry, records: merged })
    },
    /** Puts the server's copy in the place of the one here; null takes the board away. */
    takeGame(stage: string, copy: Copy | null): void {
      const entry = read()
      if (copy) see(copy)
      write({ ...entry, games: copy ? new Map(entry.games).set(stage, copy) : without(entry.games, stage) })
    },
    /** The newer settings stay. */
    takeSettings(settings: Settings): void {
      const entry = read()
      if (settings.at > (entry.settings?.at ?? -1)) write({ ...entry, settings })
    },
    /** A text that the sync remembers between visits. */
    notes: (): string | null => read().notes,
    keepNotes(notes: string): void { write({ ...read(), notes }) },

    /** What was kept with keepOffer. It goes with the progress, and also when other progress is merged into this. */
    offer: (): unknown => read().offer,
    keepOffer(offer: object): void { write({ ...read(), offer }) },

    // As a file

    /** All progress as text, without a name and without what speaks of this browser alone: the notes of the sync and the offer of the day. */
    toFile: (): string => JSON.stringify({ game: GAME, ...plain({ ...read(), notes: null, offer: null }) }),
    /** Merges the text of a file into what is here. False when it is no such file. */
    fromFile(text: string): boolean {
      const value = parse(text)
      if (value?.game !== GAME) return false
      write(merge(read(), entryOf(value)))
      return true
    },
  }
}
