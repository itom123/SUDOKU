/** A seeded generator (sfc32), so that every board can be made again from its seed. */
export interface Rng { (): number; int(below: number): number; shuffle<T>(list: T[]): T[] }

export function rng(seed: string | number): Rng {
  let h = 1779033703 ^ String(seed).length
  for (const sign of String(seed)) { h = Math.imul(h ^ sign.codePointAt(0)!, 3432918353); h = (h << 13) | (h >>> 19) }
  const part = () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return (h ^= h >>> 16) >>> 0 }
  let a = part(), b = part(), c = part(), d = part()
  const next = (() => {
    a |= 0; b |= 0; c |= 0; d |= 0
    const t = (a + b | 0) + d | 0
    d = d + 1 | 0; a = b ^ (b >>> 9); b = c + (c << 3) | 0; c = (c << 21) | (c >>> 11); c = c + t | 0
    return (t >>> 0) / 4294967296
  }) as Rng
  for (let i = 0; i < 12; i++) next()
  next.int = below => Math.floor(next() * below)
  next.shuffle = list => { for (let i = list.length - 1; i > 0; i--) { const j = next.int(i + 1); [list[i], list[j]] = [list[j]!, list[i]!] } return list }
  return next
}
