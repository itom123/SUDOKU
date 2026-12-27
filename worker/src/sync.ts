import type { Database, Statement } from './env.ts'
import { PLAYER, RENEW } from './session.ts'
import { dateIn, numberOf, tellSkill } from './skill.ts'
import { isStage, LIMITS, type SavedGame, type Settings, type StageRecord, type SyncAnswer, type SyncRequest } from './wire.ts'

/*
 * One request is one transaction. All reading, comparing and writing happens inside it, so two requests of one player run
 * one after the other, each on what the one before has left. Every row that a request changes gets the number cursor + 1 as
 * its `rev`; then the cursor itself moves up by one. So whoever has seen cursor N has seen every row with a rev up to N.
 *
 * In all statements `?1` to `?3` belong to PLAYER (see session.ts). Without a valid session it is null, and nothing is
 * written or found.
 */

/** Takes a record in as it is, or merges it into the stored one. A record that adds nothing changes nothing. With null, min() gives null: so of the hints the number wins that is known. */
const MERGE_RECORDS = `
  INSERT INTO records (player_id, stage, first, best, clean, plays, hints, rev)
  SELECT p.id, sent.value ->> 'stage', sent.value ->> 'first', sent.value ->> 'best', sent.value ->> 'clean', sent.value ->> 'plays', sent.value ->> 'hints', p.cursor + 1
  FROM players p, json_each(?4) sent WHERE p.id = ${PLAYER}
  ON CONFLICT (player_id, stage) DO UPDATE SET
    first = min(first, excluded.first), best = min(best, excluded.best), clean = max(clean, excluded.clean), plays = max(plays, excluded.plays),
    hints = coalesce(min(hints, excluded.hints), hints, excluded.hints), rev = excluded.rev
  WHERE excluded.first < first OR excluded.best < best OR excluded.clean > clean OR excluded.plays > plays OR excluded.hints < ifnull(hints, excluded.hints + 1)`

/** Stores a game when none is stored, or when it grew from the stored one. The same game once more changes nothing. */
const STORE_GAMES = `
  INSERT INTO games (player_id, stage, state, elapsed, at, rev)
  SELECT p.id, sent.value ->> 'stage', sent.value ->> 'state', sent.value ->> 'elapsed', sent.value ->> 'at', p.cursor + 1
  FROM players p JOIN json_each(?4) sent LEFT JOIN games g ON g.player_id = p.id AND g.stage = sent.value ->> 'stage'
  WHERE p.id = ${PLAYER} AND (g.rev IS NULL OR (g.rev = sent.value ->> 'base'
    AND (g.state IS NOT sent.value ->> 'state' OR g.elapsed <> sent.value ->> 'elapsed' OR g.at <> sent.value ->> 'at')))
  ON CONFLICT (player_id, stage) DO UPDATE SET state = excluded.state, elapsed = excluded.elapsed, at = excluded.at, rev = excluded.rev`

/** The newer settings win. */
const STORE_SETTINGS = `
  UPDATE players SET settings = ?4, settings_at = ?5, settings_rev = cursor + 1
  WHERE id = ${PLAYER} AND settings_at < ?5 AND settings IS NOT ?4`

const MOVE_CURSOR = `
  UPDATE players SET cursor = cursor + 1
  WHERE id = ${PLAYER} AND (settings_rev > cursor
    OR EXISTS (SELECT 1 FROM records WHERE player_id = players.id AND rev > players.cursor)
    OR EXISTS (SELECT 1 FROM games WHERE player_id = players.id AND rev > players.cursor))`

const PLAYER_NOW = `SELECT id, cursor, settings, settings_at AS at, settings_rev AS rev, offer_day AS offered FROM players WHERE id = ${PLAYER}`
const RECORDS_SINCE = `SELECT stage, first, best, clean, plays, hints FROM records WHERE player_id = ${PLAYER} AND rev > ?4 ORDER BY rev, stage`
const GAMES_SINCE = `SELECT stage, state, elapsed, at, rev FROM games WHERE player_id = ${PLAYER} AND rev > ?4 ORDER BY rev, stage`
/**
 * Asked after the writing: what was stored is now equal to what was sent, so only the games that were refused are left.
 * CROSS JOIN makes SQLite look up each sent game, instead of reading all games of the player.
 */
const CONFLICTS = `
  SELECT g.stage, g.state, g.elapsed, g.at, g.rev
  FROM json_each(?4) sent CROSS JOIN games g ON g.player_id = ${PLAYER} AND g.stage = sent.value ->> 'stage'
  WHERE g.state IS NOT sent.value ->> 'state' ORDER BY g.stage`

interface PlayerRow { id: string; cursor: number; settings: string | null; at: number; rev: number; offered: number }
type RecordRow = Omit<StageRecord, 'clean' | 'hints'> & { clean: number; hints: number | null }

/** Takes in what the browser sends and answers with all that changed after `since`. Null when there is no valid session. */
export async function sync(db: Database, hash: string, now: number, { since, records, games, settings, player: wanted, zone = 0, skill: asked }: SyncRequest): Promise<{ answer: SyncAnswer; until?: number } | null> {
  const run = (sql: string, ...values: (string | number)[]) => db.prepare(sql).bind(hash, now, wanted ?? null, ...values)
  const sentGames = JSON.stringify(games)
  const steps: { [name: string]: Statement } = {
    renewal: db.prepare(RENEW).bind(hash, now),
    ...(records.length && { mergeRecords: run(MERGE_RECORDS, JSON.stringify(records)) }),
    ...(games.length && { storeGames: run(STORE_GAMES, sentGames) }),
    ...(settings && { storeSettings: run(STORE_SETTINGS, JSON.stringify(settings.value), settings.at) }),
    moveCursor: run(MOVE_CURSOR),
    ...(games.length && { conflicts: run(CONFLICTS, sentGames) }),
    games: run(GAMES_SINCE, since),
    records: run(RECORDS_SINCE, since),
    player: run(PLAYER_NOW),
  }
  const names = Object.keys(steps), results = await db.batch(Object.values(steps))
  const rows = <Row>(name: string) => (results[names.indexOf(name)]?.results ?? []) as Row[]
  /** Without the boards that are gone (wire.ts). Their rows stay, but a browser cannot keep them, and would compare everything again at each start. */
  const boards = <Row extends { stage: string }>(name: string) => rows<Row>(name).filter(({ stage }) => isStage(stage))

  const [player] = rows<PlayerRow>('player'), [renewal] = rows<{ until: number }>('renewal')
  if (!player) return null
  const conflicts = rows<SavedGame>('conflicts'), refused = new Set(conflicts.map(game => game.stage)), finished = boards<RecordRow>('records')
  // The first word on each of his days settles the rung of that day. A request that is full is not all that his browser has: then the next one does it.
  const today = dateIn(zone, now), isFirst = player.offered < numberOf(today), isWhole = records.length < LIMITS.records && games.length < LIMITS.games
  // Of what this browser has just finished itself the answer to the run tells more. But of a finish on an earlier day, without a network, the run may have come in first, and only this record knows the day.
  const own = new Set(records.filter(({ first }) => first > now || dateIn(zone, first) === today).map(({ stage }) => stage)), tells = asked || !since || isFirst || finished.some(({ stage }) => !own.has(stage))
  const newer: Settings | null = player.settings !== null && player.rev > since ? { value: JSON.parse(player.settings), at: player.at } : null
  return {
    answer: {
      cursor: player.cursor,
      records: finished.map(({ hints, clean, ...record }) => ({ ...record, clean: clean === 1, ...(hints !== null && { hints }) })),
      games: boards<SavedGame>('games').filter(game => !refused.has(game.stage)),
      conflicts,
      ...(newer && { settings: newer }),
      ...(tells && { skill: await tellSkill(db, player.id, zone, now, isFirst && isWhole) }),
    },
    ...(renewal && { until: renewal.until }),
  }
}
