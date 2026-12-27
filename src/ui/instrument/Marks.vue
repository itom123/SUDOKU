<template>
  <!-- The marks of a ring, those of one kind in one path. When the ring comes they rise out of it, each at its turn; those of a ring that
       it takes the place of, as a month after a month, go back into it first. What was done since the player saw this ring last fills with
       ink in front of him. -->
  <path class="instrument-mark" data-is="locked" :d="drawn.locked" /><path class="instrument-mark" data-is="open" :d="drawn.open" />
  <path v-for="part in drawn.zones" :key="part.zone" class="instrument-mark" data-is="started" :data-zone="part.zone" :d="part.d" /><path class="instrument-mark" data-is="done" :d="drawn.done" />
  <path class="instrument-caps" :d="drawn.caps" /><path class="instrument-ticks" :d="drawn.ticks" />
</template>
<script lang="ts">
import type { MarkState, Placed } from './ring.ts'

/** A mark as it stands at one moment. Its angle is that from the needle. */
export type Standing = Placed & { out: number }
/** What the player saw of each ring last, by the name of the ring. */
const seen = new Map<string, ReadonlyMap<string, MarkState>>()
const isDone = (state: MarkState): boolean => state === 'done' || state === 'clean'
</script>
<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef } from 'vue'
import { land } from '../motion/feel.ts'
import { timeOf } from '../motion/still.ts'
import { easeOf, run, shareOf } from './growth.ts'
import { drawMarks, placed, type MarkPaths, type RingMark } from './ring.ts'

const props = defineProps<{
  marks: readonly RingMark[]; step: number
  /** By it the ring is known when it comes again. */
  name: string
}>()
const own = computed(() => placed(props.marks, props.step)), moved = shallowRef<MarkPaths | null>(null)
const drawn = computed(() => moved.value ?? drawMarks(own.value))

/** The others and one's own as long as something moves, and how far each has come. */
let all: () => readonly Placed[] = () => own.value, out = (_: number): number => 1, stop: (() => void) | undefined
/**
 * `turn`: the angle under the needle. `waits`: when the turn of a mark comes, in ms, by its angle from the needle; null when all stand
 * already. `stands`: after so many ms all of them do, and what was done begins to fill. `old`: the marks of the ring that stood here until now.
 */
function begin(host: Element, turn: number, waits: ((at: number) => number) | null, stands: number, old: readonly Standing[] = []): void {
  const others = old.map(one => ({ ...one, at: one.at + turn })), first = others.length
  const before = seen.get(props.name), news = new Map<number, MarkState>()
  own.value.forEach(({ mark }, i) => { const was = before?.get(mark.id); if (was && !isDone(was) && isDone(mark.state)) news.set(first + i, was) })
  if (!waits && !news.size) return

  const sinks = timeOf('small'), rises = timeOf('slide'), fills = timeOf('shut'), goes = easeOf('ease-out'), comes = easeOf('ease-in'), later = first ? sinks : 0
  const turns = [...others, ...own.value].map(({ at }) => waits?.(at - turn) ?? 0), order = [...news.keys()], gap = order.length > 1 ? timeOf('spread') / (order.length - 1) : 0
  all = () => [...others, ...own.value]
  stop?.()
  stop = run(host, stands + later + (order.length ? fills + gap * (order.length - 1) : 0), t => {
    out = i => (!waits ? 1 : i < first ? others[i]!.out * (1 - goes(shareOf(t, turns[i]!, sinks))) : comes(shareOf(t, later + (turns[i] ?? 0), rises)))
    moved.value = drawMarks(all(), { out, ink: i => (news.has(i) ? comes(shareOf(t, stands + later + gap * order.indexOf(i), fills)) : 1), was: i => news.get(i) })
  }, () => {
    halt()
    if (news.size) land()
  })
}
function halt(): void { stop = undefined; all = () => own.value; out = () => 1; moved.value = null }
/** Every mark as it stands now, for the ring that comes next. */
const standing = (turn: number): Standing[] => all().map((one, i) => ({ ...one, at: one.at - turn, out: out(i) })).filter(one => one.out > 0)
onBeforeUnmount(() => { stop?.(); seen.set(props.name, new Map(props.marks.map(({ id, state }) => [id, state]))) })
defineExpose({ begin, standing })
</script>
