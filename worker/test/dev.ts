/**
 * The whole game on this computer: the built pages from ./dist with their headers, the real server code over a SQLite
 * file, and a fake library with test accounts. Nothing here talks to Cloudflare or to the real library.
 *
 *   node worker/test/dev.ts [--port 8788] [--dist ./dist] [--file game.sqlite] [--library-port 8789]
 */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join, normalize, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { createApp } from '../src/app.ts'
import type { Assets, Env } from '../src/env.ts'
import { openD1, type LocalD1 } from './d1.ts'
import { ADA, GRACE, startLibrary, type FakeLibrary } from './fake-library.ts'
import { limiter, listen } from './local.ts'

const TYPES: { [ending: string]: string } = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wasm': 'application/wasm',
}

interface Rule { path: RegExp; set: [name: string, value: string][] }
/** The `_headers` file as Cloudflare reads it: a path with `*`, then its headers, indented. */
export function readRules(source: string): Rule[] {
  const rules: Rule[] = []
  for (const line of source.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    if (!/^\s/.test(line)) { rules.push({ path: new RegExp(`^${line.trim().split('*').map(part => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`), set: [] }); continue }
    const at = line.indexOf(':')
    rules.at(-1)?.set.push([line.slice(0, at).trim(), line.slice(at + 1).trim()])
  }
  return rules
}

/** The files of the build, as Cloudflare serves them. */
export function assetsFrom(directory: string): Assets {
  const root = resolve(directory), headers = join(root, '_headers')
  return {
    async fetch(request) {
      if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 })
      const { pathname } = new URL(request.url)
      const file = join(root, normalize(decodeURIComponent(pathname === '/' ? '/index.html' : pathname)))
      const isThere = file.startsWith(root) && file !== headers && existsSync(file) && statSync(file).isFile()
      if (!isThere) return new Response(existsSync(join(root, 'index.html')) ? null : 'Nothing is built yet: npm run build', { status: 404 })
      const response = new Response(request.method === 'HEAD' ? null : Readable.toWeb(createReadStream(file)) as ReadableStream, {
        headers: { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'public, max-age=0, must-revalidate' },
      })
      const rules = existsSync(headers) ? readRules(readFileSync(headers, 'utf8')) : []
      // There is no HTTPS on localhost, and WebKit would ask for it.
      for (const { path, set } of rules) if (path.test(pathname)) for (const [name, value] of set) response.headers.set(name, value.replace('; upgrade-insecure-requests', ''))
      return response
    },
  }
}

export interface DevOptions { port?: number; dist?: string; file?: string; libraryPort?: number; log?: (line: string) => void }
export interface Dev { origin: string; library: FakeLibrary; db: LocalD1; close(): Promise<void> }

export async function startDev({ port = 8788, dist = fileURLToPath(new URL('../../dist', import.meta.url)), file, libraryPort, log = console.log }: DevOptions = {}): Promise<Dev> {
  const library = await startLibrary({ port: libraryPort, passwordTime: 80 }), db = openD1(file)
  const env: Env = { DB: db, ASSETS: assetsFrom(dist), SIGN_IN: limiter(1000), SIGN_IN_NAME: limiter(1000), LIBRARY_ORIGIN: library.origin }
  const app = createApp({ local: true, log })

  async function serve(incoming: IncomingMessage, outgoing: ServerResponse): Promise<void> {
    const method = incoming.method ?? 'GET', hasBody = method !== 'GET' && method !== 'HEAD'
    const headers = new Headers(Object.entries(incoming.headers).flatMap(([name, value]) => (value === undefined ? [] : [[name, String(value)]])) as [string, string][])
    // With `npm run dev` the page comes from Vite, on another port of this computer.
    const from = incoming.headers.origin, origin = from && /^http:\/\/localhost:\d+$/.test(from) ? from : `http://${incoming.headers.host}`
    const request = new Request(origin + incoming.url, {
      method, headers, ...(hasBody && { body: Readable.toWeb(incoming) as ReadableStream, duplex: 'half' }),
    })
    const response = await app(request, env, { waitUntil: task => { task.catch(() => {}) } })
    for (const [name, value] of response.headers) if (name !== 'set-cookie') outgoing.setHeader(name, value)
    const cookies = response.headers.getSetCookie()
    if (cookies.length) outgoing.setHeader('Set-Cookie', cookies)
    outgoing.writeHead(response.status)
    if (response.body) await pipeline(Readable.fromWeb(response.body as never), outgoing); else outgoing.end()
    incoming.resume() // an answer may come before the body was read
  }
  const server = createServer((incoming, outgoing) => { serve(incoming, outgoing).catch(() => outgoing.destroy()) })
  return {
    origin: `http://localhost:${await listen(server, 'localhost', port)}`, library, db,
    async close() {
      await new Promise<void>(done => { server.close(() => done()); server.closeAllConnections() })
      await library.close()
      db.close()
    },
  }
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { port: { type: 'string' }, dist: { type: 'string' }, file: { type: 'string' }, 'library-port': { type: 'string' } } })
  const dev = await startDev({
    ...(values.port && { port: Number(values.port) }), ...(values.dist && { dist: values.dist }), ...(values.file && { file: values.file }),
    ...(values['library-port'] && { libraryPort: Number(values['library-port']) }),
  })
  console.log(`Sudoku on ${dev.origin}, fake identity service on ${dev.library.origin}, Turnstile token "ok"`)
  for (const { username, password } of [ADA, GRACE]) console.log(`  ${username} / ${password}`)
}
