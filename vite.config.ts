import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { indexOf, pathOf, readDay } from './src/data/days.ts'
import { offline } from './src/sw/plugin.ts'
import { judgeOf } from './tools/make-server-boards.ts'

const at = (path: string): string => fileURLToPath(new URL(path, import.meta.url))
/**
 * The boards of the days (docs/DAILY.md). The build writes /daily/YYYY-MM-DD.json and /daily/index.json for the browser, and
 * /judge/YYYY-MM-DD.json with the solutions for the Worker, which gives them to nobody. A file that is no day, or a board without
 * exactly one solution, stops the build. The dev server gives out the same files from where they lie, and never a solution.
 */
export function days(root = at('.')): Plugin {
  let out = ''
  const dates = (): string[] => readdirSync(join(root, 'daily'), { recursive: true }).flatMap(name => /^\d{4}[\\/](\d{4}-\d\d-\d\d)\.json$/.exec(String(name))?.[1] ?? []).sort()
  const read = (date: string): string => readFileSync(join(root, pathOf(date)), 'utf8'), index = (): string => JSON.stringify(indexOf(dates()))
  return {
    name: 'days',
    configResolved({ root, build: { outDir } }) { out = resolve(root, outDir) },
    configureServer({ middlewares }) {
      middlewares.use((request, response, next) => {
        const [, folder, name = ''] = /^\/(daily|judge)\/([^/?]+)\.json(?:\?|$)/.exec(request.url ?? '') ?? [], there = folder === 'daily' && (name === 'index' || dates().includes(name))
        if (!folder) return next()
        // Vite would answer with index.html where there is no file.
        response.writeHead(there ? 200 : 404, { 'Content-Type': 'application/json' }).end(there ? (name === 'index' ? index() : read(name)) : '')
      })
    },
    // Written and not emitted, or the build would name two files for each day that there ever was.
    writeBundle() {
      const write = (path: string, text: string): void => writeFileSync(join(out, path), text)
      for (const folder of ['daily', 'judge']) mkdirSync(join(out, folder), { recursive: true })
      for (const date of dates()) {
        const text = read(date)
        write(`judge/${date}.json`, JSON.stringify(judgeOf(readDay(JSON.parse(text), date))))
        write(`daily/${date}.json`, text)
      }
      write('daily/index.json', index())
    },
  }
}

export default defineConfig({
  // The dev server of port 5177 keeps its own cache, so that a test build beside it cannot invalidate it.
  cacheDir: process.env.SUDOKU_VITE_CACHE ?? 'node_modules/.vite',
  plugins: [vue(), days(), offline()],
  resolve: { alias: { '@': at('./src') } },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    // The factors of the calibration may move every night. In one of the scripts they would give it another name, and with it each script
    // that imports it: everybody would load more than half of the game again. So they are a file of their own, whose name stays.
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: 'calibration', test: /[\\/]src[\\/]data[\\/]calibration\.json$/ }] },
        chunkFileNames: ({ name }) => (name === 'calibration' ? '[name].js' : 'assets/[name]-[hash].js'),
      },
    },
  },
  server: { hmr: { overlay: false }, watch: { ignored: ['**/scratch/**', '**/docs/**', '**/.claude/**'] } },
  test: { include: ['tests/**/*.spec.ts', 'worker/test/**/*.spec.ts'], pool: 'threads', maxWorkers: 6 },
})
