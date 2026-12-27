<template>
  <!-- A page that waits for what will stand on it, as for the file of a board. After a moment it says what is coming, and ticks run along the
       upper edge, as they do for a page that is late itself (App.vue). -->
  <main class="screen halt"><h1 :class="late ? 'halt-name' : 'sr-only'">{{ name }}</h1><i class="coming ink-coming" aria-hidden="true" /></main>
</template>
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { halts } from './Halt.vue'

defineProps<{ name: string }>()
/** With the ticks the marks come, as on a page that has come to a halt: a line that hangs must not hold the player here. */
const MOMENT = 400, late = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
onMounted(() => { timer = setTimeout(() => { late.value = true; halts.value++ }, MOMENT) })
onBeforeUnmount(() => { clearTimeout(timer); if (late.value) halts.value-- })
</script>
