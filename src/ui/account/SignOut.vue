<template>
  <Sheet :title="t('signOut')" says @close="$emit('close')">
    <p class="sheet-text" aria-live="polite"><Sentence :text="t(stayed === 'unsaved' ? 'signOutLoses' : stayed ? 'signOutFailed' : sending ? 'syncSaving' : 'signOutAsk')" /></p>
    <template #foot>
      <div class="sheet-foot">
        <button type="button" :aria-disabled="told || undefined" @click="$emit('close')">{{ t('cancel') }}</button>
        <button v-if="stayed === 'unsaved'" type="button" data-crit :aria-disabled="leaving || undefined" @click="leave(true)"><Icon name="logout" />{{ t('signOut') }}</button>
        <button v-else type="button" data-ink :aria-disabled="leaving || undefined" @click="leave(stayed !== null)">{{ t(stayed ? 'retry' : 'signOut') }}</button>
      </div>
    </template>
  </Sheet>
</template>
<script setup lang="ts">
import { t } from '../../i18n/index.ts'
import Icon from '../parts/Icon.vue'
import Sentence from '../parts/Sentence.vue'
import { leave, leaving, sending, stayed, told } from './leave.ts'
import Sheet from './Sheet.vue'

defineEmits<{ close: [] }>()
</script>
