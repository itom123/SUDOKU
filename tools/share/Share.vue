<template>
  <!-- The instrument with a board in its hub, half way through level 3. The mark and the word are twins of one width. -->
  <main class="share" data-zone="connect">
    <AgMark :size="240" decorative />
    <div class="share-ring">
      <svg viewBox="-350 -350 700 700" aria-hidden="true">
        <g :transform="`rotate(${-AT * step})`">
          <path class="share-shut" :d="ring.locked" /><path class="share-open" :d="ring.open" /><path class="share-now" :d="ring.started" />
          <path class="share-ink" :d="ring.done" /><path class="share-line" stroke-width="2" :d="ring.caps" /><path class="share-line" :d="ring.ticks" />
        </g>
        <path class="share-ink" :d="`M0 ${-reach(marks[AT]!) - 14}l-7 -10h14z`" />
        <circle class="share-ink" :r="HUB" />
      </svg>
      <BoardFigure :shape="board.shape" :givens="board.givens" :written="written" />
    </div>
    <p>Sudoku</p>
  </main>
</template>
<script setup lang="ts">
import { STAGES } from '../../src/data/boards.ts'
import AgMark from '../../src/ui/brand/AgMark.vue'
import BoardFigure from '../../src/ui/instrument/BoardFigure.vue'
import { HUB, drawRing, reach, stepFor, type RingMark } from '../../src/ui/instrument/ring.ts'

/** The board under the needle: 3-6. */
const AT = 29, board = STAGES[AT]!
const written = Array.from(board.givens, (_, i) => (Math.abs(Math.sin(i + 8) * 43758.5453) % 1 < 0.4 ? 1 : 0))
const work = STAGES.map(stage => Math.log(stage.effort)), least = Math.min(...work), most = Math.max(...work)
const marks: RingMark[] = STAGES.map(({ id, level, stage }, i) => ({
  id, group: level, length: (work[i]! - least) / (most - least),
  state: i < AT ? (i % 3 === 2 ? 'clean' : 'done') : i === AT ? 'started' : i < AT + 3 || stage === 1 ? 'open' : 'locked',
}))
const step = stepFor(marks.length), ring = drawRing(marks, step)
</script>
<style>
body { min-width: 0; overflow: hidden; }
.share { display: grid; grid-template-columns: 1fr 602px 1fr; align-items: center; justify-items: center; width: 1200px; height: 630px; }
.share > p { font-size: 64px; line-height: 1; font-weight: var(--ag-weight-strong); letter-spacing: -0.04em; }
.share-ring { display: grid; place-items: center; width: 100%; }
.share-ring > * { grid-area: 1 / 1; }
.share-ring > .board-figure { width: 38.5%; height: auto; color: var(--ag-paper); }
.share-ring path { vector-effect: non-scaling-stroke; }
.share-shut { fill: var(--ag-paper); stroke: var(--ag-wall); }
.share-open { fill: var(--ag-paper); stroke: var(--ag-ink); }
.share-now { fill: var(--ag-zone); }
.share-ink { fill: var(--ag-ink); }
.share-line { fill: none; stroke: var(--ag-ink); }
</style>
