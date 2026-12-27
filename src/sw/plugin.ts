/**
 * The last step of a build: writes sw.js, the service worker of src/sw/worker.ts, together with the list of all files of
 * the release. In vite.config.ts: `import { offline } from './src/sw/plugin.ts'` and `plugins: [vue(), offline()]`.
 */
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, type Plugin } from 'vite'

/** Files by their address, each with the SHA-256 of its content. */
export type Files = Readonly<Record<string, string>>
export interface Release {
  version: string
  /** The script that the page starts. */
  entry: string
  /** Kept on the first visit. */
  core: Files
  /** Kept when they are first used. */
  later: Files
}

/** Read by servers, by robots and by a phone that puts the game on its home screen, never by the game. */
const NEVER = /^\/(?:_headers|share\.png|splash\/.*|.*\.(?:txt|xml|map))$/
/** The boards of the days and what the server judges them with. A new day is no new release, so they are as good as not there: days.ts keeps the boards. */
const DAYS = /^\/(?:daily|judge)\//
/** The fonts of one language and the icons for a home screen: most players need few of them or none. The names in other scripts are small and stand on pages of every language. */
const LATER = /^\/(?:fonts\/ag-(?!\w+-names)|icon-|apple-touch-icon)/

const hash = (content: string | Uint8Array): string => createHash('sha256').update(content).digest('base64')

function readRelease(directory: string, entry: string): Release {
  const core: Record<string, string> = {}, later: Record<string, string> = {}, all: string[] = []
  const names = readdirSync(directory, { recursive: true, withFileTypes: true }).filter(file => file.isFile())
    .map(file => join(file.parentPath, file.name).slice(directory.length).replaceAll('\\', '/')).filter(name => name !== '/sw.js' && !DAYS.test(name)).sort()
  for (const name of names) {
    const content = hash(readFileSync(directory + name))
    all.push(name, content) // also of what is not kept: the headers of a page are kept with it
    if (!NEVER.test(name)) (LATER.test(name) ? later : core)[name === '/index.html' ? '/' : name] = content
  }
  return { version: hash(all.join(' ')).replace(/\W/g, '').slice(0, 10), entry, core, later }
}

/** Writes sw.js for the built game in a folder. */
export async function writeWorker(folder: string, entry: string): Promise<void> {
  const directory = resolve(folder)
  await build({
    configFile: false, publicDir: false, logLevel: 'warn',
    define: { __RELEASE__: JSON.stringify(readRelease(directory, entry)) },
    build: {
      outDir: directory, emptyOutDir: false, target: 'es2022',
      rollupOptions: { input: fileURLToPath(new URL('./worker.ts', import.meta.url)), output: { format: 'iife', entryFileNames: 'sw.js' } },
    },
  })
}

export function offline(): Plugin {
  let directory = ''
  return {
    name: 'offline',
    apply: 'build',
    configResolved({ root, build: { outDir } }) { directory = resolve(root, outDir) },
    writeBundle: {
      order: 'post',
      sequential: true,
      async handler(_, bundle) {
        const start = Object.values(bundle).find(file => file.type === 'chunk' && file.isEntry && file.facadeModuleId?.endsWith('.html'))
        if (!start) throw new Error('No script starts index.html')
        await writeWorker(directory, `/${start.fileName}`)
      },
    },
  }
}
