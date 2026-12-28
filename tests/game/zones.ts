/**
 * The calendar of players all over the Earth. zones.spec.ts runs this file as a program of its own, because only the main thread
 * of a process can change its time zone. It prints what it found wrong.
 */
import { rng } from '../../src/engine/rng.ts'
import { dateOf, dayId } from '../../src/game/campaign.ts'
import { dateHere, dayAfter, daysInTime, streakOf, type StageRecord } from '../../src/game/records.ts'

/** Summer time that begins at midnight, at two or at half past; clocks that move by half an hour; the first and the last zone on Earth. */
const ZONES = ['Europe/London', 'America/New_York', 'America/Santiago', 'America/Havana', 'Africa/Cairo', 'Africa/Casablanca', 'Asia/Beirut', 'Asia/Kathmandu', 'Asia/Seoul',
  'Australia/Lord_Howe', 'Pacific/Chatham', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Etc/GMT+12']
const MINUTE = 60_000, HOUR = 60 * MINUTE, START = Date.UTC(2026, 11, 21, 12), random = rng('zones'), faults: string[] = []
const check = (good: boolean, what: () => string) => { if (!good && faults.length < 20) faults.push(what()) }
const live = (zone: string) => { process.env.TZ = zone }
/** The board of a day, finished at this moment. */
const finish = (records: Map<string, StageRecord>, date: string, at: number) => { const stage = dayId(date, 5); records.set(stage, { stage, first: at, best: 1, clean: true, plays: 1 }) }
/** The date in a zone as the platform's own calendar writes it. */
const calendar = new Map(ZONES.map(zone => [zone, new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })]))
const dateIn = (zone: string, at: number): string => calendar.get(zone)!.format(at)

let changes = 0
for (const zone of ZONES) {
  live(zone)
  // Every date is the one on the wall, most of all where the clocks change
  const moments = Array.from({ length: 400 }, () => START + random.int(5 * 365 * 24 * 60) * MINUTE)
  for (let at = START; at < START + 800 * 24 * HOUR; at += HOUR) if (new Date(at).getTimezoneOffset() !== new Date(at + HOUR).getTimezoneOffset()) {
    changes++
    for (let near = at - 25 * HOUR; near < at + 26 * HOUR; near += 10 * MINUTE) moments.push(near, near - 1)
  }
  for (const at of moments) check(dateHere(at) === dateIn(zone, at), () => `${zone}: ${new Date(at).toISOString()} is ${dateHere(at)} instead of ${dateIn(zone, at)}`)

  // A player at home finishes the board of every day once, often in its first or last millisecond. Now and then a day is missed.
  const days = new Map<string, [first: number, last: number]>()
  for (let at = START; at < START + 420 * 24 * HOUR; at += 15 * MINUTE) {
    const date = dateIn(zone, at), day = days.get(date)
    if (day) day[1] = at + 15 * MINUTE - 1; else days.set(date, [at, at + 15 * MINUTE - 1])
  }
  const records = new Map<string, StageRecord>()
  let count = 0, longest = 0, before = ''
  for (const [date, [first, last]] of days) {
    if (before) check(dayAfter(before) === date && dayAfter(date, -1) === before, () => `${zone}: after ${before} comes ${dayAfter(before)} instead of ${date}`)
    before = date
    const look = records.size % 20 === 0 || random() < 0.05
    if (look) { const { now, today } = streakOf(records, date); check(now === count && !today, () => `${zone}: ${now} days before the board of ${date} instead of ${count}`) }
    if (random() < 0.03) { count = 0; continue }
    const at = [first, last, first + random.int(last - first)][random.int(3)]!
    finish(records, date, at)
    longest = Math.max(longest, ++count)
    if (look) { const streak = streakOf(records, dateHere(at)); check(streak.now === count && streak.longest === longest && streak.today, () => `${zone}: ${JSON.stringify(streak)} on ${date} instead of ${count} and ${longest}`) }
  }
  check(daysInTime(records).size === records.size, () => `${zone}: a board that was finished on its day does not count`)
}

// A traveller changes the zone at any time and plays at least every 20 hours: today's board, and what the date line has skipped
for (let journey = 0; journey < 30; journey++) {
  const records = new Map<string, StageRecord>()
  let at = START + random.int(300 * 24) * HOUR, first = ''
  for (let stop = 0; stop < 40; stop++, at += (4 + random.int(17)) * HOUR) {
    live(ZONES[random.int(ZONES.length)]!)
    const today = dateHere(at)
    first ||= today
    for (let date = today; date >= first && !records.has(dayId(date, 5)); date = dayAfter(date, -1)) finish(records, date, at)
    const latest = dateOf([...records.keys()].sort().at(-1)!)
    if (latest === today) { const lived = Math.round((Date.parse(today) - Date.parse(first)) / 24 / HOUR) + 1, { now } = streakOf(records, today); check(now === lived, () => `journey ${journey}: ${now} days instead of ${lived} on ${today}`) }
  }
}
console.log(JSON.stringify({ zones: ZONES.length, changes, faults }))
