<template>
  <Sheet ref="frame" :title="t(level === 'daily' ? 'daily' : level ? `set.${level}` : 'settings')" :back="level !== null" :page="level ?? 'top'" @back="level = null" @close="$emit('close')">
    <template v-if="!level">
      <button v-if="!session.player" type="button" class="sheet-line settings-account" data-two @click="askSignIn"><span><strong>{{ t('signIn') }}</strong><small :data-warn="attention ? '' : undefined">{{ t(attention ?? 'syncGuest') }}</small></span><Icon class="ink-go" name="chevronRight" flush="right" /></button>
      <div v-else class="sheet-line settings-account" data-two><span><strong>{{ session.player.displayName }}</strong><small :data-warn="attention ? '' : undefined">{{ t(attention ?? (session.sync === 'saving' ? 'syncSaving' : 'syncSaved')) }}</small></span>
        <button v-if="session.sync === 'signed-out'" type="button" class="text-button settings-act" @click="askSignIn">{{ t('signInAgain') }}</button><button v-else type="button" class="text-button settings-act" @click="askLeave">{{ t('signOut') }}</button></div>
      <!-- A sign-in that has ended leaves the data of the account here. There is a way to take them out without signing in again. -->
      <button v-if="session.player && session.sync === 'signed-out'" type="button" class="sheet-line" @click="askLeave">{{ t('signOut') }}<Icon name="logout" flush="right" /></button>
      <a class="sheet-line" href="/record" @click="stay">{{ t('record') }}<span class="settings-count">{{ session.totals.done }} / 144<Icon class="ink-go" name="chevronRight" flush="right" /></span></a>
      <button v-if="ranked" type="button" class="sheet-line" data-half data-level="ranking" @click="level = 'ranking'">{{ t('set.ranking') }}<Icon class="ink-go" name="chevronRight" flush="right" /></button>
      <button type="button" class="sheet-line" :data-half="ranked || undefined" data-level="board" @click="level = 'board'">{{ t('set.board') }}<Icon class="ink-go" name="chevronRight" flush="right" /></button>
      <button type="button" class="sheet-line" data-level="daily" @click="level = 'daily'">{{ t('daily') }}<span class="settings-count">{{ session.settings.daily ? t('days.level', { n: session.settings.daily }) : t('set.fits') }}<Icon class="ink-go" name="chevronRight" flush="right" /></span></button>
      <!-- The whole screen, as this browser can give it: at once, or by an icon of its own. Without bars there is nothing to ask for. -->
      <label v-if="way === 'full'" class="sheet-line"><span>{{ t('set.full') }}</span><Switch :model-value="isFull" @update:model-value="turnFull" /></label>
      <button v-else-if="way" type="button" class="sheet-line" @click="askIcon">{{ t('set.full') }}<Icon class="ink-go" name="chevronRight" flush="right" /></button>
      <button v-if="canInstall" type="button" class="sheet-line" @click="install">{{ t('icon.add') }}<Icon name="addSquare" flush="right" /></button>
      <label v-for="key in SOUNDS" :key="key" class="sheet-line" :data-half="SOUNDS.length > 1 || undefined"><span>{{ t(`set.${key}`) }}</span><Switch :model-value="session.settings[key]" @update:model-value="setSetting(key, $event)" /></label>
      <div class="sheet-line"><span>{{ t('language') }}</span><Segments small :model-value="locale" :label="t('language')" :options="LOCALES.map(({ value, label, tag }) => ({ value, label, lang: tag }))" @update:model-value="setLocale" /></div>
      <div class="sheet-line"><span>{{ t('set.theme') }}</span><Segments small :model-value="theme" :label="t('set.theme')" :options="THEMES.map(value => ({ value, label: t(`set.theme.${value}`) }))" @update:model-value="setTheme" /></div>
      <button type="button" class="sheet-line" data-level="data" @click="level = 'data'">{{ t('set.data') }}<Icon class="ink-go" name="chevronRight" flush="right" /></button>
      <a class="sheet-line" data-half href="/open" @click="stay">{{ t('own.title') }}<Icon class="ink-go" name="chevronRight" flush="right" /></a>
      <a class="sheet-line" data-half href="/about" @click="stay">{{ t('about') }}<Icon class="ink-go" name="chevronRight" flush="right" /></a>
    </template>
    <template v-else-if="level === 'board'">
      <div class="sheet-line"><span>{{ t('set.mode') }}</span><Segments small :model-value="session.settings.mode" :label="t('set.mode')" :options="MODES.map(value => ({ value, label: t(`mode.${value}`) }))" @update:model-value="setSetting('mode', $event)" /></div>
      <label v-for="key in PLAY" :key="key" class="sheet-line" data-two><span><span :id="`set-${key}`">{{ t(`set.${key}`) }}</span><small :id="`set-${key}-says`">{{ t(`set.${key}Says`) }}</small></span><Switch :aria-labelledby="`set-${key}`" :aria-describedby="`set-${key}-says`" :model-value="session.settings[key]" @update:model-value="setSetting(key, $event)" /></label>
      <label v-for="key in BOARD" :key="key" class="sheet-line"><span>{{ t(`set.${key}`) }}</span><Switch :model-value="session.settings[key]" @update:model-value="setSetting(key, $event)" /></label>
    </template>
    <!-- One under the other, because thirteen fields have no room beside each other on a phone. -->
    <Segments v-else-if="level === 'daily'" class="settings-daily" bare :model-value="session.settings.daily" :label="t('daily')" :options="LEVELS" @update:model-value="setSetting('daily', $event)">
      <template #default="{ option }"><span class="settings-level"><b>{{ option.label }}</b><span>{{ option.says }}</span></span></template>
    </Segments>
    <RankingLines v-else-if="level === 'ranking'" />
    <template v-else>
      <button type="button" class="sheet-line" @click="saveFile">{{ t('fileSave') }}<Icon name="download" flush="right" /></button>
      <button type="button" class="sheet-line" @click="picker?.click()">{{ t('fileOpen') }}<Icon name="upload" flush="right" /></button>
      <button type="button" class="sheet-line" @click="askErase">{{ t('erase') }}<Icon name="trash" flush="right" /></button>
      <input ref="picker" type="file" accept=".json,application/json" hidden tabindex="-1" @change="openFile($event.target as HTMLInputElement)">
    </template>
  </Sheet>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import { RUNGS } from '../../data/days.ts'
import { levelText } from '../../data/levels.ts'
import { SHAPES } from '../../engine/shape.ts'
import { MODES } from '../../game/score.ts'
import { LOCALES, locale, pick, setLocale, t } from '../../i18n/index.ts'
import { canInstall, install, isFull, turnFull, wayToFull } from '../app/screen.ts'
import { askErase, askIcon, askSignIn, session, setSetting } from '../app/session.ts'
import { setDark } from '../app/theme.ts'
import Segments from '../motion/Segments.vue'
import Switch from '../motion/Switch.vue'
import Icon from '../parts/Icon.vue'
import { openFile, saveFile } from './file.ts'
import { askLeave } from './leave.ts'
import { attentionOf } from './names.ts'
import RankingLines from './RankingLines.vue'
import Sheet from './Sheet.vue'

const emit = defineEmits<{ close: [] }>()
/** A link leads to another page, and the sheet goes with this one. When the player is there already, it goes alone. */
function stay(event: MouseEvent): void { if ((event.currentTarget as HTMLAnchorElement).pathname === location.pathname) emit('close') }
const level = ref<'ranking' | 'board' | 'daily' | 'data' | null>(null)
const picker = useTemplateRef('picker'), frame = useTemplateRef('frame')
/** Another page of the sheet begins with its title; on the way back the focus is on the line that had been opened. */
watch(level, async (now, before) => {
  await nextTick()
  if (now) frame.value?.toTitle(); else document.querySelector<HTMLElement>(`.sheet [data-level='${before}']`)?.focus()
})
const attention = computed(() => attentionOf(session))
/** Only then is there a line for the ranking, and that of the board has something to share its own with. */
const ranked = computed(() => session.player !== null && session.sync !== 'signed-out')
/** Which board of a day the player gets: the one that fits him, or always the same. The levels have the ranks of those of the campaign, and the last three are larger boards. */
const LEVELS = computed(() => [{ value: 0, label: t('set.fits'), says: t('set.fitsSays') }, ...RUNGS.map(({ rung, shape }) => {
  const { n } = SHAPES[shape], rank = pick(levelText(rung).rank)
  return { value: rung, label: t('days.level', { n: rung }), says: n > 9 ? `${rank} ${n} × ${n}` : rank }
})])

const THEMES = ['device', 'light', 'dark'] as const
/** Settings of the game with a line that says what they do. */
const PLAY = ['instant', 'notes'] as const
/** What this device has no use for is left out. */
const has = (query: string) => matchMedia(query).matches
const useful = <K extends string>(list: readonly (readonly [K, boolean])[]) => list.filter(([, use]) => use).map(([key]) => key)
const SOUNDS = useful([['sound', true], ['touch', 'vibrate' in navigator && has('(any-pointer: coarse)')]] as const)
const BOARD = useful([
  ['sameDigit', true], ['peers', true], ['counts', true], ['timer', true], ['large', true], ['pinch', has('(any-pointer: coarse)')],
  ['swapped', has('(min-width: 1000px)')], ['shortcuts', has('(any-pointer: fine)')], ['briefSpeech', true],
] as const)

const way = wayToFull()

type Theme = typeof THEMES[number]
/** The key of theme.ts; without one the page follows the device. */
const kept = (): Theme => { try { const theme = localStorage.getItem('theme'); return theme === 'dark' || theme === 'light' ? theme : 'device' } catch { return 'device' } }
const theme = ref<Theme>(kept())
function setTheme(next: Theme) {
  theme.value = next
  if (next !== 'device') { setDark(next === 'dark'); return }
  try { localStorage.removeItem('theme') } catch { /* storage is off */ }
  setDark(has('(prefers-color-scheme: dark)'), false)
}
</script>
<style>
.settings-account strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.settings-account small[data-warn] { color: var(--ag-warn-ink); }
.settings-account small[data-warn]::before { content: ''; display: inline-block; width: 6px; height: 6px; margin-right: 8px; vertical-align: 1px; background: var(--ag-warn); }
.settings-act { flex: none; }
.settings-daily { --beside: 0; --columns: 1fr; display: grid; }
.settings-daily .segments-field { min-height: 44px; justify-content: stretch; }
.settings-level { flex: 1; display: flex; justify-content: space-between; gap: 16px; }
.settings-level > b { font-weight: 600; }
.settings-level > span { font-weight: 400; }
button.segments-field:not([aria-checked='true']) .settings-level > span { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), var(--ag-paper)); }
.settings-count { display: flex; align-items: center; gap: 8px; color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
.settings-count > .icon { color: var(--ag-ink); }
label.sheet-line { cursor: pointer; }
@media (max-height: 480px) and (min-width: 640px) { .sheet-body > .settings-daily { max-width: 760px; } }
/* A phone shows all lines at once, also with the bars of its browser: two that are short share one, and together they are as wide as a whole one.
   A window narrower than any phone has no room for that. */
@media (max-height: 759px) and (min-width: 320px) and (max-width: 639px) {
  .sheet-body:has(> [data-half]) { display: grid; grid-template-columns: repeat(2, minmax(0, 280px)); grid-auto-rows: min-content; justify-content: center; }
  .sheet-body > .sheet-line:not([data-half]) { grid-column: 1 / -1; }
}
/* On its side a phone has two columns of lines, and two that are short share one of them. */
@media (max-height: 480px) and (min-width: 640px) {
  .sheet > .sheet-body:has(> [data-half]) { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .sheet-body:has(> [data-half]) > .sheet-line:not([data-half]) { grid-column: span 2; }
}
@media (max-height: 759px) and (min-width: 320px) and (max-width: 639px), (max-height: 480px) and (min-width: 640px) {
  .sheet-line[data-half] { gap: 4px; padding-right: 8px; }
  .sheet-line[data-half] + .sheet-line[data-half] { padding: 4px 16px 4px 8px; border-left: 1px solid var(--ag-wall); }
}
@media (max-height: 655px) { .sheet-body > .sheet-line { min-height: 45px; } .sheet-body > .sheet-line[data-two] { min-height: 53px; padding-block: 2px; } }
/* The lowest phones, as with the bars of the browser: 44 with the hairline. The odd pixel goes under the words, so that they stand on whole ones. */
@media (max-height: 567px) and (max-width: 639px) { .sheet > .sheet-body > .sheet-line:not([data-two]) { min-height: 44px; padding-bottom: 5px; } }
</style>
