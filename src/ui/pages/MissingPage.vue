<template>
  <!-- A stage that does not exist: two empty vessels. -->
  <Halt :name="t('missingTitle')" :word="t('missingAct')" href="/"><Gauge value="0-0" :shares="[0, 0]" /></Halt>
</template>
<script setup lang="ts">
import { t } from '../../i18n/index.ts'
import Halt from '../app/Halt.vue'
import Gauge from '../micro/Gauge.vue'
</script>
