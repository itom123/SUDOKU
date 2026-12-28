import { glitchSign } from './glitchClock.ts'

/** The signs that stand in for a character. None is higher or deeper than a digit: $ and @ would run into the words over and under a large number. */
export const VALUE_SIGNS = '~!#%^'

/** One drawn character of a glitch frame: the character, and whether it is ASCII noise standing in for a changed one. */
export interface GlitchCell {
  char: string
  noise: boolean
}

/**
 * One frame of a value changing. `slice` draws the old value slipped right, `slice-back` the new value slipped left
 * (the logo's band slip, flattened to a sideways nudge: nothing ever moves vertically); `scramble` swaps the changed
 * characters for VALUE_SIGNS, fewer of them each frame, until the value resolves.
 */
export interface GlitchFrame {
  kind: 'slice' | 'scramble' | 'slice-back'
  cells: GlitchCell[]
  ms: number
}

/** About a quarter of a second in all: a flicker that reads as "changed", not an animation to wait for. */
export const GLITCH_VALUE_MS = [50, 55, 55, 55, 50] as const

function plain(text: string): GlitchCell[] {
  return Array.from(text, (char) => ({ char, noise: false }))
}

/**
 * The frames between two values, or none when nothing visible changed. Old and new are lined up from the right, so units
 * stay over units as a figure grows; a character counts as changed when it differs from the one under it (or nothing
 * was there). Spaces never turn into noise. The scramble resolves changed characters from the left.
 */
export function glitchFrames(previous: string, next: string, seed = 0): GlitchFrame[] {
  const chars = Array.from(next)
  const before = Array.from(previous)
  const changed: number[] = []
  chars.forEach((char, index) => {
    const old = before[before.length - (chars.length - index)]
    if (char.trim() !== '' && old !== char) changed.push(index)
  })
  if (!changed.length && previous === next) return []
  if (!changed.length) return [{ kind: 'slice-back', cells: plain(next), ms: GLITCH_VALUE_MS[4] }]

  const scramble = (frame: number, keep: number): GlitchCell[] => {
    const resolved = new Set(changed.slice(0, keep))
    return chars.map((char, index) => (changed.includes(index) && !resolved.has(index)
      ? { char: glitchSign(seed + frame * 7 + index, index, VALUE_SIGNS), noise: true }
      : { char, noise: false }))
  }
  return [
    { kind: 'slice', cells: plain(previous), ms: GLITCH_VALUE_MS[0] },
    { kind: 'scramble', cells: scramble(1, 0), ms: GLITCH_VALUE_MS[1] },
    { kind: 'scramble', cells: scramble(2, 0), ms: GLITCH_VALUE_MS[2] },
    { kind: 'scramble', cells: scramble(3, Math.ceil(changed.length / 2)), ms: GLITCH_VALUE_MS[3] },
    { kind: 'slice-back', cells: plain(next), ms: GLITCH_VALUE_MS[4] },
  ]
}

/** A value that was running comes to rest: it slips once to each side and never turns into noise, because it has been read already. */
export const landingFrames = (value: string): GlitchFrame[] =>
  [{ kind: 'slice', cells: plain(value), ms: GLITCH_VALUE_MS[0] }, { kind: 'slice-back', cells: plain(value), ms: GLITCH_VALUE_MS[4] }]
