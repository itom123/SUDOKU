<template>
  <!-- Asked of whoever stands in the ranking without a name. The field is never filled in with the name for signing in: that one stays private. -->
  <Sheet :title="t('name.title')" @close="$emit('close')">
    <form id="name-sheet" class="name-sheet" novalidate :aria-busy="busy" @submit.prevent="save">
      <div class="sign-in">
        <p class="sign-in-where"><Sentence :text="t('name.says')" /></p>
        <label for="ranking-name">{{ t('set.name') }}</label>
        <span class="ink-field" :data-wrong="wrong || undefined"><input id="ranking-name" ref="field" v-model="name" type="text" maxlength="24" autocomplete="nickname" spellcheck="false" enterkeyhint="done" :autofocus="fine" :disabled="!shown" :readonly="busy" :aria-invalid="wrong || undefined" aria-describedby="name-message" @input="message = null"></span>
      </div>
      <label class="sheet-line"><span>{{ t('set.shown') }}</span><Switch :model-value="shown" @update:model-value="shown = $event; message = null" /></label>
      <div id="name-message" class="sign-in-message name-message" role="alert"><p v-if="message" class="message" :data-tone="wrong ? 'crit' : 'warn'"><Icon name="exclamationTriangle" /><Sentence :text="t(message)" /></p></div>
    </form>
    <template #foot><div class="sheet-foot"><button type="button" @click="$emit('close')">{{ t('name.later') }}</button><button type="submit" form="name-sheet" data-ink :aria-disabled="busy || undefined">{{ t('name.save') }}</button></div></template>
  </Sheet>
</template>
<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue'
import { t, type Key } from '../../i18n/index.ts'
import { readName } from '../../../worker/src/ranking-wire.ts'
import { session } from '../app/session.ts'
import Switch from '../motion/Switch.vue'
import Icon from '../parts/Icon.vue'
import Sentence from '../parts/Sentence.vue'
import { showAs, wordsFor } from './appearance.ts'
import Sheet from './Sheet.vue'

const emit = defineEmits<{ close: [] }>()
/** On a touch screen the keyboard would cover the sheet before anyone has read it. */
const fine = matchMedia('(pointer: fine)').matches
const who = session.player?.id
const name = ref(''), shown = ref(true), busy = ref(false), message = ref<Key | null>(null), field = useTemplateRef('field')
const wrong = computed(() => message.value === 'name.need')
/** Whoever leaves the ranking needs no name. What the server does not take stays in the field. */
async function save(): Promise<void> {
  if (busy.value) return
  const wanted = readName(name.value)
  if (shown.value && !wanted) { message.value = 'name.need'; field.value?.focus(); return }
  busy.value = true
  message.value = null
  const answer = await showAs({ shown: shown.value, name: wanted }, who)
  busy.value = false
  if (answer.ok) emit('close'); else message.value = wordsFor(answer.code)
}
</script>
<style>
.name-sheet > .sign-in { padding-bottom: 0; }
.name-sheet input:disabled { color: color-mix(in srgb, currentColor var(--ag-ink-off-share), transparent); }
.name-message { padding-inline: 16px; border-top: 1px solid var(--ag-wall); }
</style>
