<template>
  <main class="screen certificate" :data-paper="paper">
    <h1 class="sr-only">{{ t('certificate') }}</h1>
    <!-- The sheet has its real size on paper; on the screen it is made as small as the room asks for. -->
    <div class="certificate-view">
      <article class="certificate-sheet" :aria-label="t('certificateSpoken')">
        <svg class="certificate-mark" :viewBox="`0 0 ${AG_MARK_WIDTH} ${AG_MARK_HEIGHT}`" role="img" :aria-label="`AG_> ${t('game')}`"><path :d="AG_MARK_A" /><path :d="AG_MARK_G" /></svg>
        <!-- The whole campaign: 144 marks, as long as their boards are hard, round the great board with its 144 signs. -->
        <svg class="certificate-ring" viewBox="-388 -388 776 776" role="img" :aria-label="t('greatSpoken', { n: done })">
          <path class="certificate-shut" :d="ring.locked + ring.open + ring.started" /><path class="certificate-done" :d="ring.done" /><path class="certificate-caps" :d="ring.caps" /><path class="certificate-ticks" :d="ring.ticks" />
          <g v-for="{ group, at } in ring.groups" :key="group" :transform="`rotate(${at}) translate(0 -374)`"><text class="certificate-level" :transform="at > 96 && at < 264 ? 'rotate(180)' : undefined">{{ group }} {{ pick(levelText(group).name) }}</text></g>
          <circle class="certificate-done" r="204" />
          <text v-for="sign in signs" :key="sign.id" class="certificate-sign" :data-clean="sign.clean || undefined" :x="sign.x" :y="sign.y">{{ sign.text }}</text>
          <path class="certificate-dots" :d="dots" />
        </svg>
        <p class="certificate-name" :data-blank="!name || undefined">{{ name }}</p>
        <p class="certificate-words">{{ done === STAGES.length ? t('certificateAll') : t('certificateBoards', { n: done }) }}</p>
        <p class="certificate-foot"><span>{{ last ? day(last) : '' }}</span><span>{{ done ? t('certificateClean', { n: session.totals.clean }) : '' }}</span></p>
        <p class="certificate-notice">{{ t('notice') }}</p>
      </article>
    </div>
    <form class="certificate-tools" @submit.prevent="print">
      <span class="ink-field"><input v-model.trim="name" type="text" maxlength="60" autocomplete="name" :placeholder="t('certificateName')" :aria-label="t('certificateName')" @change="keep"></span>
      <Segments v-model="paper" :label="t('certificatePaper')" :options="PAPERS" />
      <button class="ink-button" type="submit" data-foot><Icon name="print" :size="20" />{{ t('certificatePrint') }}</button>
    </form>
  </main>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { STAGES } from '../../data/boards.ts'
import { greatSign } from '../../data/great-board.ts'
import { levelText } from '../../data/levels.ts'
import { placeOf } from '../../game/campaign.ts'
import { pick, t } from '../../i18n/index.ts'
import { day } from '../app/format.ts'
import { session, setSetting, stateOf } from '../app/session.ts'
import { AG_MARK_A, AG_MARK_G, AG_MARK_HEIGHT, AG_MARK_WIDTH } from '../brand/agMark.ts'
import { drawRing } from '../instrument/ring.ts'
import Segments from '../motion/Segments.vue'
import Icon from '../parts/Icon.vue'

const PAPERS = [{ value: 'a4', label: 'A4' }, { value: 'letter', label: 'Letter' }] as const
/** Letter is the paper of North America and a few neighbours; the rest of the world prints on A4. */
const paper = ref<'a4' | 'letter'>(/-(US|CA|MX|PH|CL|CO|VE|CR|GT|PA|PR|DO|SV|NI)$/i.test(navigator.language) ? 'letter' : 'a4')

const known = () => session.settings.signature || session.player?.displayName || ''
const name = ref(known())
watch(known, next => { name.value = next })
const keep = () => setSetting('signature', name.value === session.player?.displayName ? '' : name.value)
function print() { keep(); window.print() }

const done = computed(() => session.totals.done)
/** The day of the last board that was finished for the first time. */
const last = computed(() => Math.max(0, ...[...session.records.values()].filter(record => placeOf(record.stage)).map(record => record.first)))

const effort = STAGES.map(stage => Math.log(stage.effort)), least = Math.min(...effort), most = Math.max(...effort)
const ring = computed(() => drawRing(STAGES.map((stage, i) => ({ id: stage.id, group: stage.level, length: (effort[i]! - least) / (most - least || 1), state: stateOf(stage.id) })), 360 / STAGES.length))
const CELL = 23
const at = (n: number) => (n - 6.5) * CELL
const isDone = (id: string) => { const state = stateOf(id); return state === 'done' || state === 'clean' }
const signs = computed(() => STAGES.filter(stage => isDone(stage.id)).map(({ id, level, stage }) => ({ id, x: at(stage), y: at(level), text: greatSign(id), clean: stateOf(id) === 'clean' })))
const dots = computed(() => STAGES.filter(stage => !isDone(stage.id)).map(({ level, stage }) => `M${at(stage) - 1} ${at(level) - 1}h2v2h-2z`).join(''))
</script>
<style>
.certificate { container-type: size; position: relative; }
/* --tools: what stands under the sheet, with the air round it. */
.certificate > * { --sheet-w: 210mm; --sheet-h: 297mm; --ratio: calc(210 / 297); --tools: calc(216px + env(safe-area-inset-bottom)); --shown: min(100cqw - 32px, (100cqh - var(--tools)) * var(--ratio), var(--sheet-w)); }
.certificate[data-paper='letter'] > * { --sheet-w: 8.5in; --sheet-h: 11in; --ratio: calc(8.5 / 11); }
.certificate-view { flex: none; width: var(--shown); height: calc(var(--shown) / var(--ratio)); margin: auto; overflow: hidden; outline: 1px solid var(--ag-wall); }
/* Paper is white and ink is black, whatever the theme, and where the system forces its colours too: it is the picture of a printed sheet. */
.certificate-sheet { forced-color-adjust: none; --ag-paper: #ffffff; --ag-ink: #000000; --soft: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), var(--ag-paper));
  display: grid; grid-template-rows: auto 1fr auto auto auto auto; justify-items: center; width: var(--sheet-w); height: var(--sheet-h); padding: 48px; background: var(--ag-paper); color: var(--ag-ink); color-scheme: light; text-align: center;
  transform-origin: 0 0; transform: scale(tan(atan2(var(--shown), var(--sheet-w)))); print-color-adjust: exact; -webkit-print-color-adjust: exact; }
.certificate-mark { width: 72px; fill: currentColor; }
.certificate-ring { width: 100%; max-height: 100%; min-height: 0; align-self: center; }
.certificate-shut { fill: none; stroke: color-mix(in srgb, var(--ag-ink) var(--ag-ink-off-share), var(--ag-paper)); }
.certificate-done { fill: var(--ag-ink); }
.certificate-caps { fill: none; stroke: var(--ag-ink); stroke-width: 2; }
.certificate-ticks { fill: none; stroke: var(--ag-ink); }
.certificate-level { fill: var(--soft); font-size: 14px; font-weight: 600; text-anchor: middle; dominant-baseline: central; }
.certificate-sign { fill: var(--ag-paper); font-size: 17px; font-weight: 300; text-anchor: middle; dominant-baseline: central; }
.certificate-sign[data-clean] { font-weight: 700; }
.certificate-dots { fill: var(--ag-paper); opacity: 0.6; }
.certificate-name { min-height: 50px; font-size: 42px; line-height: 50px; font-weight: 600; letter-spacing: -0.03em; text-wrap: balance; overflow-wrap: anywhere; }
/* Without a name there is a line to write it on. */
.certificate-name[data-blank] { width: 60%; border-bottom: 1px solid var(--ag-ink); }
.certificate-words { margin-top: 8px; font-size: 14px; line-height: 20px; }
.certificate-foot { display: flex; justify-content: space-between; width: 100%; margin-top: 32px; font-size: 14px; line-height: 20px; font-weight: 600; }
.certificate-notice { margin-top: 24px; color: var(--soft); font-size: 12px; line-height: 16px; text-wrap: balance; }

/* The field, the choice and the sheet have one width; the act goes from wall to wall. */
.certificate-tools { flex: none; display: grid; }
.certificate-tools > :not(.ink-button) { justify-self: center; width: min(100% - 32px, 358px); margin-bottom: 16px; }
.certificate-tools input { height: 48px; font-size: 20px; line-height: 28px; text-align: center; }
.certificate-tools input::placeholder { color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); opacity: 1; }
/* Wide or low: the sheet on the axis, its tools in the room beside it. */
@container (min-aspect-ratio: 6 / 5) {
  .certificate[data-paper] > * { --edge: var(--ag-edge); --shown: min(100cqw - 520px, (100cqh - 32px - env(safe-area-inset-bottom)) * var(--ratio), var(--sheet-w)); }
  .certificate-tools { position: absolute; right: var(--edge); top: 50%; translate: 0 -50%; width: min(280px, (100cqw - var(--shown)) / 2 - var(--edge) - 24px); }
  .certificate-tools > :not(.ink-button) { width: 100%; }
  .certificate-tools > .ink-button { padding-bottom: 0; min-height: var(--high); }
}

@page a4 { size: 210mm 297mm; margin: 0; }
@page letter { size: 8.5in 11in; margin: 0; }
@media print {
  html:has(.certificate), html:has(.certificate) body { min-height: 0; background: #ffffff; }
  .app:has(.certificate) > :not(.certificate), .certificate-tools { display: none !important; }
  .certificate { container-type: normal; display: block; }
  .certificate[data-paper] > * { --shown: var(--sheet-w); }
  .certificate-view { page: a4; width: var(--sheet-w); height: calc(var(--sheet-h) - 1px); margin: 0; outline: 0; break-inside: avoid; }
  .certificate[data-paper='letter'] > .certificate-view { page: letter; }
  .certificate-sheet { height: calc(var(--sheet-h) - 1px); transform: none; }
}
</style>
