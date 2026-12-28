<template><span :data-places="whole.includes(PLACE) || undefined">{{ whole }}</span></template>
<script setup lang="ts">
/** A sentence that may need more than one line. In Chinese its lines end between two words, never inside one and never before a comma. */
import { computed } from 'vue'
import { byWords, PLACE } from './words.ts'

const props = defineProps<{ text: string }>()
const whole = computed(() => byWords(props.text))
</script>
<style>
/* Only where the places are marked (words.ts): without them this rule would do harm. */
[data-places] { word-break: keep-all; overflow-wrap: anywhere; }
</style>
