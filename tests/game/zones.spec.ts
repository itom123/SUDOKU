import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

it('dates and daily boards follow the wall clock in every time zone, over the changes to and from summer time and on journeys', () => {
  const { stdout, stderr } = spawnSync(process.execPath, [fileURLToPath(new URL('./zones.ts', import.meta.url))], { encoding: 'utf8' })
  expect(stdout, stderr).not.toBe('')
  const { zones, changes, faults } = JSON.parse(stdout) as { zones: number; changes: number; faults: string[] }
  expect(faults).toEqual([])
  expect([zones, changes > 20]).toEqual([14, true]) // the zones were really changed
}, 20_000)
