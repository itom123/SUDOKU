<template>
  <!-- The finished board as a field of dots, opening from the cell that was filled last. -->
  <div ref="root" class="rings" aria-hidden="true"><canvas ref="canvas" /><span class="rings-last" :style="{ left: `${heart.x}px`, top: `${heart.y}px` }">{{ symbol(digits[last]!) }}</span></div>
</template>
<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { symbol } from '../../engine/codec.ts'
import { SHAPES, type ShapeKey } from '../../engine/shape.ts'
import { dark } from '../app/theme.ts'
import { easeOf, run } from '../instrument/growth.ts'
import { msOf, still } from '../motion/still.ts'
import { ringsOf } from './rings.ts'

const props = defineProps<{ shape: ShapeKey; digits: ArrayLike<number>; last: number }>()
const root = ref<HTMLElement | null>(null), canvas = ref<HTMLCanvasElement | null>(null)
const heart = reactive({ x: 0, y: 0 })
const PITCH = 10
let stop: (() => void) | undefined, watcher: ResizeObserver | undefined

function draw(open: number): void {
  const box = root.value!, view = canvas.value!, dpr = Math.min(3, devicePixelRatio || 1)
  const w = box.clientWidth, h = box.clientHeight, { n } = SHAPES[props.shape]
  if (!w || !h) return
  if (view.width !== Math.round(w * dpr) || view.height !== Math.round(h * dpr)) { view.width = Math.round(w * dpr); view.height = Math.round(h * dpr) }
  // The heart stands where the last cell stood, but not at the very edge, and in a low field in its middle; in a wide field not in the outer quarters either, where its rings would be nothing but upright stripes.
  const clamp = (at: number, room: number, far = 48) => { const edge = Math.min(far, room / 2); return Math.round(Math.min(room - edge, Math.max(edge, at)) / PITCH) * PITCH }
  heart.x = clamp((props.last % n + 0.5) / n * w, w, w > 1.6 * h ? w / 4 : 48); heart.y = clamp((Math.floor(props.last / n) + 0.5) / n * h, h)
  const far = Math.max(...[[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => Math.hypot(x! - heart.x, y! - heart.y))), rings = ringsOf(props.shape, props.digits, props.last)
  const pen = view.getContext('2d')!
  pen.setTransform(dpr, 0, 0, dpr, 0, 0)
  pen.clearRect(0, 0, w, h)
  pen.fillStyle = getComputedStyle(box).color
  pen.beginPath()
  for (let y = heart.y % PITCH - PITCH; y < h + PITCH; y += PITCH) for (let x = heart.x % PITCH - PITCH; x < w + PITCH; x += PITCH) {
    const share = Math.hypot(x - heart.x, y - heart.y) / far
    if (share > open) continue
    const edge = Math.min(1, (open - share) * 8), r = (0.5 + 4.5 * rings(share) ** 0.9) * (open >= 1 ? 1 : edge)
    pen.moveTo(x + r, y); pen.arc(x, y, r, 0, Math.PI * 2)
  }
  pen.fill()
}
onMounted(() => {
  const at = root.value!, whole = () => { stop = undefined; draw(1.2) }
  if (still()) whole()
  else {
    const ms = msOf(getComputedStyle(at).getPropertyValue('--ag-slow-02')), grows = easeOf('ease-in')
    stop = run(at, ms, t => draw(grows(t / ms) * 1.12), whole)
  }
  watcher = new ResizeObserver(() => { if (!stop) draw(1.2) })
  watcher.observe(at)
})
watch(dark, () => requestAnimationFrame(() => { if (!stop) draw(1.2) }))
onBeforeUnmount(() => { stop?.(); watcher?.disconnect() })
</script>
<style>
.rings { container-type: size; position: relative; overflow: hidden; background: var(--ag-ink); color: var(--ag-paper); }
.rings > canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.rings-last { position: absolute; translate: -50% -50%; display: grid; place-items: center; width: 44px; height: 44px; background: var(--ag-zone); box-shadow: 0 0 0 4px var(--ag-ink); color: #fff; font-size: 32px; line-height: 1; font-weight: 700; }
[data-zone='apps'] .rings-last, .rings-last[data-dark] { color: #000; }
/* A field that is lower than the square between two whole rows of dots would split it. There the dots stand alone. */
@container (height < 55px) { .rings-last { display: none; } }
</style>
