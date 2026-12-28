import { expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import PenSign from '../../src/ui/play/PenSign.vue'

/** From where to where a filled path of straight lines reaches, across and down. A part without an area shows nothing when it is filled. */
function reachOf(path: string): { across: [number, number]; down: [number, number] } {
  const xs: number[] = [], ys: number[] = []
  for (const part of path.split(/(?=M)/)) {
    const points: [number, number][] = []
    for (const [, command, text] of part.matchAll(/([MLHV])([^A-Z]*)/g)) {
      const values = text!.trim().split(/[ ,]+/).map(Number), [x, y] = points.at(-1) ?? [0, 0]
      points.push(command === 'H' ? [values[0]!, y] : command === 'V' ? [x, values[0]!] : [values[0]!, values[1]!])
    }
    if (points.length < 3) continue
    xs.push(...points.map(([x]) => x))
    ys.push(...points.map(([, y]) => y))
  }
  return { across: [Math.min(...xs), Math.max(...xs)], down: [Math.min(...ys), Math.max(...ys)] }
}

it.each(['corner', 'centre'] as const)('the pencil of the pen %s fills its frame, so that sign and word stand in the middle of their tool', async pen => {
  const html = await renderToString(createSSRApp(PenSign, { pen })), [, path = ''] = / d="([^"]+)"/.exec(html) ?? []
  expect(reachOf(path)).toEqual({ across: [3, 21], down: [3, 21] })
})
