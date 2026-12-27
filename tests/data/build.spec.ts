import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { build, createServer } from 'vite'
import { FIRST_DAY, dateAt, pathOf, readDay, type DayFile } from '../../src/data/days.ts'
import { decode } from '../../src/engine/codec.ts'
import { conflictsOf } from '../../src/engine/shape.ts'
import { judgeOf, type ServerBoard } from '../../tools/make-server-boards.ts'
import { days } from '../../vite.config.ts'

/** A project with some of the real days, one of them missing in the middle. */
let root = ''
const dates = [0, 1, 3].map(dateAt), read = (path: string): string => readFileSync(join(root, path), 'utf8')
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'sudoku-days-'))
  for (const date of dates) cpSync(new URL(`../../${pathOf(date)}`, import.meta.url), join(root, pathOf(date)), { recursive: true })
  writeFileSync(join(root, 'daily/README.md'), 'not a day')
  writeFileSync(join(root, 'index.html'), '<p>the game</p>')
})
afterAll(() => { rmSync(root, { recursive: true, force: true }) })
const run = () => build({ configFile: false, root, logLevel: 'silent', plugins: [days(root)] })

describe('the build', () => {
  it('writes the file of each day as it is, and which days there are', async () => {
    await run()
    expect(readdirSync(join(root, 'dist/daily')).sort()).toEqual([...dates.map(date => `${date}.json`), 'index.json'])
    for (const date of dates) expect(read(`dist/daily/${date}.json`)).toBe(read(pathOf(date)))
    expect(JSON.parse(read('dist/daily/index.json'))).toEqual({ first: FIRST_DAY, last: dateAt(3), gaps: [dateAt(2)] })
  })
  it('writes what the server judges with beside them: givens, solution, effort and tier of every rung', async () => {
    await run()
    expect(readdirSync(join(root, 'dist/judge')).sort()).toEqual(dates.map(date => `${date}.json`))
    for (const date of dates) {
      const { boards } = JSON.parse(read(pathOf(date))) as DayFile, judged = JSON.parse(read(`dist/judge/${date}.json`)) as ServerBoard[]
      expect(judged.map(([givens, , effort, tier]) => [givens, effort, tier])).toEqual(boards.map(({ givens, effort, tier }) => [givens, effort, tier]))
      for (const [givens, solution] of judged) {
        const { shape, grid } = decode(solution)!
        expect([grid.includes(0), conflictsOf(shape, grid).size]).toEqual([false, 0])
        expect([...givens].every((sign, cell) => sign === '.' || sign === solution[cell])).toBe(true)
      }
    }
  })
  it('puts no solution anywhere else', async () => {
    await run()
    const solutions = dates.flatMap(date => (JSON.parse(read(`dist/judge/${date}.json`)) as ServerBoard[]).map(([, solution]) => solution))
    for (const file of readdirSync(join(root, 'dist'), { recursive: true, withFileTypes: true })) {
      if (!file.isFile() || file.parentPath.endsWith('judge')) continue
      const text = readFileSync(join(file.parentPath, file.name), 'utf8')
      expect(solutions.filter(solution => text.includes(solution)), file.name).toEqual([])
    }
  })
  it('stops at a file that is no day, and at a board that nobody can judge', async () => {
    const path = join(root, pathOf(dateAt(2))), day = readDay(JSON.parse(read(pathOf(FIRST_DAY))), FIRST_DAY), date = dateAt(2)
    try {
      for (const wrong of ['{', JSON.stringify(day), JSON.stringify({ ...day, date, boards: day.boards.map(board => (board.rung === 4 ? { ...board, givens: `1${'.'.repeat(80)}` } : board)) })]) {
        writeFileSync(path, wrong)
        await expect(run(), wrong.slice(0, 20)).rejects.toThrow()
      }
    } finally { rmSync(path) }
  })
})

it('a step of the calibration is a new release of two small files, and the rest of the game stays as it is', async () => {
  const project = fileURLToPath(new URL('../..', import.meta.url)), folders: string[] = []
  /** The game itself, by its own settings, with these factors. */
  async function game(factors: Record<string, number>): Promise<Map<string, string>> {
    const folder = mkdtempSync(join(tmpdir(), 'sudoku-step-'))
    folders.push(folder)
    const step = { name: 'step', enforce: 'pre' as const, load: (id: string) => (id.endsWith('/src/data/calibration.json') ? JSON.stringify({ day: FIRST_DAY, factors }) : null) }
    await build({ root: project, configFile: join(project, 'vite.config.ts'), logLevel: 'silent', build: { outDir: folder, emptyOutDir: true }, plugins: [step] })
    const files = readdirSync(folder, { recursive: true, withFileTypes: true }).filter(file => file.isFile()).map(file => join(file.parentPath, file.name))
    return new Map(files.map(path => [path.slice(folder.length + 1).replaceAll('\\', '/'), readFileSync(path, 'latin1')]))
  }
  try {
    // At the same time, so that nobody who works in this folder comes between them
    const [before, after] = await Promise.all([game({}), game({ '9-5': 1.0471 })])
    expect(after.get('calibration.js')).toContain('1.0471')
    expect([...after].filter(([name, content]) => before.get(name) !== content).map(([name]) => name).sort()).toEqual(['calibration.js', 'sw.js'])
    expect([...before.keys()].filter(name => !after.has(name))).toEqual([])
    // Whoever opens the page gets it at once with the scripts, and the service worker keeps it with them
    expect(after.get('index.html')).toMatch(/<link rel="modulepreload"[^>]* href="\/calibration\.js">/)
    expect(after.get('sw.js')).toContain('/calibration.js')
  } finally { for (const folder of folders) rmSync(folder, { recursive: true, force: true }) }
}, 60_000)

describe('what the server judges with', () => {
  const day = (): DayFile => JSON.parse(readFileSync(new URL(`../../${pathOf(FIRST_DAY)}`, import.meta.url), 'utf8')) as DayFile
  it.each<[string, (boards: DayFile['boards']) => void, RegExp]>([
    ['two solutions', boards => { boards[2]!.givens = `${'.'.repeat(80)}1` }, /2026-12-21 rung 3 has more than one solution/],
    ['no solution', boards => { boards[2]!.givens = `11${'.'.repeat(79)}` }, /rung 3 has no solution/],
    ['another shape', boards => { boards[9]!.givens = boards[0]!.givens }, /rung 10 is no board of its shape/],
    ['no effort', boards => { boards[0]!.effort = 0 }, /rung 1 has no effort/],
    ['no tier', boards => { boards[11]!.tier = NaN }, /rung 12 has no tier/],
  ])('is not written for a board with %s', (_name, spoil, message) => {
    const file = day()
    spoil(file.boards)
    expect(() => judgeOf(file)).toThrow(message)
  })
})

describe('the dev server', () => {
  it('gives out the days, and says that there is no file where there is none; a solution least of all', async () => {
    const server = await createServer({ configFile: false, root, logLevel: 'silent', plugins: [days(root)], server: { port: 0, host: '127.0.0.1' }, cacheDir: join(root, '.vite') })
    try {
      await server.listen()
      const { port } = server.httpServer!.address() as { port: number }, ask = (path: string) => fetch(`http://127.0.0.1:${port}${path}`)
      expect(await (await ask(`/daily/${FIRST_DAY}.json`)).text()).toBe(read(pathOf(FIRST_DAY)))
      expect(await (await ask('/daily/index.json?x')).json()).toMatchObject({ first: FIRST_DAY, last: dateAt(3) })
      for (const path of [`/daily/${dateAt(2)}.json`, '/daily/2020-01-01.json', '/daily/README.json', `/judge/${FIRST_DAY}.json`, '/judge/index.json']) expect((await ask(path)).status, path).toBe(404)
      expect(await (await ask('/daily')).text()).toContain('the game')
    } finally { await server.close() }
  })
})

it('leaves nothing of a day in the project itself', () => {
  mkdirSync(join(root, 'nothing'), { recursive: true })
  expect(existsSync(new URL('../../public/daily', import.meta.url))).toBe(false)
  expect(existsSync(new URL('../../public/judge', import.meta.url))).toBe(false)
})
