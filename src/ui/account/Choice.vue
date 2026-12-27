<template>
  <!-- The choice of the whole interface is motion/Segments.vue. This name is left for pages/CertificatePage.vue alone, and goes when that page takes the part itself. -->
  <Segments class="choice" small v-bind="props" @update:model-value="$emit('update:modelValue', $event)" />
</template>
<script setup lang="ts" generic="T extends string">
import type { Segment } from '../motion/segment.ts'
import Segments from '../motion/Segments.vue'

const props = defineProps<{ modelValue: T; label: string; options: readonly Segment<T>[] }>()
defineEmits<{ 'update:modelValue': [value: T] }>()
</script>
