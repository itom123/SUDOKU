// Runs a tool on the first eight logical processors at low priority. Core 5 (logical 10 and 11) of the build PC is faulty under load.
// Others work on this PC too. So all heavy runs of a checkout share few places: one for a browser, one for everything else. Whoever
// comes later waits. What a run starts itself belongs to it and does not wait again. On other machines the tool just runs.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2), here = process.platform === 'win32', line = args.join(' ')
const PLACES = { browser: 1, work: 1 }, WORKERS = 2, HOUR = 3_600_000
const lane = /playwright|audit|shot|gates|film|look/i.test(line) ? 'browser' : 'work'
const stays = /serve|proxy|worker[\\/]test[\\/]dev|vite\.js(?!.* build)/i.test(line) && !/ test\b/.test(line) // a server would keep its place for ever
/** All worktrees share the places of the checkout that they came from: a worktree has a file .git that names it. */
function home() {
  const root = fileURLToPath(import.meta.url).split(/[\\/]scratch[\\/]/)[0].replace(/[\\/]tools[\\/][^\\/]*$/, '')
  try { return /^gitdir: (.+?)[\\/]\.git[\\/]worktrees[\\/]/.exec(fs.readFileSync(path.join(root, '.git'), 'utf8'))?.[1] ?? root } catch { return root }
}
const folder = path.join(home(), 'scratch', '.queue')

const isAlive = pid => { try { process.kill(pid, 0); return true } catch (error) { return error.code === 'EPERM' } }
/** Takes a free place, or one that a run left behind when it was stopped. */
function take() {
  for (let n = 1; n <= PLACES[lane]; n++) {
    const place = path.join(folder, `${lane}-${n}`)
    try {
      const pid = Number(fs.readFileSync(place, 'utf8')), age = Date.now() - fs.statSync(place).mtimeMs
      if (pid ? !isAlive(pid) || age > HOUR : age > 10_000) fs.rmSync(place, { force: true })
    } catch { /* nobody is there */ }
    try { fs.writeFileSync(place, String(process.pid), { flag: 'wx' }); return place } catch { /* somebody is */ }
  }
  return null
}

let place = null
if (here && !process.env.CI && !process.env.SUDOKU_HAS_PLACE && !stays) {
  fs.mkdirSync(folder, { recursive: true })
  const end = Date.now() + HOUR
  for (let told = false; !(place = take()) && Date.now() < end; told = true) {
    if (!told) console.error(`safe-run: waits for a free place (${lane}); other runs of this project come first`)
    await new Promise(resolve => setTimeout(resolve, 500 + Math.random() * 500))
  }
}
const leave = () => { try { if (place && fs.readFileSync(place, 'utf8') === String(process.pid)) fs.rmSync(place) } catch { /* gone already */ } }
process.on('exit', leave)
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(1))

const few = n => String(Math.min(WORKERS, Number(n) || WORKERS))
const words = here && !process.env.CI ? args.map((word, i) => (args[i - 1] === '--workers' ? few(word) : word.replace(/^(--workers=)(\d+)$/, (_, name, n) => name + few(n)))) : args
const env = { ...process.env, SUDOKU_HAS_PLACE: '1', ...(here && !process.env.CI && { VITEST_MAX_WORKERS: '3' }) }
const child = here
  ? spawn('cmd.exe', ['/v:on', '/d', '/s', '/c', `"start "" /affinity 0xFF /belownormal /b /wait "${process.execPath}" ${words.map(a => `"${a}"`).join(' ')} & exit !errorlevel!"`], { stdio: 'inherit', windowsVerbatimArguments: true, env })
  : spawn(process.execPath, words, { stdio: 'inherit', env })
child.on('exit', code => process.exit(code ?? 1))
