<template>
  <!-- A page with nothing to turn: a large reading that is empty, and the hub as the one way on. -->
  <main class="screen halt">
    <!-- The large number is a picture. Of a board that is closed the title says for ears, and for the tab, which one it is. -->
    <h1 class="halt-name"><span v-if="closed" class="sr-only">{{ t('halt.closed', { id: closed }) }}</span><Sentence :text="name" /></h1>
    <div class="halt-big" aria-hidden="true"><span ref="big" class="ink-big" data-centre><slot /></span></div>
    <component :is="href ? 'a' : 'button'" class="halt-hub ink-press" :href="href" :type="href ? undefined : 'button'" @click="$emit('press')"><strong>{{ word }}</strong><span>{{ line }}</span></component>
  </main>
</template>
<script lang="ts">
import { ref } from 'vue'

/** A page that has come to a halt has no line of its own on top, whatever its address is: then the shell shows its marks, so that there is always a way out. */
export const halts = ref(0)
</script>
<script setup lang="ts">
import { onBeforeUnmount, onMounted, onUpdated, useTemplateRef } from 'vue'
import { placeOf } from '../../game/campaign.ts'
import { t } from '../../i18n/index.ts'
import { bearings } from '../parts/bearing.ts'
import Sentence from '../parts/Sentence.vue'

defineProps<{ name: string; word: string; line?: string; href?: string }>()
defineEmits<{ press: [] }>()
const big = useTemplateRef('big'), closed = ref('')
/** What the page has put into the middle: its ink goes on the axis, and a board of the campaign that stands there is one that is closed. */
function read(): void {
  const text = big.value!.textContent!.trim()
  closed.value = placeOf(text) ? text : ''
  for (const [name, value] of Object.entries(bearings(text))) big.value!.style.setProperty(name, String(value))
}
onMounted(() => { halts.value++; read() })
onUpdated(read)
onBeforeUnmount(() => { halts.value-- })
</script>
<style>
/* The hub has the place and the size that it has in the instrument on a phone. In a low window it is no smaller than its word needs it, which
   stops at 20px: the longest one keeps 16 of ink at both sides. It reaches under the lower edge, and the page must not scroll there when it gets the focus. */
.halt { container-type: size; position: relative; align-items: center; overflow: hidden; overflow: clip; }
.halt > * { --s: min(100cqw / 390, max(100cqh * 0.43 / 300, 0.72px), 1.9px); }
.halt-name { padding: 8px 16px 0; font-size: 20px; line-height: 28px; font-weight: 600; text-align: center; text-wrap: balance; }
.halt-big { flex: 1; display: grid; place-content: center; padding-bottom: calc(148 * var(--s)); font-size: min(36cqw, 32cqh, 176px); }
.halt-hub { position: absolute; left: 50%; bottom: calc(-260 * var(--s)); translate: -50% 0; display: flex; flex-direction: column; align-items: center; width: calc(408 * var(--s)); height: calc(408 * var(--s)); padding-top: calc(41 * var(--s)); border: 1px solid transparent; border-radius: 50%; background: var(--ag-ink); color: var(--ag-paper); }
@media (hover: hover) { .halt-hub:hover { background: var(--ag-ink-hover); } }
.halt-hub:focus-visible { outline-color: var(--ag-paper); outline-offset: -8px; }
.halt-hub > strong { font-size: clamp(20px, 28 * var(--s), 32px); line-height: 1.25; font-weight: 600; white-space: nowrap; }
.halt-hub > span { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
</style>
