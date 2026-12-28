<template>
  <!-- An iPhone gives the whole screen only to a game that has an icon of its own, and the player has to put it there. Two steps, with the
       words and the signs of the phone itself. Out of a window inside another app they lead to a browser first. -->
  <Sheet :title="t('set.full')" @close="$emit('close')">
    <ol>
      <li v-for="(step, i) in steps" :key="step.word" class="sheet-line icon-step"><span><b>{{ i + 1 }}</b>{{ t(step.word) }}</span><span aria-hidden="true"><Icon v-for="(sign, j) in step.signs" :key="sign" :name="sign" :size="24" :flush="j === step.signs.length - 1 ? 'right' : undefined" /></span></li>
    </ol>
    <p v-if="says" class="sheet-text icon-says"><Sentence :text="t(says)" /></p>
    <template v-if="behind" #foot><div class="sheet-foot"><button type="button" data-ink @click="askSignIn">{{ t('signIn') }}</button></div></template>
  </Sheet>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { t, type Key } from '../../i18n/index.ts'
import { APPLE, KIND } from '../app/device.ts'
import { askSignIn, session } from '../app/session.ts'
import Icon from '../parts/Icon.vue'
import type { IconName } from '../parts/iconPaths.ts'
import Sentence from '../parts/Sentence.vue'
import Sheet from './Sheet.vue'

defineEmits<{ close: [] }>()
/** From version 26 on Safari has put the sign for sharing into a menu, whose own sign has changed with the next one. Whoever has the older bars sees the second sign at once. */
const menu: IconName[] = KIND.safari >= 27 ? ['pageMenu', 'chevronRight'] : KIND.safari === 26 ? ['more', 'chevronRight'] : []
const steps: { word: Key; signs: IconName[] }[] = KIND.within
  ? [{ word: 'icon.menu', signs: ['more'] }, { word: APPLE ? 'icon.safari' : 'icon.browser', signs: ['globe'] }]
  : [{ word: 'icon.share', signs: [...menu, 'share'] }, { word: 'icon.add', signs: ['addSquare'] }]
/** Boards from the time before there was an account. They stay in this browser, unless they go into one first. */
const behind = computed(() => !session.player && session.records.size + session.games.size > 0)
/** An icon has a store of its own. A newer iPhone copies the sign-in into it, an older one or another browser does not (docs/PHONE.md). */
const says = computed((): Key | null => (behind.value ? 'icon.behind' : session.player ? 'icon.again' : null))
</script>
<style>
.icon-step > span { display: flex; align-items: center; gap: 8px; }
.icon-step b { min-width: 16px; font-weight: 600; }
.sheet-body > .icon-says { padding-top: 16px; border-top: 1px solid var(--ag-wall); }
</style>
