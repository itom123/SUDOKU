<template>
  <SignIn v-if="sheet === 'sign-in'" @close="turnAway" @done="sheet = null" />
  <SignOut v-else-if="sheet === 'sign-out'" @close="stay" />
  <Erase v-else-if="sheet === 'erase'" @close="sheet = null" />
  <SettingsSheet v-else-if="sheet === 'settings'" @close="sheet = null" />
  <IconSheet v-else-if="sheet === 'icon'" @close="sheet = null" />
  <NameSheet v-else-if="sheet === 'name'" @close="sheet = null" />
  <Copies v-else-if="conflict" :key="conflict.stage" :conflict="conflict" />
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { session, sheet } from '../app/session.ts'
import Copies from './Copies.vue'
import Erase from './Erase.vue'
import { startGate, startNaming, turnAway } from './gate.ts'
import IconSheet from './IconSheet.vue'
import { stay } from './leave.ts'
import NameSheet from './NameSheet.vue'
import SettingsSheet from './SettingsSheet.vue'
import SignIn from './SignIn.vue'
import SignOut from './SignOut.vue'

/** The board on the game page, if there is one. A question about another board waits until the game is left. */
const props = defineProps<{ playing: string | null }>()
startGate()
startNaming()
const conflict = computed(() => session.conflicts.find(c => !props.playing || c.stage === props.playing) ?? null)
</script>
