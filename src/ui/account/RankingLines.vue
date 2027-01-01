<template>
  <!-- Whether the others see the player in the ranking, and under which name. -->
  <label class="sheet-line"><span>{{ t('set.shown') }}</span><Switch :model-value="shown" :disabled="!known" @update:model-value="shown = $event; save()" /></label>
  <label class="sheet-line ranking-name"><span>{{ t('set.name') }}</span><span class="ink-field"><input v-model.trim="name" type="text" maxlength="24" autocomplete="off" spellcheck="false" :placeholder="seen || t('rank.nameless')" :disabled="!known || !shown" @change="save"></span></label>
  <p class="ranking-state" role="status"><template v-if="refused"><Icon name="exclamationTriangle" />{{ t(refused) }}</template></p>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { t, type Key } from '../../i18n/index.ts'
import type { Appearance } from '../../net/ranking.ts'
import { session } from '../app/session.ts'
import Switch from '../motion/Switch.vue'
import Icon from '../parts/Icon.vue'
import { askFace, showAs, wordsFor } from './appearance.ts'

/** Whose settings these are: in another tab somebody else may have signed in meanwhile. */
const who = session.player?.id
const known = ref(false), shown = ref(true), name = ref(''), refused = ref<Key | null>(null)
/** What the others read as long as the field is empty: never the name for signing in. */
const seen = ref('')
let kept: Appearance = { shown: true, name: null }
function take(as: Appearance): void { kept = as; shown.value = as.shown; name.value = as.name ?? '' }

onMounted(async () => {
  const answer = await askFace(who ?? '')
  if (answer.ok) { take(answer.value); seen.value = answer.value.name === null ? answer.value.seen : ''; known.value = true } else refused.value = wordsFor(answer.code)
})
/** What the server does not take goes back to what it has. */
async function save(): Promise<void> {
  const as: Appearance = { shown: shown.value, name: name.value || null }
  if (as.shown === kept.shown && as.name === kept.name) return
  const before = kept
  kept = as
  const answer = await showAs(as, who)
  refused.value = answer.ok ? null : wordsFor(answer.code)
  if (!answer.ok && kept === as) take(before)
  // Without a name of his own the others read something else, and what that is the server knows.
  if (answer.ok && as.name === null) { const now = await askFace(who ?? ''); if (now.ok && kept === as) seen.value = now.value.seen }
}
</script>
<style>
/* Name and value stand on one line of writing, and the row is as high as the others. The line of the sheet is the line of the field, until it is written in. */
.sheet-line.ranking-name { align-items: baseline; padding-block: 0; }
.ranking-name > .ink-field { flex: 0 1 242px; }
.ranking-name input { height: 48px; padding: 0; border-bottom: 0; line-height: 24px; font-weight: 600; text-align: right; }
.ranking-name input::placeholder { font-weight: 400; color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); opacity: 1; }
.ranking-name input:disabled { color: color-mix(in srgb, currentColor var(--ag-ink-off-share), transparent); }
.ranking-state { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 48px; padding-inline: 16px; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); color: var(--ag-warn-ink); }
</style>
