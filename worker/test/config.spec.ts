import { readdirSync, readFileSync } from 'node:fs'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { readRules } from './dev.ts'

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
const config = ts.parseConfigFileTextToJson('wrangler.jsonc', read('wrangler.jsonc')).config

describe('wrangler.jsonc', () => {
  it('puts the Worker on our own domain and nowhere else', () => {
    expect(config).toMatchObject({
      name: 'ag-sudoku', main: 'worker/src/index.ts', compatibility_date: '2026-12-01', workers_dev: false, preview_urls: false,
      routes: [{ pattern: 'sudoku.a-v-a-n-t-g-a-r-d-e.com', custom_domain: true }],
      assets: { directory: './dist', binding: 'ASSETS', not_found_handling: 'none' },
      d1_databases: [{ binding: 'DB', database_name: 'ag-sudoku', migrations_dir: 'worker/migrations' }],
      vars: { LIBRARY_ORIGIN: 'https://library.a-v-a-n-t-g-a-r-d-e.com' },
    })
  })
  it('asks the Worker first for the API and for every page that is a file, and lets it answer for a script that is gone', () => {
    const rules = config.assets.run_worker_first as string[], first = (path: string) => rules.some(rule => new RegExp(`^${rule.split('*').join('.*')}$`).test(path))
    // Cloudflare hands these pages out by itself, also over plain http. All other pages are no files, so the Worker is asked anyway.
    const pages = readdirSync(new URL('../../public/', import.meta.url), { recursive: true }).map(name => `/${String(name).replaceAll('\\', '/')}`).filter(name => name.endsWith('.html'))
    for (const path of ['/', '/index.html', '/api/me', '/api/ranking/me', ...pages]) expect(first(path), path).toBe(true)
    // Without its rule Cloudflare would give the solutions of a day to whoever asks for the file.
    expect(first('/judge/2027-01-04.json')).toBe(true)
    for (const path of ['/assets/index-Bx1.js', '/fonts/mono.woff2', '/daily/2027-01-04.json', '/daily/index.json']) expect(first(path), path).toBe(false)
    // With "!/assets/*" Cloudflare answers for a missing script by itself: a 404 that browsers keep for a year.
    expect(rules.filter(rule => rule.startsWith('!'))).toEqual([])
  })
  it('counts sign-ins by network and by name, and one network cannot use up the tries of a name', () => {
    const limits = config.ratelimits as { name: string; namespace_id: string; simple: { limit: number; period: number } }[], of = (name: string) => limits.find(limit => limit.name === name)!
    for (const name of ['SIGN_IN', 'SIGN_IN_NAME']) expect(of(name).simple.period).toBe(60)
    expect(of('SIGN_IN_NAME').simple.limit).toBeGreaterThanOrEqual(3 * of('SIGN_IN').simple.limit)
    expect(new Set(limits.map(limit => limit.namespace_id)).size).toBe(limits.length) // the same number would count together
  })
  it('keeps the lines of the Worker, and no requests', () => {
    expect(config.observability).toEqual({ enabled: true, logs: { enabled: true, invocation_logs: false }, traces: { enabled: false } })
  })
})

describe('public/_headers', () => {
  const rules = readRules(read('public/_headers'))
  const headersOf = (path: string) => { const all = new Headers(); for (const { path: pattern, set } of rules) if (pattern.test(path)) for (const [name, value] of set) all.append(name, value); return all }
  const policy = new Map(headersOf('/').get('Content-Security-Policy')!.split(';').map(part => { const [name, ...values] = part.trim().split(/\s+/); return [name!, values] as const }))

  it('lets scripts and frames come from us and from Turnstile only', () => {
    expect(policy.get('script-src')).toEqual([`'self'`, 'https://challenges.cloudflare.com'])
    expect(policy.get('frame-src')).toEqual(['https://challenges.cloudflare.com'])
    for (const name of ['default-src', 'connect-src', 'worker-src', 'font-src', 'form-action']) expect(policy.get(name), name).toEqual([`'self'`])
    for (const name of ['object-src', 'base-uri', 'frame-ancestors']) expect(policy.get(name), name).toEqual([`'none'`])
    expect([...policy].filter(([name, values]) => name !== 'style-src' && values.some(value => /unsafe|\*|^https?:$/.test(value)))).toEqual([])
  })
  it('lets no password travel in the clear, also where a page was opened over http', () => {
    expect(policy.has('upgrade-insecure-requests')).toBe(true)
  })
  it('keeps hashed files for good, fonts for a year, and pages not at all', () => {
    expect(headersOf('/assets/index-Bx1.js').get('Cache-Control')).toBe('public, max-age=31536000, immutable')
    expect(headersOf('/fonts/mono.woff2').get('Cache-Control')).toBe('public, max-age=31536000')
    for (const path of ['/', '/play/1-1', '/sw.js', '/theme.js']) expect(headersOf(path).get('Cache-Control'), path).toBeNull()
  })
  it('covers every page with the same rules', () => {
    for (const path of ['/', '/assets/a.js', '/fonts/a.woff2', '/play/12-12']) {
      const headers = headersOf(path)
      expect(headers.get('X-Content-Type-Options')).toBe('nosniff')
      expect(headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin')
      expect(headers.get('Strict-Transport-Security')).toBe('max-age=31536000')
      expect(headers.get('Permissions-Policy')).toContain('camera=()')
    }
  })
  it('stays within what Cloudflare reads', () => {
    for (const line of read('public/_headers').split('\n')) expect(line.length).toBeLessThanOrEqual(2000)
  })
})

it('no statement is built from what somebody sent', () => {
  for (const name of readdirSync(new URL('../src/', import.meta.url))) {
    const parts = [...read(`worker/src/${name}`).matchAll(/`[^`]*\b(?:SELECT|INSERT|UPDATE|DELETE)\b[^`]*`/g)].flatMap(([text]) => [...text.matchAll(/\$\{([^}]+)\}/g)].map(match => match[1]))
    expect(parts.filter(part => !['PLAYER', 'IDLE', 'LONGEST', 'RENEWAL', 'LAST', 'LOG', 'OPEN', 'table'].includes(part!)), name).toEqual([])
  }
})
