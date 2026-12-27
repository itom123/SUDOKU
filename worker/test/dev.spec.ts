import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dateAt, indexOf, pathOf } from '../../src/data/days.ts'
import { readRules, startDev, type Dev } from './dev.ts'
import { ADA } from './fake-library.ts'
import { play } from './play.ts'
import { DATES, judgeFile } from './world.ts'

let folder: string, dev: Dev
const lines: string[] = []
const start = () => startDev({ port: 0, dist: join(folder, 'dist'), file: join(folder, 'game.sqlite'), log: line => { lines.push(line) } })
beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), 'ag-sudoku-'))
  for (const name of ['dist', 'dist/assets', 'dist/fonts', 'dist/daily', 'dist/judge']) mkdirSync(join(folder, name))
  writeFileSync(join(folder, 'dist/index.html'), '<!doctype html><title>Sudoku</title>')
  writeFileSync(join(folder, 'dist/assets/app-1a2b.js'), 'export {}')
  writeFileSync(join(folder, 'dist/fonts/a.woff2'), 'font')
  writeFileSync(join(folder, 'dist/_headers'), readFileSync(new URL('../../public/_headers', import.meta.url)))
  writeFileSync(join(folder, `dist/daily/${DATES[0]}.json`), readFileSync(new URL(`../../${pathOf(DATES[0]!)}`, import.meta.url)))
  writeFileSync(join(folder, 'dist/daily/index.json'), JSON.stringify(indexOf([DATES[0]!])))
  writeFileSync(join(folder, `dist/judge/${DATES[0]}.json`), JSON.stringify(judgeFile(DATES[0]!)))
  writeFileSync(join(folder, 'secret.txt'), 'not for the web')
  dev = await start()
})
afterAll(async () => { await dev.close(); rmSync(folder, { recursive: true, force: true }) })

describe('the local server', () => {
  it('serves the pages with their headers, and index.html for every address that is no file', async () => {
    for (const path of ['/', '/index.html', '/play/1-1', '/daily/2027-01', '/assets/', '/nothing?x=a.js']) {
      const response = await fetch(dev.origin + path)
      expect(await response.text()).toBe('<!doctype html><title>Sudoku</title>')
      expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8')
      expect(response.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate')
      expect(response.headers.get('Content-Security-Policy')).toMatch(/^default-src 'self'.*frame-ancestors 'none'$/) // without upgrade-insecure-requests
    }
    const script = await fetch(`${dev.origin}/assets/app-1a2b.js`), font = await fetch(`${dev.origin}/fonts/a.woff2`)
    expect([script.headers.get('Content-Type'), script.headers.get('Cache-Control')]).toEqual(['text/javascript; charset=utf-8', 'public, max-age=31536000, immutable'])
    expect([font.headers.get('Content-Type'), font.headers.get('Cache-Control')]).toEqual(['font/woff2', 'public, max-age=31536000'])
  })
  it('does not give a page under the name of a file that is gone', async () => {
    for (const path of ['/assets/app-0000.js', '/fonts/gone.woff2', '/favicon.ico', '/play/none.js']) {
      const response = await fetch(dev.origin + path)
      expect([response.status, response.headers.get('Cache-Control'), await response.text()], path).toEqual([404, 'no-store', ''])
    }
  })
  it('serves nothing beside the pages', async () => {
    const { port } = new URL(dev.origin)
    // fetch would tidy these paths up before it sends them.
    const raw = (path: string) => new Promise<string>((done, failed) => {
      request({ host: 'localhost', port, path }, response => { let text = ''; response.on('data', part => { text += part }).on('end', () => done(text)) }).on('error', failed).end()
    })
    for (const path of ['/../secret.txt', '/..%2fsecret.txt', '/%2e%2e/secret.txt', '/assets/..%5c..%5csecret.txt', '/_headers']) expect(await raw(path), path).not.toMatch(/not for the web|Referrer-Policy/)
  })
  it('signs in with a plain cookie, and keeps everything in its file', async () => {
    const post = (path: string, body: object, cookie = '') =>
      fetch(dev.origin + path, { method: 'POST', headers: { 'Origin': dev.origin, 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) }, body: JSON.stringify(body) })
    const response = await post('/api/login', { identifier: 'ada', password: ADA.password, turnstileToken: 'ok' })
    expect(response.status).toBe(200)
    const [line] = response.headers.getSetCookie(), cookie = line!.split(';')[0]!
    expect(line).toMatch(/^ag_sudoku=[\w-]{43}; Path=\/; Max-Age=2592000; HttpOnly; SameSite=Lax$/)
    await post('/api/sync', { since: 0, records: [{ stage: '1-1', first: 1, best: 2, clean: true, plays: 1 }], games: [] }, cookie)
    await dev.close()
    dev = await start()
    const answer = await (await post('/api/sync', { since: 0, records: [], games: [] }, cookie)).json()
    expect(answer).toMatchObject({ cursor: 1, records: [{ stage: '1-1', clean: true }] })
    expect(lines).toEqual(['{"event":"sign_in","result":"ok"}'])
  })
  it('gives out the boards of a day, and not their solutions, by which it judges', async () => {
    expect(await (await fetch(`${dev.origin}/daily/${DATES[0]}.json`)).json()).toMatchObject({ date: DATES[0] })
    for (const path of ['/judge/', '/JUDGE/', '//judge/', '/%6Audge/', '/assets/..%2fjudge/', '/assets/..%5cjudge%5c']) expect((await fetch(`${dev.origin}${path}${DATES[0]}.json`)).status, path).toBe(404)
    const headers = { 'Origin': dev.origin, 'Content-Type': 'application/json' }
    const entry = await fetch(`${dev.origin}/api/login`, { method: 'POST', headers, body: JSON.stringify({ identifier: 'ada', password: ADA.password, turnstileToken: 'ok' }) })
    // The second day has no file here, so it has the boards of the first.
    const { sent } = play(`d-${DATES[0]}-3`), answer = await fetch(`${dev.origin}/api/run`, { method: 'POST', headers: { ...headers, Cookie: entry.headers.getSetCookie()[0]!.split(';')[0]! }, body: JSON.stringify({ ...sent, stage: `d-${dateAt(1)}-3` }) })
    expect([answer.status, await answer.json()]).toEqual([200, expect.objectContaining({ score: expect.objectContaining({ board: 1000 }), skill: expect.any(Object) })])
    lines.length = 0
  })
  it('takes writes from a page on this computer, and from no other site', async () => {
    const from = (origin: string) => fetch(`${dev.origin}/api/logout`, { method: 'POST', headers: { 'Origin': origin, 'Content-Type': 'application/json' }, body: '{}' }).then(response => response.status)
    expect(await Promise.all([dev.origin, 'http://localhost:5177', 'https://evil.example', 'http://localhost.evil.example:80', 'null'].map(from))).toEqual([200, 200, 403, 403, 403])
  })
  it('goes on after a body that it refused half-way', async () => {
    const headers = { 'Origin': dev.origin, 'Content-Type': 'application/json' }
    const response = await fetch(`${dev.origin}/api/login`, { method: 'POST', headers, body: ' '.repeat(300_000) })
    expect(response.status).toBe(413)
    expect((await fetch(`${dev.origin}/api/me`)).status).toBe(200)
  })
})

it('reads a _headers file', () => {
  const rules = readRules('# note\n/*\n  A: b: c\n\n/x/*.js\n\tD: e\r\n')
  expect(rules.map(rule => rule.set)).toEqual([[['A', 'b: c']], [['D', 'e']]])
  expect(['/x/a.js', '/x/a/b.js', '/x/ajs', '/y/a.js'].map(path => rules[1]!.path.test(path))).toEqual([true, true, false, false])
})
