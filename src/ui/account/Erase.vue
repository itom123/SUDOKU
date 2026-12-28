<template>
  <Sheet :title="t('erase')" says :fixed="busy" @close="$emit('close')">
    <div class="sheet-text">
      <p><Sentence :text="t(session.player ? 'eraseAccount' : 'eraseGuest')" /></p>
      <!-- The failure takes the place of the other sentence, so that the acts stay where they are. -->
      <p v-if="failed" class="message" data-tone="crit" role="alert"><Icon name="exclamationTriangle" /><Sentence :text="t(failed === 'signed_out' ? 'refused.signed_out' : 'eraseFailed')" /></p>
      <p v-else-if="session.player"><Sentence :text="t('eraseStays')" /></p>
    </div>
    <template #foot>
      <div class="sheet-foot">
        <button type="button" :disabled="busy" autofocus @click="$emit('close')">{{ t('cancel') }}</button>
        <button type="button" data-crit :aria-disabled="busy || undefined" @click="go"><Icon name="trash" />{{ t('eraseAll') }}</button>
      </div>
    </template>
  </Sheet>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { t } from '../../i18n/index.ts'
import { erase, session, type Refusal } from '../app/session.ts'
import { toast } from '../app/toast.ts'
import Icon from '../parts/Icon.vue'
import Sentence from '../parts/Sentence.vue'
import Sheet from './Sheet.vue'

const emit = defineEmits<{ close: [] }>()
const busy = ref(false), failed = ref<Refusal | null>(null)
async function go() {
  if (busy.value) return
  busy.value = true; failed.value = null
  failed.value = await erase()
  busy.value = false
  if (failed.value) return
  emit('close')
  toast(t('erased'))
}
</script>
