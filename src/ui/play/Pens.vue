<template>
  <!-- What the next sign will be: a digit, a note in the corner or in the middle, a colour. -->
  <Segments class="play-pens" bare :model-value="pen" :label="t('pen.all')" :options="pens" @update:model-value="$emit('pen', $event)">
    <template #default="{ option }"><span class="play-tool-face"><PenSign :pen="option.value" :shape="shape" /><span>{{ option.label }}</span></span></template>
  </Segments>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import type { Shape } from '../../engine/shape.ts'
import { PENS, type Pen } from '../../game/game.ts'
import { t } from '../../i18n/index.ts'
import Segments from '../motion/Segments.vue'
import PenSign from './PenSign.vue'

/** `notes`: they can be switched off, and then only the digit and the colour are left. */
const props = defineProps<{ pen: Pen; shape: Shape; notes: boolean }>()
defineEmits<{ pen: [pen: Pen] }>()
const pens = computed(() => PENS.filter(pen => props.notes || pen === 'digit' || pen === 'colour').map(value => ({ value, label: t(`pen.${value}`) })))
</script>
<style>
.play-pens { width: 100%; }
.play-pens .segments-field { min-height: 52px; padding: 0; font-size: var(--word); line-height: var(--lead); font-weight: 400; }
</style>
