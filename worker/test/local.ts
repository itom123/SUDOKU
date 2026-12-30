import { randomInt } from 'node:crypto'
import type { Server } from 'node:http'
import type { Context, Env, Limiter } from '../src/env.ts'

/** Listens on the wanted port, or on any free one. The system may give away ports that fetch refuses to call, such as 6667, so we choose. */
export async function listen(server: Server, host: string, wanted = 0): Promise<number> {
  for (let tries = 1; ; tries++) {
    const port = wanted || randomInt(20_000, 60_000)
    try {
      await new Promise<void>((ready, failed) => {
        server.once('error', failed)
        server.listen(port, host, () => { server.off('error', failed); ready() })
      })
      return port
    } catch (error) { if (wanted || tries === 100) throw error }
  }
}

/**
 * Counts like Cloudflare's rate limit: so many for each key in each minute of the clock. A test that expects a refusal needs a clock
 * that it turns itself: a minute of the real one can end between two tries, and then the count begins again.
 */
export function limiter(most: number, now: () => number = Date.now): Limiter {
  const counts = new Map<string, number>()
  let minute = 0
  return {
    async limit({ key }) {
      const at = Math.floor(now() / 60_000)
      if (at !== minute) { counts.clear(); minute = at }
      const count = (counts.get(key) ?? 0) + 1
      counts.set(key, count)
      return { success: count <= most }
    },
  }
}

type App = (request: Request, env: Env, context: Context) => Promise<Response>

/** A browser: it keeps the cookies of one site and says where a write comes from. */
export function browser(app: App, env: Env, { origin = 'https://sudoku.test', address = '203.0.113.7' } = {}) {
  const jar = new Map<string, string>(), tasks: Promise<unknown>[] = []
  async function send(path: string, init: RequestInit & { duplex?: 'half' } = {}, headers: { [name: string]: string | null } = {}): Promise<Response> {
    const all = new Headers({ 'CF-Connecting-IP': address, ...(jar.size && { Cookie: Array.from(jar, pair => pair.join('=')).join('; ') }) })
    for (const [name, value] of Object.entries(headers)) if (value === null) all.delete(name); else all.set(name, value)
    const response = await app(new Request(origin + path, { ...init, headers: all }), env, { waitUntil: task => { tasks.push(task) } })
    for (const line of response.headers.getSetCookie()) {
      const [, name, value, rest] = /^([^=]+)=([^;]*)(.*)$/.exec(line)!
      if (/Max-Age=0\b/.test(rest!)) jar.delete(name!); else jar.set(name!, value!)
    }
    return response
  }
  return {
    jar,
    send,
    get: (path: string) => send(path),
    post: (path: string, body: unknown, headers: { [name: string]: string | null } = {}) =>
      send(path, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }, { 'Origin': origin, 'Content-Type': 'application/json', ...headers }),
    /** Waits for the work that goes on after the answers. */
    settled: () => Promise.all(tasks),
  }
}
export type Browser = ReturnType<typeof browser>
