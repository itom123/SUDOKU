<template>
  <!-- From one board to the next: the mark of the finished one fills, and the ring turns on to the new one. It is the ring of the
       front page and stands where tools and keys will be, while the new board still lies covered by its figure. -->
  <div ref="root" class="play-ring" aria-hidden="true">
    <svg v-if="room.w" :viewBox="`${-room.w / 2} ${-room.cy} ${room.w} ${room.h}`"><g :transform="`scale(${room.s})`">
      <g ref="wheel" :style="{ transform: `rotate(${-end}deg)` }">
        <circle class="play-ring-line" :r="BASE - 10" />
        <path v-for="state in (['locked', 'open', 'started', 'done'] as const)" :key="state" class="play-ring-mark" :data-is="state" :d="drawing[state]" />
        <g v-if="fills" :transform="`rotate(${start})`"><path ref="rest" class="play-ring-mark" data-is="started" :d="bar" :style="{ transform: 'scaleY(0)', transformOrigin: `0 ${-reach(marks[from]!)}px` }" /></g>
        <path class="play-ring-caps" :d="drawing.caps" /><path class="play-ring-ticks" :d="drawing.ticks" />
        <text v-for="group in drawing.groups" :key="group.group" class="play-ring-group" :data-on="group.group === marks[to]!.group || undefined" :transform="`rotate(${group.at})`" :y="-BASE + 35">{{ group.group }}</text>
      </g>
      <path class="play-ring-needle" :d="`M0 ${-BASE - LONG - 6}l-6 -9h12z`" /><path class="play-ring-hair" :d="`M0 ${-BASE - LONG - 6}V${-HUB - 4}`" />
      <circle class="play-ring-hub" :r="HUB" /><text class="play-ring-next" :y="-(HUB + BELOW) / 2">{{ marks[to]!.id }}</text>
    </g></svg>
  </div>
</template>
<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { STAGES } from '../../data/boards.ts'
import { stateOf } from '../app/session.ts'
import { BASE, HUB, LONG, drawRing, reach, shortWay, stepFor, type RingMark } from '../instrument/ring.ts'
import { curveOf, timeOf } from '../motion/still.ts'

/** Two boards of the campaign. `fills`: the first one was finished for the first time just now. */
const props = defineProps<{ last: string; next: string; fills: boolean }>()

/** A mark is as long as its board is hard, as on the front page. */
const work = STAGES.map(stage => Math.log(stage.effort)), least = Math.min(...work), most = Math.max(...work)
const marks = STAGES.map(({ id, level }, i): RingMark => ({ id, group: level, length: most > least ? (work[i]! - least) / (most - least) : 1, state: stateOf(id) }))
const at = (id: string) => Math.max(0, marks.findIndex(mark => mark.id === id)), from = at(props.last), to = at(props.next)
const step = stepFor(marks.length), drawing = drawRing(marks, step), bar = drawRing([{ ...marks[from]!, state: 'started' }], step).started
const start = from * step, end = shortWay(start, to * step)

/** As on the front page the middle of the ring lies under the lower edge; the ring is as large as the room allows. */
const BELOW = 56, OVER = 15
const root = ref<HTMLElement | null>(null), wheel = ref<SVGGElement | null>(null), rest = ref<SVGPathElement | null>(null), box = reactive({ w: 0, h: 0 })
const room = computed(() => { const s = Math.min(box.w / 390, (box.h - 4) / (BASE + LONG + OVER - BELOW)); return { ...box, s, cy: box.h + BELOW * s } })

/** What is left of the mark runs out, and then the ring turns. The whole of it takes as long as the ring of the front page needs to grow. */
onMounted(async () => {
  Object.assign(box, { w: root.value!.clientWidth, h: root.value!.clientHeight })
  await nextTick()
  const first = props.fills ? timeOf('slide') : 0
  rest.value?.animate({ transform: ['scaleY(1)', 'scaleY(0)'] }, { duration: first, easing: curveOf('ease') })
  wheel.value?.animate({ transform: [`rotate(${-start}deg)`, `rotate(${-end}deg)`] }, { duration: timeOf('shut'), delay: first, easing: curveOf('ease'), fill: 'backwards' })
})
</script>
<style>
.play-ring { height: 100%; overflow: hidden; }
.play-ring > svg { width: 100%; height: 100%; }
.play-ring-line { fill: none; stroke: var(--ag-wall); vector-effect: non-scaling-stroke; }
.play-ring-mark { stroke-width: 1; fill: var(--ag-paper); stroke: var(--ag-ink); }
.play-ring-mark[data-is='locked'] { stroke: var(--ag-wall); }
.play-ring-mark[data-is='started'] { fill: var(--ag-zone); stroke: none; }
.play-ring-mark[data-is='done'] { fill: var(--ag-ink); stroke: none; }
.play-ring-caps { fill: none; stroke: var(--ag-ink); stroke-width: 2; }
.play-ring-ticks { fill: none; stroke: var(--ag-ink); }
.play-ring-group { fill: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), var(--ag-paper)); font-size: 16px; font-weight: 600; text-anchor: middle; dominant-baseline: central; }
.play-ring-group[data-on] { fill: var(--ag-ink); font-size: 20px; }
.play-ring-needle, .play-ring-hub { fill: var(--ag-ink); }
.play-ring-hair { fill: none; stroke: var(--ag-ink); stroke-dasharray: 1 3; }
.play-ring-next { fill: var(--ag-paper); font-size: 56px; font-weight: 600; letter-spacing: -0.06em; text-anchor: middle; dominant-baseline: central; }
</style>
