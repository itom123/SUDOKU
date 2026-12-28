<template>
  <main class="page about">
    <h1 class="sr-only">{{ t('about') }}</h1>
    <section v-for="part in parts" :key="part.name">
      <p v-sight class="about-count" aria-hidden="true"><span class="ink-big ink-flood" data-edge="left" :style="bearings(String(part.count))">{{ part.count }}</span></p>
      <div class="about-text">
        <h2>{{ part.name }}</h2>
        <p v-for="text in part.texts" :key="text">{{ text }}</p>
        <ul v-if="part.list"><li v-for="item in part.list" :key="item.name"><button v-if="item.href.startsWith('/')" class="text-button" type="button" @click="read(item)">{{ item.name }}</button><a v-else class="text-button" :href="item.href" target="_blank" rel="noopener">{{ item.name }}</a><span>{{ item.licence }}</span></li></ul>
        <p v-if="part.act"><a v-if="part.act.href" class="text-button" :href="part.act.href">{{ part.act.word }}</a><button v-else class="text-button" type="button" @click="askErase">{{ part.act.word }}</button></p>
      </div>
    </section>
    <p class="about-notice">{{ t('notice') }}</p>
    <!-- A file of ours opened as a page would have no way back where the game has an icon of its own. -->
    <Sheet v-if="licence" :title="licence.name" @close="licence = null"><p class="sheet-text about-licence" lang="en">{{ licence.text }}</p></Sheet>
  </main>
</template>
<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { STAGES } from '../../data/boards.ts'
import { LEVEL_TEXTS } from '../../data/levels.ts'
import { t } from '../../i18n/index.ts'
import Sheet from '../account/Sheet.vue'
import { askErase } from '../app/session.ts'
import { toast } from '../app/toast.ts'
import { vSight } from '../motion/useOnce.ts'
import { bearings } from '../parts/bearing.ts'

const LICENCES = [
  { name: 'JetBrains Mono', licence: 'OFL-1.1', href: '/fonts/jetbrains-mono-license.txt' },
  { name: 'Noto Sans SC', licence: 'OFL-1.1', href: '/fonts/noto-sans-license.txt' },
  { name: 'Noto Sans KR', licence: 'OFL-1.1', href: '/fonts/noto-sans-license.txt' },
  { name: 'Vue', licence: 'MIT', href: 'https://github.com/vuejs/core/blob/main/LICENSE' },
]
const licence = shallowRef<{ name: string; text: string } | null>(null)
async function read({ name, href }: typeof LICENCES[number]): Promise<void> {
  const text = await fetch(href).then(answer => (answer.ok ? answer.text() : ''), () => '')
  // The file breaks its lines where a wide window would, and rules them off with dashes.
  if (text) licence.value = { name, text: text.replace(/^-+\r?\n/gm, '').replace(/\r?\n(?=[a-z])/g, ' ') }; else toast(t('set.offline'))
}
interface Part { count: number; name: string; texts: string[]; list?: typeof LICENCES; act?: { word: string; href?: string } }
/** The large number counts what the part is about: boards, trackers, sources, works of others. */
const parts = computed<Part[]>(() => [
  { count: STAGES.length, name: t('aboutGame'), texts: [t('aboutGameText')] },
  { count: 0, name: t('privacy'), texts: [t('privacyCookie'), t('privacyGuest'), t('privacyAccount'), t('privacyRanking'), t('privacyCloudflare')], act: { word: t('erase') } },
  { count: new Set(LEVEL_TEXTS.flatMap(level => level.sources.map(source => source.url))).size, name: t('aboutSources'), texts: [t('aboutSourcesText')], act: { word: t('history'), href: '/history' } },
  { count: LICENCES.length, name: t('licences'), texts: [], list: LICENCES },
])
</script>
<style>
.about { max-width: 1040px; }
.page.about > * { margin: 0; }
.about > section { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 24px 48px; padding-block: 64px; }
.about > section + section, .about-notice { border-top: 1px solid var(--ag-ink); }
.about > .sr-only + section { padding-top: 24px; }
.about-count { display: grid; place-content: start; font-size: clamp(92px, 16vw, 176px); }
/* Beside the number the capitals of the title begin where the digits do. */
.about-text { display: grid; align-content: start; gap: 12px; max-width: 52ch; margin-top: -8px; font-size: 16px; line-height: 24px; text-wrap: pretty; }
.about-text > h2 { font-size: 20px; line-height: 28px; font-weight: 600; }
/* A link begins at the edge, however short it is. */
.about-text .text-button { justify-content: flex-start; font-size: 16px; line-height: 24px; }
.about-text li { display: flex; align-items: center; justify-content: space-between; }
.sheet-body > .about-licence { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: left; text-wrap: wrap; white-space: pre-wrap; }
.about-notice { padding-top: 24px; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent); text-wrap: pretty; }
@media (max-width: 767px) { .about > section { grid-template-columns: minmax(0, 1fr); padding-block: 48px; } .about-text { margin-top: 0; } }
@media print { .about > section { break-inside: avoid; padding-block: 24px; } }
</style>
