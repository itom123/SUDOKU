<template>
  <!-- Five marks, the AG mark on the axis. Each shows its own reading instead of a word. The line under the chosen one slides to the next, and
       a mark that has just been chosen draws itself once: the leaf of the day falls, the corners join up, the bars rise. In no frame is it empty.
       A page that has no mark of its own shows the way back in the first place. -->
  <nav class="top-marks" :aria-label="t('marks')">
    <a v-if="above" class="ink-press" :href="above" :aria-label="t('back')" :title="t('back')" @click.prevent="back(above)"><Icon class="ink-go" data-to="back" name="chevronLeft" :size="24" /><small>{{ t('back') }}</small></a>
    <a v-else class="ink-press" href="/daily" :aria-current="here === 'daily' ? 'page' : undefined" :aria-label="listed(t('daily'), t(played ? 'days.done' : 'days.left'))" :title="t('daily')" :data-arrive="answers === 'daily' || undefined"><svg width="24" height="24" viewBox="0 0 24 24"><path d="M1.75 1.75h20.5v20.5h-20.5z" fill="none" stroke="currentColor" stroke-width="1.5" /><g class="top-marks-leaf ink-rise" data-from="above" :data-full="played || undefined"><path d="M1.75 1.75h20.5v20.5h-20.5z" /><text x="12" y="12.5">{{ date }}</text></g></svg><small>{{ t('markDaily') }}</small><i v-if="!played" class="top-marks-attention" :data-zone="zoneOf(rungFor(today).rung)" /></a>
    <a class="ink-press" href="/lessons" :aria-current="here === 'lessons' ? 'page' : undefined" :aria-label="t('lessons')" :title="t('lessons')" :data-arrive="answers === 'lessons' || undefined"><svg width="24" height="24" viewBox="0 0 24 24"><path d="M1 1h7v7h-7zM16 16h7v7h-7z" fill="currentColor" /><g fill="none" stroke="currentColor" stroke-width="1.5"><path d="M16.75 1.75h5.5v5.5h-5.5zM1.75 16.75h5.5v5.5h-5.5z" /><path v-for="(way, i) in JOINS" :key="way" class="ink-stroke" pathLength="1" :d="way" :style="{ '--wait': i / 3 }" /></g></svg><small>{{ t('lessons') }}</small></a>
    <a class="ink-press" href="/" :aria-current="here === 'home' ? 'page' : undefined" :aria-label="`AG_> ${t('game')}`" @click="glitchNow()"><AgMark :size="46" decorative /></a>
    <a class="ink-press" href="/ranking" :aria-current="here === 'ranking' ? 'page' : undefined" :aria-label="listed(t('rank.title'), ownRank ? t('rank.card', { n: ownRank }) : '')" :title="t('rank.title')" :data-arrive="answers === 'ranking' || undefined"><svg width="24" height="24" viewBox="0 0 24 24"><path v-for="(bar, i) in BARS" :key="bar" class="ink-rise" :d="bar" fill="currentColor" :style="{ '--wait': i / 2 }" /></svg><small>{{ t('rank.title') }}</small><b v-if="ownRank">{{ ownRank }}</b></a>
    <button class="ink-press" type="button" aria-haspopup="dialog" :aria-label="listed(t('settings'), attention ? t(attention) : '')" :title="listed(t('settings'), attention ? t(attention) : '')" @click="askSettings()"><svg width="24" height="24" viewBox="0 0 24 24"><path d="M1 5h22M1 12h22M1 19h22" stroke="currentColor" stroke-width="1.5" /><path :d="KNOBS" fill="currentColor" /></svg><small>{{ t('settings') }}</small><i v-if="attention" class="top-marks-attention" /></button>
    <span v-if="here" class="top-marks-line" :data-new="appears || undefined" :style="{ '--at': PLACES.indexOf(here) }" aria-hidden="true" />
  </nav>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { listed, t } from '../../i18n/index.ts'
import { attentionOf } from '../account/names.ts'
import AgMark from '../brand/AgMark.vue'
import { glitchNow } from '../brand/glitchClock.ts'
import { today } from '../level/days.ts'
import { zoneOf } from '../level/zone.ts'
import { timeOf } from '../motion/still.ts'
import Icon from '../parts/Icon.vue'
import { ownRank } from '../ranking/standing.ts'
import { back, howCome, route, type Route } from './router.ts'
import { askSettings, rungFor, session } from './session.ts'

const PLACES = ['daily', 'lessons', 'home', 'ranking'] as const
type Place = typeof PLACES[number]
const placeOf = (page: string): Place | null => PLACES.find(place => place === (page === 'months' ? 'daily' : page)) ?? null
/** The lines between the corners in the order in which they are drawn, round the clock; the bars; the knobs of the settings. */
const JOINS = ['M9.5 4.5h6', 'M19.5 9.5v6', 'M15.5 19.5h-6', 'M4.5 15.5v-6'], BARS = ['M2 12h5v10h-5z', 'M9.5 2h5v20h-5z', 'M17 7h5v15h-5z']
const KNOBS = 'M6 1.5h4v7h-4zM15 8.5h4v7h-4zM4 15.5h4v7h-4z'

/** The pages without a mark, and where each of them leads back to when it was the first one that was opened. A game with an icon of its own has no button of a browser for that. */
const ABOVE: Readonly<Partial<Record<Route['page'], string>>> = { record: '/ranking', certificate: '/record', open: '/', history: '/', about: '/' }

/**
 * The place under whose mark the player is: a page that has a mark, and no other. A level, a lesson and the game have a line of their
 * own in the place of the marks; as long as these are still seen, the line stays where it was.
 */
const here = ref(placeOf(route.value.page)), above = ref(ABOVE[route.value.page]), answers = ref<Place | null>(null), appears = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
watch(route, ({ page }) => {
  if (page === 'level' || page === 'lesson' || page === 'play') return
  above.value = ABOVE[page]
  const next = placeOf(page)
  appears.value = !here.value
  if (next !== here.value && howCome().how === 'on') {
    answers.value = next
    clearTimeout(timer)
    timer = setTimeout(() => { answers.value = null }, timeOf('shut'))
  }
  here.value = next
})
onBeforeUnmount(() => clearTimeout(timer))
const date = computed(() => Number(today.value.slice(8)))
const played = computed(() => session.archive.played.has(today.value))
/** Only what needs the player: a sign-in that has run out, boards that wait to be sent, or a browser that keeps nothing. The square is a colour; its words are in the name of the button. */
const attention = computed(() => attentionOf(session))
</script>
<style>
/* 78 apart, and further where the words are set larger in the browser. In a narrow window the longest one, of eight signs, still has a fifth of it. */
.top-marks { --ink-spread: calc(var(--ink-shut) - var(--ink-slide)); position: relative; flex: none; display: grid; grid-template-columns: repeat(5, minmax(44px, clamp(78px, 4.875rem, 96px))); justify-content: center; height: 60px; padding-top: 4px; }
.top-marks > :is(a, button) { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; }
.top-marks small { font-size: clamp(11px, 4.1vw, var(--ag-type-note)); line-height: var(--ag-lead-note); white-space: nowrap; }
@media (hover: hover) { .top-marks > :is(a, button):hover { background: var(--ag-hover); } }
.top-marks > :focus-visible { outline-offset: -2px; }
/* As wide as one mark, and so many marks further. */
.top-marks-line { position: absolute; grid-column: 1 / 2; inset: auto 0 2px; transform: translateX(calc(var(--at) * 100%)); pointer-events: none; transition: transform var(--ink-shut) var(--ag-ease); }
.top-marks-line::before { content: ''; display: block; width: 24px; margin-inline: auto; border-top: 2px solid; }
.top-marks-line[data-new]::before { animation: ink-from-axis var(--ink-slide) var(--ag-ease); }
/* Leaf and bars begin with a third of their height. */
.top-marks .ink-rise { --from: 0.34; }
/* The date alone: the signs of the mark on the axis are text too. */
.top-marks-leaf > path { fill: none; }
.top-marks-leaf > text { font-size: 12px; font-weight: 600; text-anchor: middle; dominant-baseline: central; fill: currentColor; }
.top-marks-leaf[data-full] > path { fill: currentColor; }
.top-marks-leaf[data-full] > text { fill: var(--ag-paper); }
.top-marks b { position: absolute; top: 6px; left: calc(50% + 14px); font-size: var(--ag-type-note); line-height: 12px; font-weight: var(--ag-weight-strong); }
.top-marks-attention { position: absolute; top: 8px; right: calc(50% - 18px); width: 6px; height: 6px; background: var(--ag-warn); }
/* The board of today waits: the square has the colour of its level, and is gone when the leaf is full. */
.top-marks-attention[data-zone] { right: calc(50% - 20px); background: var(--ag-zone); }
@media (max-height: 520px) { .top-marks { height: 48px; } .top-marks small { display: none; } .top-marks-attention[data-zone] { top: 11px; } }
/* A page to read is long, and a game with an icon of its own has no other way back. So under a finger they stay in sight there. What is read goes by
   under their paper, and a line says where; and what a link leads to comes to rest below them. */
@media (pointer: coarse) {
  .app:has(> .page) > .top-marks { position: sticky; z-index: 1; top: env(safe-area-inset-top); background: var(--ag-paper); box-shadow: 0 1px var(--ag-wall); }
  .app:has(> .page) > .top-marks::before { content: ''; position: absolute; inset: auto 0 100%; height: env(safe-area-inset-top); background: inherit; }
  html:has(.app > .page) { scroll-padding-top: calc(60px + env(safe-area-inset-top)); }
}
@media (pointer: coarse) and (max-height: 520px) { html:has(.app > .page) { scroll-padding-top: calc(48px + env(safe-area-inset-top)); } }
</style>
