/** Lines on the board of a lesson that draw themselves along their way. */
import { still } from '../motion/still.ts'

const SVG = 'http://www.w3.org/2000/svg'
let last = 0
/** The parts of a path that begin with a move of the pen. */
export const strokesOf = (path: Element | null | undefined): string[] => path?.getAttribute('d')?.match(/M[^M]*/g) ?? []
/** The links of a chain in its order: the strong ones and the weak ones are two paths. If one of them has no line, all strong ones come first. */
export function chainOf(links: readonly { strong: boolean }[], strong: readonly string[], weak: readonly string[]): string[] {
  if (strong.length + weak.length !== links.length) return [...strong, ...weak]
  let s = 0, w = 0
  return links.map(link => (link.strong ? strong[s++] : weak[w++])!)
}
/**
 * Draws the `fresh` strokes one after the other, while the `old` ones stand. The paths belong to the picture of the board, and nothing in
 * them is touched: a mask lies over them as long as it takes. What comes back ends it.
 */
export function trace(paths: readonly (SVGPathElement | null)[], old: readonly string[], fresh: readonly string[]): () => void {
  const own = paths.filter(path => path !== null), svg = own[0]?.ownerSVGElement
  if (still() || !svg || !fresh.length) return () => { /* nothing moves */ }
  const mask = document.createElementNS(SVG, 'mask'), name = `trace-${++last}`
  const set = (element: Element, all: Record<string, string>) => { for (const [key, value] of Object.entries(all)) element.setAttribute(key, value) }
  set(mask, { id: name, maskUnits: 'userSpaceOnUse', x: '0', y: '0', width: '100%', height: '100%', 'data-arrive': '' })
  for (const [i, d] of [...old, ...fresh].entries()) {
    const line = document.createElementNS(SVG, 'path'), turn = i - old.length
    set(line, { d, fill: 'none', stroke: '#fff', 'stroke-width': '8' })
    if (turn >= 0) set(line, { class: 'ink-stroke', pathLength: '1', style: `--wait: ${fresh.length > 1 ? turn / (fresh.length - 1) : 0}` })
    mask.append(line)
  }
  svg.append(mask)
  for (const path of own) path.style.mask = `url(#${name})`
  const end = () => { if (!mask.isConnected) return; mask.remove(); for (const path of own) if (path.style.mask.includes(name)) path.style.mask = '' }
  void Promise.allSettled(mask.getAnimations({ subtree: true }).map(line => line.finished)).then(end)
  return end
}
