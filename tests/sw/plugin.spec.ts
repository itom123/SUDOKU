import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { writeWorker } from '../../src/sw/plugin.ts'

let folder = ''
const put = (path: string, content: string): void => { mkdirSync(dirname(join(folder, path)), { recursive: true }); writeFileSync(join(folder, path), content) }
const worker = async (): Promise<string> => { await writeWorker(folder, '/assets/index-1.js'); return readFileSync(join(folder, 'sw.js'), 'utf8') }
beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'sudoku-sw-'))
  put('index.html', '<script type="module" src="/assets/index-1.js"></script>')
  put('assets/index-1.js', 'export {}')
  put('_headers', '/*\n  X: y')
})
afterAll(() => { rmSync(folder, { recursive: true, force: true }) })

describe('the service worker of a release', () => {
  it('is the same with one more day, with another board of a coming day, and without any', async () => {
    const before = await worker()
    put('daily/index.json', '{"first":"2026-12-21"}')
    put('daily/2026-12-21.json', 'one')
    put('judge/2026-12-21.json', 'its solutions')
    expect(await worker()).toBe(before)
    put('daily/2026-12-21.json', 'another')
    expect(await worker()).toBe(before)
    // Any file of the game itself makes a new release
    put('assets/index-1.js', 'export { }')
    expect(await worker()).not.toBe(before)
  })
  it('names the files of the game, and neither the index of the days nor a solution', async () => {
    const text = await worker()
    expect(text).toContain('/assets/index-1.js')
    expect(text).not.toMatch(/judge|index\.json|\/daily\/2026/)
  })
})
