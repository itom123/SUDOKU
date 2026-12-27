/**
 * Every sound of the game, made on the spot (docs/research/08-feel-progression.md, 6). The fifteen signs are the notes of a
 * pentatonic scale from A3 up, so that digits sound well in any order. Off at first; the page asks before it is switched on.
 */
import type { Shape } from '../../engine/shape.ts'

const STEPS = [0, 3, 5, 7, 10] // A C D E G
export const pitchOf = (digit: number): number => 220 * 2 ** ((STEPS[(digit - 1) % 5]! + 12 * Math.floor((digit - 1) / 5)) / 12)
/** High tones are played softer. */
const loudness = (pitch: number): number => 0.16 * Math.sqrt(220 / pitch)

let context: AudioContext | null = null, out: GainNode | null = null
/** Browsers let a page sound only from an act of the player on: call this there. */
export async function wake(): Promise<void> {
  if (!context) {
    if (typeof AudioContext === 'undefined') return
    context = new AudioContext({ latencyHint: 'interactive' })
    out = context.createGain()
    out.gain.value = 0.8
    out.connect(context.destination)
  }
  if (context.state !== 'running') await context.resume().catch(() => { /* no act of the player, or no device */ })
}

interface Tone { at?: number; attack?: number; decay?: number; gain?: number; to?: number }
/** One tone, times in ms. `to`: the pitch glides there. */
function voice(pitch: number, { at = 0, attack = 2, decay = 90, gain = loudness(pitch), to = 0 }: Tone = {}): void {
  if (!context || !out || context.state !== 'running') return
  const start = context.currentTime + at / 1000, peak = start + attack / 1000, end = peak + decay / 1000
  const source = context.createOscillator(), volume = context.createGain()
  source.type = 'triangle' // its overtones carry the low tones on small speakers
  source.frequency.setValueAtTime(pitch, start)
  if (to) source.frequency.exponentialRampToValueAtTime(to, end)
  volume.gain.setValueAtTime(0, start)
  volume.gain.linearRampToValueAtTime(gain, peak)
  volume.gain.exponentialRampToValueAtTime(0.0001, end) // never 0
  source.connect(volume)
  volume.connect(out)
  source.start(start)
  source.stop(end + 0.01)
}
const CHORD = [220, 329.63, 440]

export const sound = {
  digit: (digit: number) => voice(pitchOf(digit)),
  note: (digit: number) => voice(pitchOf(digit), { decay: 35, gain: loudness(pitchOf(digit)) * 0.35 }),
  erase: (digit: number) => voice(pitchOf(digit), { decay: 60, gain: loudness(pitchOf(digit)) * 0.5, to: pitchOf(digit) / 2 }),
  /** A row rises, a column falls, a box sounds at once. */
  row() { voice(659.26, { at: 90, decay: 160 }); voice(880, { at: 180, decay: 260 }) },
  col() { voice(880, { at: 90, decay: 160 }); voice(659.26, { at: 180, decay: 260 }) },
  box() { voice(440, { at: 90, decay: 260 }); voice(659.26, { at: 90, decay: 260 }) },
  all: (digit: number) => [0, 80, 160].forEach((at, i) => voice(pitchOf(digit), { at, decay: i < 2 ? 50 : 320 })),
  clash() { voice(392, { decay: 140, gain: 0.07 }); voice(415.3, { decay: 140, gain: 0.07 }) },
  /** The finished board: its middle row in pairs from both ends inwards, then the chord. */
  board(shape: Shape, digits: ArrayLike<number>, at = 0) {
    const steps = middleOf(shape, digits)
    steps.forEach((pair, i) => pair.forEach(digit => voice(pitchOf(digit), { at: at + i * 120, decay: 320 })))
    CHORD.forEach(pitch => voice(pitch, { at: at + steps.length * 120, attack: 20, decay: 1400, gain: 0.09 }))
  },
}
/** Where there is no middle row, the left digit comes from the row above the middle and the right one from the row below. */
export function middleOf({ n }: Shape, digits: ArrayLike<number>): number[][] {
  const above = Math.floor((n - 1) / 2) * n, below = Math.floor(n / 2) * n
  return Array.from({ length: Math.ceil(n / 2) }, (_, i) => (i === n - 1 - i ? [digits[above + i]!] : [digits[above + i]!, digits[below + n - 1 - i]!]))
}

/** Short patterns for a phone, in ms. A new one takes the place of the one before. */
export const BUZZ = { digit: [10], unit: [10, 40, 10], all: [10, 30, 10, 30, 10], clash: [30, 40, 30], board: [20, 60, 20, 60, 40] } as const
export function buzz(pattern: keyof typeof BUZZ): void { if ('vibrate' in navigator) navigator.vibrate([...BUZZ[pattern]]) }
