<template>
  <Sheet ref="frame" :title="t(level ? `set.${level}` : 'settings')" :back="level !== null" :page="level ?? 'top'" @back="level = null" @close="$emit('close')">
    <template v-if="!level">
      <button v-if="!session.player" type="button" class="sheet-line settings-account" data-two @click="askSignIn"><span><strong>{{ t('signIn') }}</strong><small :data-warn="attention ? '' : undefined">{{ t(attention ?? 'syncGuest') }}</small></span><Icon class="ink-go" name="chevronRight" flush="right" /></button>
      <div v-else class="sheet-line settings-account" data-two><span><strong>{{ session.player.displayName }}</strong><small :data-warn="attention ? '' : undefined">{{ t(attention ?? (leaving || session.sync === 'saving' ? 'syncSaving' : 'syncSaved')) }}</small></span>
        <button v-if="session.sync === 'signed-out'" type="button" class="text-button settings-act" @click="askSignIn">{{ t('signInAgain') }}</button><button v-else type="button" class="text-button settings-act" :aria-disabled="leaving || undefined" @click="leave()">{{ t('signOut') }}</button></div>
      <!-- A sign-in that has ended leaves the data of the account here. There is a way to take them out without signing in again. -->
      <button v-if="session.player && session.sync === 'signed-out'" type="button" class="sheet-line" :aria-disabled="leaving || undefined" @click="leave()">{{ t('signOut') }}<Icon name="logout" flush="right" /></button>
      <a class="sheet-line" href="/record" @click="stay">{{ t('record') }}<span class="settings-count">{{ session.totals.done }} / 144<Icon class="ink-go" name="chevronRight" flush="right" /></span></a>
      <button v-if="session.player && session.sync !== 'signed-out'" type="button" class="sheet-line" data-level="ranking" @click="level = 'ranking'">{{ t('set.ranking') }}<Icon class="ink-go" name="chevronRight" flush="right" /></button>
      <button type="button" class="sheet-line" data-level="board" @click="level = 'board'">{{ t('set.board') }}<Icon class="ink-go" name="chevronRight" flush="right" /></button>
      <label v-for="key in SOUNDS" :key="key" class="sheet-line"><span>{{ t(`set.${key}`) }}</span><Switch :model-value="session.settings[key]" @update:model-value="setSetting(key, $event)" /></label>
      <div class="sheet-line"><span>{{ t('language') }}</span><Segments small :model-value="locale" :label="t('language')" :options="LOCALES.map(({ value, label, tag }) => ({ value, label, lang: tag }))" @update:model-value="setLocale" /></div>
      <div class="sheet-line"><span>{{ t('set.theme') }}</span><Segments small :model-value="theme" :label="t('set.theme')" :options="THEMES.map(value => ({ value, label: t(`set.theme.${value}`) }))" @update:model-value="setTheme" /></div>
      <button type="button" class="sheet-line" data-level="data" @click="level = 'data'">{{ t('set.data') }}<Icon class="ink-go" name="chevronRight" flush="right" /></button>
      <a class="sheet-line" href="/open" @click="stay">{{ t('own.title') }}<Icon class="ink-go" name="chevronRight" flush="right" /></a>
      <a class="sheet-line" href="/about" @click="stay">{{ t('about') }}<Icon class="ink-go" name="chevronRight" flush="right" /></a>
    </template>
    <template v-else-if="level === 'board'">
      <div class="sheet-line"><span>{{ t('set.mode') }}</span><Segments small :model-value="session.settings.mode" :label="t('set.mode')" :options="MODES.map(value => ({ value, label: t(`mode.${value}`) }))" @update:model-value="setSetting('mode', $event)" /></div>
      <label v-for="key in PLAY" :key="key" class="sheet-line" data-two><span><span :id="`set-${key}`">{{ t(`set.${key}`) }}</span><small :id="`set-${key}-says`">{{ t(`set.${key}Says`) }}</small></span><Switch :aria-labelledby="`set-${key}`" :aria-describedby="`set-${key}-says`" :model-value="session.settings[key]" @update:model-value="setSetting(key, $event)" /></label>
      <label v-for="key in BOARD" :key="key" class="sheet-line"><span>{{ t(`set.${key}`) }}</span><Switch :model-value="session.settings[key]" @update:model-value="setSetting(key, $event)" /></label>
    </template>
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
import { MODES } from '../../game/score.ts'
import { LOCALES, locale, setLocale, t } from '../../i18n/index.ts'
import { askErase, askSignIn, session, setSetting } from '../app/session.ts'
import { setDark } from '../app/theme.ts'
import Segments from '../motion/Segments.vue'
import Switch from '../motion/Switch.vue'
import Icon from '../parts/Icon.vue'
import { openFile, saveFile } from './file.ts'
import { leave, leaving } from './leave.ts'
import { attentionOf } from './names.ts'
import RankingLines from './RankingLines.vue'
import Sheet from './Sheet.vue'

const emit = defineEmits<{ close: [] }>()
/** A link leads to another page, and the sheet goes with this one. When the player is there already, it goes alone. */
function stay(event: MouseEvent): void { if ((event.currentTarget as HTMLAnchorElement).pathname === location.pathname) emit('close') }
const level = ref<'ranking' | 'board' | 'data' | null>(null)
const picker = useTemplateRef('picker'), frame = useTemplateRef('frame')
/** Another page of the sheet begins with its title; on the way back the focus is on the line that had been opened. */
watch(level, async (now, before) => {
  await nextTick()
  if (now) frame.value?.toTitle(); else document.querySelector<HTMLElement>(`.sheet [data-level='${before}']`)?.focus()
})
const attention = computed(() => attentionOf(session))

const THEMES = ['device', 'light', 'dark'] as const
/** Settings of the game with a line that says what they do. */
const PLAY = ['instant', 'notes'] as const
/** What this device has no use for is left out. */
const has = (query: string) => matchMedia(query).matches
const useful = <K extends string>(list: readonly (readonly [K, boolean])[]) => list.filter(([, use]) => use).map(([key]) => key)
const SOUNDS = useful([['sound', true], ['touch', 'vibrate' in navigator && has('(any-pointer: coarse)')]] as const)
const BOARD = useful([
  ['sameDigit', true], ['peers', true], ['counts', true], ['timer', true], ['large', true],
  ['swapped', has('(min-width: 1000px)')], ['shortcuts', has('(any-pointer: fine)')], ['briefSpeech', true],
] as const)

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
.settings-count { display: flex; align-items: center; gap: 8px; color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
.settings-count > .icon { color: var(--ag-ink); }
label.sheet-line { cursor: pointer; }
/* A small phone shows all lines at once. */
@media (max-height: 600px) { .sheet-body > .sheet-line { min-height: 45px; } .sheet-body > .sheet-line[data-two] { min-height: 53px; } }
</style>
