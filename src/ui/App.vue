<template>
  <!--
    The shell. A page is one file in src/ui/pages with <main> at its root and one <h1>. It gets the parameters of its route
    as props: LevelPage { level: number }, PlayPage { stage: string }, DailyPage { month?: string, day?: string },
    MonthsPage { month?: string }, LessonPage { id: string }, OpenPage { board?: string }. It must not read `route` itself: the page before stays on screen until the next one is
    loaded, and `route` has moved on by then. Another level, stage, month or lesson is a new page.
    The shell is a column: the five marks on top (not over a level, a lesson and the game, which have a line of their own), and
    <main> gets all the rest of the window. With the class "screen" it is exactly that high, without it the page can grow.
    The title of the tab is the text of the <h1>, and the focus goes there, unless the page has put it somewhere itself.
    A page that is left is uncovered or covered behind an edge (motion/transition.ts). What it has in common with others it names
    with defineOptions({ parts: [...] }) and marks with data-part; docs/MOTION.md says how.
  -->
  <div class="app">
    <a class="app-skip ink-button" href="#main" @click.prevent="toMain">{{ t('skip') }}</a>
    <TopMarks v-if="marked" data-part="marks" />
    <Failure v-if="failure" :kind="failure" />
    <component :is="shown.is" v-else-if="shown" :key="shown.key" v-bind="shown.props" />
    <First v-else :mark="!marked" />
    <i v-if="coming" class="coming ink-coming" aria-hidden="true" />
    <Sheets :playing="shown?.page === 'play' ? shown.props.stage as string : null" />
    <p class="sr-only" role="status">{{ notice?.text }}</p>
    <!-- The band stands while there is something to say. Its last words go with it. -->
    <div ref="toasts" class="toasts" :data-line="marked ? undefined : page" popover="manual" aria-hidden="true"><Transition name="toast" @after-leave="toasts?.hidePopover?.()"><p v-show="notice" class="toast"><span v-if="said" :key="said.id" class="toast-words ink-slip" :style="said.first ? '--after: var(--ink-shut)' : undefined"><Icon v-if="said.icon" :name="said.icon" /><Sentence :text="said.text" /></span></p></Transition></div>
  </div>
</template>
<script setup lang="ts">
import '../styles/motion.css'
import { computed, nextTick, onErrorCaptured, shallowRef, useTemplateRef, watch, type Component } from 'vue'
import { localeTag, t } from '../i18n/index.ts'
import Sheets from './account/Sheets.vue'
import Failure from './app/Failure.vue'
import First from './app/First.vue'
import { halts } from './app/Halt.vue'
import { howCome, route, wayOf, type Route } from './app/router.ts'
import { sheet } from './app/session.ts'
import { notice, type Toast } from './app/toast.ts'
import TopMarks from './app/TopMarks.vue'
import { pageCame } from './app/twice.ts'
import { startPress } from './motion/press.ts'
import { drown } from './motion/sheets.ts'
import { timeOf } from './motion/still.ts'
import { BRITTLE, changePage, type Part, type Parts, type Passage } from './motion/transition.ts'
import Icon from './parts/Icon.vue'
import Sentence from './parts/Sentence.vue'
import { PLACE } from './parts/words.ts'

startPress()

type Page = Route['page']
const files = import.meta.glob<{ default: Component }>('./pages/*Page.vue')
const loaded = new Map<Page, Component>()
async function load(page: Page): Promise<Component> {
  const file = files[`./pages/${page[0]!.toUpperCase()}${page.slice(1)}Page.vue`] ?? files['./pages/MissingPage.vue']!
  const { default: is } = await file()
  loaded.set(page, is)
  return is
}

interface Shown { key: string; page: Page; is: Component; props: Record<string, unknown>; route: Route; path: string }
const shown = shallowRef<Shown | null>(null)
const failure = shallowRef<'load' | 'stop' | null>(null)
/** The address has moved on, and the file of its page is still on the way. */
const coming = shallowRef(false)
const page = computed(() => (shown.value ?? route.value).page)
const OWN_LINE: readonly Page[] = ['level', 'lesson', 'play']
const marked = computed(() => failure.value !== null || halts.value > 0 || !OWN_LINE.includes(page.value))

/** These scroll; all others fit the window. */
const LONG: readonly Page[] = ['history', 'about']
/** On a wide window the figure of a dial lies in its hub: ink, and a third as large as a board. The one cannot turn into the other. */
const BOARDS: readonly Page[] = ['play', 'lesson'], DIALS: readonly Page[] = ['home', 'daily', 'lessons'], wide = matchMedia('(min-width: 560px) and (min-aspect-ratio: 11 / 10)')
/** What a page has in common with another one. */
function partsOf(is: Component, other: Route): readonly Part[] { const { parts = [] } = is as { parts?: Parts }; return typeof parts === 'function' ? parts(other) : parts }
/** Behind which edge the page changes, and what goes from the one to the other. Null: at once. */
function passageTo(to: Route, is: Component): Passage | null {
  const last = shown.value, way = last && wayOf(last.route, to), { how, pressed, drawn } = howCome()
  if (!way || drawn || failure.value || (BRITTLE && [last.page, to.page].some(page => LONG.includes(page)))) return null
  // A sheet lies over the page, or sinks there still. A part that went alone would jump in front of it, so all of it goes behind the edge.
  const free = !document.querySelector('.sheet-room')
  if (free && how === 'on' && to.page === 'play') {
    const hub = [...document.querySelectorAll('.instrument-hub, .halt-hub')].find(button => button.checkVisibility())
    if (hub) return { way: 'open', hub }
  }
  const theirs = free ? partsOf(is, last.route) : [], parts = partsOf(last.is, to).filter(part => theirs.includes(part) && !(part === 'figure' && wide.matches && BOARDS.includes(last.page) && DIALS.includes(to.page)))
  // Under a notice the marks are not seen.
  if (free && marked.value && !OWN_LINE.includes(to.page) && !notice.value) parts.push('marks')
  return how === 'back' || how === 'forward' ? { way: how === 'back' ? 'back' : 'deeper', parts, left: last.path } : { way, parts, pressed }
}
async function show(to: Route) {
  const { page, ...props } = to, key = JSON.stringify(to), first = !shown.value, { how, y } = howCome()
  coming.value = false
  if (shown.value?.key === key && !failure.value) return
  let is = loaded.get(page)
  if (!is) {
    coming.value = true
    // A sheet that has led here goes with the old page. When the new one is not here soon, the sheet goes before.
    const late = setTimeout(() => { if (!first && route.value === to) sheet.value = null }, timeOf('shut'))
    try { is = await load(page) } catch (error) { console.error(error); if (route.value === to) { failure.value = 'load'; coming.value = false } return } finally { clearTimeout(late) }
  }
  if (route.value !== to) return
  // The ticks go before a picture is taken of the page.
  if (coming.value) { coming.value = false; await nextTick() }
  const now = { key, page, is, props, route: to, path: location.pathname + location.hash }
  await changePage(async () => {
    if (route.value !== to) return
    if (!first) sheet.value = null
    drown()
    failure.value = null
    shown.value = now
    await nextTick()
    pageCame()
    if (location.hash && !y) document.getElementById(location.hash.slice(1))?.scrollIntoView()
    else if (!first || y) scrollTo(0, how === 'on' ? 0 : y)
    if (!first) land()
  }, passageTo(to, is))
  if (route.value === to) name()
}
watch(route, show, { immediate: true })

/** The focus follows to the new page, so that a screen reader reads its name and Tab goes on from there. */
function land() {
  const main = document.querySelector('main'), title = main?.querySelector('h1')
  if (!title || main!.contains(document.activeElement)) return
  title.tabIndex = -1
  title.focus({ preventScroll: true })
}
function toMain() {
  const main = document.querySelector('main')
  if (main) { main.tabIndex = -1; main.focus() }
}
function name() {
  const title = document.querySelector('main h1')?.cloneNode(true) as HTMLElement | undefined
  title?.querySelectorAll('[aria-hidden=true]').forEach(part => part.remove())
  const words = shown.value?.page === 'home' && !failure.value ? '' : title?.textContent?.replaceAll(PLACE, '').replace(/\s+/g, ' ').trim()
  document.title = `${words ? `${words} · ` : ''}AG_> ${t('game')}`
  document.querySelector('link[rel=canonical]')?.setAttribute('href', `https://sudoku.a-v-a-n-t-g-a-r-d-e.com${location.pathname}`)
}
watch(localeTag, tag => { document.documentElement.lang = tag; void nextTick(name) }, { immediate: true })
// A page that cannot come says so like any other page: with its title in the tab, and with the focus on it.
watch(failure, async now => { await nextTick(); if (now) land(); name() })

/** What breaks while a page is built or drawn takes the page away. An act that fails leaves it: the player can go on. */
onErrorCaptured((error, _part, where) => {
  console.error(error)
  if (/setup function|render function|component update|runtime-(0|1|15)$/.test(where)) { sheet.value = null; failure.value = 'stop' }
  return false
})

// Paper has another shape than the window; the styles for print need to know that of the page.
addEventListener('beforeprint', () => {
  const box = document.querySelector('.app > .screen')?.getBoundingClientRect(), { style } = document.documentElement
  if (box) { style.setProperty('--screen-w', `${box.width}px`); style.setProperty('--screen-h', `${box.height}px`) }
})

/** What stands on the band. `first`: the band comes with it, so the words land when the band does. */
const said = shallowRef<Toast & { first: boolean } | null>(null)
const toasts = useTemplateRef('toasts')
watch(notice, (now, before) => { if (now) said.value = { ...now, first: !before } })
// A popover stands above an open dialog; it is raised anew with each notice.
watch(notice, now => { const box = toasts.value; if (!now || !box?.showPopover) return; if (box.matches(':popover-open')) box.hidePopover(); box.showPopover() }, { flush: 'post' })

// The other pages are small. Once the first one stands they are fetched, and every change of page is then immediate.
if (import.meta.env.PROD && !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData) {
  const fetchAll = () => Object.values(files).forEach(file => file().catch(() => { /* asked for again when it is needed */ }))
  const once = watch(shown, () => { once(); setTimeout(fetchAll, 1500) })
}
</script>
<style>
/* The frame itself stands in base.css. One screen has no scroll bar, so no room is kept for one. */
html:has(.app > .screen) { scrollbar-gutter: auto; }
@media (max-height: 360px) { .app > .play { overflow-y: auto; } }
/* On paper a page is without its marks. The game and the certificate have a sheet of their own; any other screen keeps the height of one sheet. */
@media print {
  .app > :is(.app-skip, .top-marks, .toasts, .coming) { display: none; }
  .app:has(> .screen) { height: auto; min-height: 0; overflow: visible; }
  .app > .screen:not(.play, .certificate) { flex: none; width: 100%; height: 100vh; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  /* What a script has measured for the window keeps the shape of the window, and is made as small as the sheet asks for. */
  .app > .screen:is(.home, .daily, .months, .lessons, .lesson) { width: var(--screen-w, 100vw); height: var(--screen-h, 100vh); transform-origin: 0 0; transform: scale(min(1, tan(atan2(100vw, var(--screen-w, 100vw))), tan(atan2(100vh, var(--screen-h, 100vh))))); }
}
.app > .app-skip { --high: 48px; position: fixed; z-index: 60; top: var(--ag-space-03); left: 50%; transform: translate(-50%, -200%); }
.app > .app-skip:focus { transform: translate(-50%, 0); }
:is(h1, h2, main)[tabindex='-1']:focus-visible { outline: none; }
/* A page that is not here after a moment: ticks run along the upper edge as along a ruler, until it stands. */
.coming { position: fixed; z-index: 55; inset: env(safe-area-inset-top) 0 auto; height: 9px; pointer-events: none; forced-color-adjust: none; --tick: var(--ag-ink) 0 1px, transparent 1px; background: repeating-linear-gradient(90deg, var(--tick) 8px) 0 0 / 100% 4px no-repeat, repeating-linear-gradient(90deg, var(--tick) 40px); }
/* A short notice: a band of ink from edge to edge, as high as the top line, which it covers whole and never in part. It comes from above,
   because below lie the hub, the keys and the thumb, and takes no press: what lies under it goes on working. */
.toasts[popover] { inset: 0 0 auto; width: 100%; max-width: none; height: auto; margin: 0; padding: 0; border: 0; background: none; overflow: visible; pointer-events: none; }
.toasts { --bar: 60px; }
.toast { display: flex; align-items: center; justify-content: center; min-height: calc(var(--bar) + env(safe-area-inset-top)); padding: env(safe-area-inset-top) 16px 0; background: var(--ag-ink); color: var(--ag-paper); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); font-weight: 600; text-align: center; }
/* The sign stands in the first line, close to its words, however many lines they take. */
.toast-words { text-wrap: balance; }
.toast-words > .icon { display: inline-block; margin-right: 8px; vertical-align: -3px; }
.toast-enter-active { transition: transform var(--ink-shut) var(--ag-ease-in); }
.toast-leave-active { transition: transform var(--ink-leave) var(--ag-ease-out); }
.toast-enter-from, .toast-leave-to { transform: translateY(-100%); }
@media (max-width: 359px) { .toast { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); } }
@media (forced-colors: active) { .toast { border-bottom: 2px solid; } }
/* A page with a top line of its own, and the game wherever it is played: a board of one's own lies over a page with marks. */
.toasts:is([data-line], .playing *) { --bar: 48px; }
/* The words that a game says in the place of its ruler begin 4 higher than that, where its top line is empty already. They are read under the band. */
.toasts:is([data-line='play'], .playing *) { --bar: 44px; }
@media (max-width: 359px) { .toasts:is([data-line='play'], .playing *) { --bar: 46px; } } /* a long name has a second line there, and the words are smaller */
@media (max-height: 559px) and (min-width: 560px) { .toasts:is([data-line], .playing *) { --bar: 44px; } }
@media (max-height: 520px) { .toasts:not([data-line], .playing *) { --bar: 48px; } }
@media (min-width: 600px) and (max-aspect-ratio: 1 / 1) { .toasts:is([data-line], .playing *) { --bar: 64px; } .toasts:is([data-line='play'], .playing *) { --bar: 60px; } }
/* A wide game and a wide lesson have no line on top. There the band fits into the free paper over the board, whose side is min(100dvh - 48px, 828px),
   and leaves 4 of it, so that it touches neither the board nor the name beside it. */
@media (min-width: 960px) and (min-height: 500px) and (min-aspect-ratio: 115 / 100) { .toasts:is([data-line='lesson'], .playing *) { --bar: clamp(20px, (100dvh - 836px) / 2, 48px); } }
/* As long as the focus stands on a mark, as after a sheet that was closed with a key, the band comes out from under the marks and covers none of them. */
.top-marks:has(:focus-visible) ~ .toasts { top: calc(var(--bar) + env(safe-area-inset-top)); overflow: clip; }
.top-marks:has(:focus-visible) ~ .toasts > .toast { min-height: var(--bar); padding-top: 0; }
</style>
