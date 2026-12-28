<template>
  <main class="screen lessons" :data-zone="zoneOf(levelOf(id))">
    <h1 class="sr-only">{{ t('lessons') }}</h1>
    <Instrument :marks="marks" :at="at" :name="t(`family.${family.id}`)" :heading="t(`technique.${id}`)" :left="[t('lessonNumber', { n: at + 1 }), t('lessonsOf', { all: ORDER.length })]" :right="[RUNG[id].rating.toFixed(1), t('lessonRating')]"
      :hub="hub" :words="FAMILIES.map(f => t(`family.${f.id}`))" :score="{ value: String(finished), over: t('lessonsOf', { all: ORDER.length }) }"
      :label="t('lessons')" :spoken="listed(t(`technique.${id}`), t(`family.${family.id}`), done(id) ? t('lessonDone') : t('lessonFrom', { n: levelOf(id) }))" @turn="at = $event" @settle="seen = $event" @press="go(`/lessons/${id}`)">
      <template #figure><BoardFigure shape="9" :givens="figure?.pattern ?? ''" :written="figure?.falls" :faint="figure?.stands" ticks /></template>
    </Instrument>
  </main>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { FAMILIES, ORDER, levelOf, patternOf, positionsOf } from '../../data/lessons.ts'
import { RUNG } from '../../engine/logic/ladder.ts'
import type { TechniqueId } from '../../engine/logic/types.ts'
import { listed, t } from '../../i18n/index.ts'
import { go, type Route } from '../app/router.ts'
import { session } from '../app/session.ts'
import BoardFigure from '../instrument/BoardFigure.vue'
import Instrument, { type HubWords } from '../instrument/Instrument.vue'
import type { RingMark } from '../instrument/ring.ts'
import { keepLesson, lastLesson } from '../learn/place.ts'
import { zoneOf } from '../level/zone.ts'
import type { Part } from '../motion/transition.ts'

/** After a lesson that was done to its end the dial stands on the next one, and that has another figure. */
defineOptions({ parts: (other: Route): Part[] => (other.page === 'lesson' && other.id !== ORDER[lastLesson() ?? 0] ? [] : ['figure']) })

const done = (id: TechniqueId) => session.settings.lessons.includes(id), finished = computed(() => ORDER.filter(done).length)
/** The first lesson that is not done yet, unless the player comes back from one. */
const last = lastLesson(), at = ref(last !== null && ORDER[last] ? last : Math.max(0, ORDER.findIndex(id => !done(id))))
watch(at, keepLesson)
const id = computed(() => ORDER[at.value]!)
const familyOf = (id: TechniqueId) => FAMILIES.findIndex(f => (f.lessons as readonly TechniqueId[]).includes(id)), family = computed(() => FAMILIES[familyOf(id.value)]!)
const marks = computed<RingMark[]>(() => ORDER.map(lesson => ({ id: lesson, group: familyOf(lesson) + 1, length: (RUNG[lesson].rating - 1.2) / 7, state: done(lesson) ? 'done' : 'open' })))

/** The lesson of the figure and of the hub. While the ring turns, it is still the one before. */
const seen = ref(at.value), shown = computed(() => ORDER[seen.value]!)
const hub = computed((): HubWords => (done(shown.value) ? { word: t('lessonAgain'), line: t('lessonDone') } : { word: t('lessonLearn'), line: t('lessonFrom', { n: levelOf(shown.value) }) }))
/** The example of the lesson: the cells of its pattern are full, those that change are small, and the givens of the board are faint. */
const figure = shallowRef<{ pattern: string; falls: number[]; stands: number[] } | null>(null)
watch(shown, async now => {
  const [first] = await positionsOf(now).catch(() => [])
  if (!first || now !== shown.value) return
  const { step, givens } = first, cells = patternOf(first), falls = new Set([...step.drop, ...step.place].map(m => m.cell))
  figure.value = { pattern: Array.from(givens, (_, i) => (cells.has(i) ? '1' : '.')).join(''), falls: Array.from(givens, (_, i) => Number(falls.has(i))), stands: Array.from(givens, digit => Number(digit > 0)) }
}, { immediate: true })
</script>
<style>
/* On a wide window the large number says how many there are. */
.lessons .instrument-reading[data-wide] > .instrument-twin[data-side='left'] > span { display: none; }
</style>
