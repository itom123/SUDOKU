<template>
  <!-- The glitch that does not come to rest. -->
  <Halt :name="t(kind === 'load' ? 'loadFailedTitle' : 'failedTitle')" :word="t('retry')" :line="session.lasts ? t('failedText') : ''" @press="again">@#%</Halt>
</template>
<script setup lang="ts">
import { t } from '../../i18n/index.ts'
import Halt from './Halt.vue'
import { session } from './session.ts'

/** `load`: the page never came. `stop`: it broke. A fresh start of the whole app mends both, also after an update of the site. The boards are only kept where the browser keeps anything. */
defineProps<{ kind: 'load' | 'stop' }>()
const again = () => location.reload()
</script>
