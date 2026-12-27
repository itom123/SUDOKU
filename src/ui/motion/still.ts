let query: MediaQueryList | undefined
/** The player has asked for no movement, or nobody looks: every end state stands at once. */
export function still(): boolean {
  if (typeof matchMedia === 'undefined' || document.hidden) return true
  return (query ??= matchMedia('(prefers-reduced-motion: reduce)')).matches
}
const read = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
/** "240ms" and "0.24s" are the same time. */
export const msOf = (text: string): number => (Number.parseFloat(text) || 0) * (/\dms$/.test(text) ? 1 : 1000)

export type Time = 'press' | 'small' | 'slide' | 'shut' | 'grow' | 'leave' | 'spread'
/** One of the times of motion.css in ms, for a movement that a script makes. 0 when nothing shall move. */
export const timeOf = (name: Time): number => (still() ? 0 : msOf(read(`--ink-${name}`)))
/** One of the three curves of tokens.css: for what travels, what enters and what leaves. */
export const curveOf = (name: 'ease' | 'ease-in' | 'ease-out'): string => read(`--ag-${name}`) || 'linear'
