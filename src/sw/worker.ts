/**
 * Keeps the game on the device: after the first visit it opens and plays without a network.
 *
 * Every release has a store of its own, and it is used only when all its files are in it. So a page never runs on files of
 * two releases. A page that is open is left alone: the new release answers from the next start on, and the files of the
 * release before stay, because the open page may still ask for one of them. The server's answers are never kept.
 * The boards of the days belong to no release: see days.ts.
 */
import { dateHere } from '../game/records.ts'
import { dayFile, dayIn, keepDays } from './days.ts'
import type { Release } from './plugin.ts'

declare const __RELEASE__: Release
const { version, entry, core, later } = __RELEASE__
const scope = self as unknown as ServiceWorkerGlobalScope

const FAMILY = 'ag-sudoku ', STORE = FAMILY + version
const hashOf = (path: string): string | undefined => core[path] ?? later[path]
/** A file is kept under its content. So whatever store it is found in, it is the right one, and a new release takes over what has not changed. */
const keyOf = (path: string): string => `${path}?${hashOf(path)}`
/** A store that cannot be read is as good as an empty one: the game then comes from the server. */
const find = (key: string, options?: CacheQueryOptions): Promise<Response | undefined> => caches.match(key, { ignoreVary: true, ...options }).catch(() => undefined)
const kept = (path: string): Promise<Response | undefined> => find(keyOf(path))
/** The same file in any release. */
const keptOnce = (path: string): Promise<Response | undefined> => find(path, { ignoreSearch: true })

/** Loads one file from the server. What does not belong to this release is refused: another one may be going online right now. */
async function load(path: string, url: string): Promise<Response> {
  const ask = async (cache: RequestCache): Promise<Response> => {
    const answer = await fetch(url, { cache, redirect: 'error', ...(path !== '/' && { integrity: `sha256-${hashOf(path)}` }) })
    // The network may add something to a page on its way. It is the right page when it starts the right script.
    if (!answer.ok || (path === '/' && !(await answer.clone().text()).includes(entry))) throw new Error(`${path} is not of release ${version}`)
    return answer
  }
  return ask('default').catch(() => ask('reload'))
}
async function keep(path: string, url = path): Promise<Response> {
  const answer = await kept(path) ?? await load(path, url), copy = answer.clone()
  await (await caches.open(STORE)).put(keyOf(path), copy)
  return answer
}
/** A font of one language comes in several files. Whoever has met one of them will meet the others. */
const setOf = (path: string): string => /^\/fonts\/ag-[a-z]+/.exec(path)?.[0] ?? path
/** Brings in what the store lacks: the whole core, and of the rest what this player has used before. */
async function fill(): Promise<void> {
  const there = new Set((await (await caches.open(STORE)).keys()).map(({ url }) => new URL(url).pathname))
  const lacks = (path: string): boolean => !there.has(path)
  await Promise.all(Object.keys(core).filter(lacks).map(path => keep(path)))
  const met = new Set((await Promise.all(Object.keys(later).map(async path => (await keptOnce(path) ? setOf(path) : '')))).filter(Boolean))
  await Promise.all(Object.keys(later).filter(path => lacks(path) && met.has(setOf(path))).map(path => keep(path).catch(() => {})))
}

const page = async (request: Request): Promise<Response> => await kept('/') ?? fetch(request)
async function file(request: Request, path: string): Promise<Response> {
  if (!hashOf(path)) return await keptOnce(path) ?? fetch(request) // asked for by a page of the release before
  return await kept(path) ?? keep(path, request.url).catch(() => fetch(request))
}

scope.addEventListener('install', event => {
  void scope.skipWaiting()
  event.waitUntil(Promise.all([fill(), keepDays()]))
})
scope.addEventListener('activate', event => event.waitUntil((async () => {
  const others = (await caches.keys()).filter(name => name.startsWith(FAMILY) && name !== STORE)
  await Promise.all(others.slice(0, -1).map(name => caches.delete(name)))
  await scope.clients.claim()
})()))
/** Every start of the game asks whether all is still there. */
scope.addEventListener('message', event => { if (event.data === 'fill') event.waitUntil(Promise.all([fill().catch(() => {}), keepDays()])) })

scope.addEventListener('fetch', event => {
  const { request } = event, { origin, pathname } = new URL(request.url), day = dayIn(pathname)
  if (origin !== scope.location.origin) return
  // The last moves, sent while the page closes. Chromium drops such a request with its page when a worker only lets it pass; sent from here it arrives.
  if (request.method === 'POST' && request.keepalive) { event.respondWith(fetch(request)); return }
  if (request.method !== 'GET' || request.cache === 'no-store') return
  if (request.mode === 'navigate') {
    // Our pages have no dot in the last part of their address, files have one. /api and /cdn-cgi belong to the server.
    if (!/^\/(?:api|cdn-cgi)(?:\/|$)|\.[^/]*$/.test(pathname)) event.respondWith(page(request))
  } else if (day) {
    const answer = dayFile(day)
    event.respondWith(answer)
    // A game that is never closed has no start, so the next days come along with the board of today.
    if (day === dateHere(Date.now())) event.waitUntil(answer.then(() => keepDays(), () => {}))
  } else if (pathname !== '/' && (hashOf(pathname) || pathname.startsWith('/assets/'))) event.respondWith(file(request, pathname))
})
