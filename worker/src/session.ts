import type { Database } from './env.ts'
import type { LibraryUser } from './library.ts'
import type { Player } from './wire.ts'

const DAY = 86_400_000
/** A session ends 30 days after the last visit, and 180 days after the sign-in whatever happens. */
const IDLE = 30 * DAY, LONGEST = 180 * DAY
/** How often a session is made longer: a visit writes to the database once a day at most. */
const RENEWAL = DAY

/**
 * The player of a session. `?1` is the hash of its token, `?2` the time, `?3` the player it must belong to, or null for any.
 * Null when there is no such session, or it is over.
 */
export const PLAYER = '(SELECT player_id FROM sessions WHERE token_hash = ?1 AND expires_at > ?2 AND player_id = ifnull(?3, player_id))'
export const RENEW = `UPDATE sessions SET renewed_at = ?2, expires_at = min(?2 + ${IDLE}, opened_at + ${LONGEST})
  WHERE token_hash = ?1 AND expires_at > ?2 AND renewed_at <= ?2 - ${RENEWAL} RETURNING expires_at AS until`

/** The cookie. Browsers take a `__Host-` name only over HTTPS, for one host and the whole site; the local server has to do without. */
export function cookieFor(local: boolean) {
  const name = local ? 'ag_sudoku' : '__Host-ag_sudoku'
  const write = (value: string, seconds: number) => `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Lax${local ? '' : '; Secure'}`
  return { name, keep: (token: string, until: number, now: number) => write(token, Math.floor((until - now) / 1000)), drop: write('', 0) }
}

const base64url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
const secret = (bytes: number): string => base64url(crypto.getRandomValues(new Uint8Array(bytes)))
export const digest = async (text: string): Promise<string> =>
  base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))))
/** What the database knows of a token; null when the text can be none of ours. */
export const hashOf = async (token: string | null): Promise<string | null> => (token && /^[\w-]{43}$/.test(token) ? digest(token) : null)

interface PlayerRow { id: string; username: string; name: string }
const playerOf = ({ id, username, name }: PlayerRow): Player => ({ id, username, displayName: name })

/** Notes the player, opens a session and closes the one that this browser had before. A few sessions that are over go too. */
export async function openSession(db: Database, user: LibraryUser, before: string | null, now: number): Promise<{ player: Player; token: string; until: number }> {
  const token = secret(32), until = now + IDLE
  const results = await db.batch<PlayerRow>([
    db.prepare('DELETE FROM sessions WHERE token_hash IN (SELECT token_hash FROM sessions WHERE expires_at <= ?1 LIMIT 100)').bind(now),
    db.prepare('DELETE FROM sessions WHERE token_hash = ?1').bind(before),
    db.prepare(`INSERT INTO players (id, library_id, username, display_name) VALUES (?1, ?2, ?3, ?4)
      ON CONFLICT (library_id) DO UPDATE SET username = excluded.username, display_name = excluded.display_name`)
      .bind(secret(16), user.id, user.username, user.displayName),
    db.prepare(`INSERT INTO sessions (token_hash, player_id, opened_at, renewed_at, expires_at)
      SELECT ?1, id, ?2, ?2, ?3 FROM players WHERE library_id = ?4`).bind(await digest(token), now, until, user.id),
    db.prepare('SELECT id, username, display_name AS name FROM players WHERE library_id = ?1').bind(user.id),
  ])
  return { player: playerOf(results[4]!.results[0]!), token, until }
}

/** Who a session belongs to, and until when it now lasts if this visit made it longer. */
export async function findSession(db: Database, hash: string, now: number): Promise<{ player: Player; until?: number } | null> {
  const row = await db.prepare(`SELECT p.id, p.username, p.display_name AS name, s.renewed_at AS renewed
    FROM sessions s JOIN players p ON p.id = s.player_id WHERE s.token_hash = ?1 AND s.expires_at > ?2`).bind(hash, now).first<PlayerRow & { renewed: number }>()
  if (!row) return null
  const longer = row.renewed <= now - RENEWAL ? await db.prepare(RENEW).bind(hash, now).first<{ until: number }>() : null
  return { player: playerOf(row), ...(longer && { until: longer.until }) }
}

export async function closeSession(db: Database, hash: string): Promise<void> {
  await db.prepare('DELETE FROM sessions WHERE token_hash = ?1').bind(hash).run()
}

/** Deletes the player with everything that is his: all sessions, records and games. */
export async function erase(db: Database, playerId: string): Promise<void> {
  await db.batch(['games', 'records', 'sessions'].map(table => db.prepare(`DELETE FROM ${table} WHERE player_id = ?1`).bind(playerId))
    .concat(db.prepare('DELETE FROM players WHERE id = ?1').bind(playerId)))
}
