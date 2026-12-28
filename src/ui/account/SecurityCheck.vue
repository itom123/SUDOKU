<template>
  <!-- The room has its final height from the start. On localhost there is no widget: the test library takes the token "ok". -->
  <div v-if="!LOCAL" class="check" :data-state="state">
    <p v-if="state === 'loading'">{{ t('checkLoading') }}</p>
    <p v-else-if="state === 'blocked'" role="alert">{{ t('checkBlocked') }} <button ref="retry" type="button" class="text-button" @click="show">{{ t('retry') }}</button></p>
    <div ref="seat" class="check-seat" />
  </div>
</template>
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { locale, t } from '../../i18n/index.ts'
import { dark } from '../app/theme.ts'
import { loadTurnstile, SITE_KEY, type Turnstile } from './turnstile.ts'

/** `ready`: a token is there. `asking`: the player has to confirm something in the widget. `blocked`: the widget cannot come. */
export type CheckState = 'loading' | 'shown' | 'asking' | 'ready' | 'blocked'
const LOCAL = location.hostname === 'localhost'
const state = ref<CheckState>(LOCAL ? 'ready' : 'loading')
const seat = ref<HTMLElement | null>(null), retry = ref<HTMLElement | null>(null)
let turnstile: Turnstile | undefined, widget: string | undefined, token = LOCAL ? 'ok' : '', gone = false

async function show() {
  state.value = 'loading'
  try { turnstile = await loadTurnstile() } catch { if (!gone) state.value = 'blocked'; return }
  if (gone || !seat.value) return
  remove()
  const lose = () => { token = ''; state.value = 'shown' }
  widget = turnstile.render(seat.value, {
    sitekey: SITE_KEY, theme: dark.value ? 'dark' : 'light', language: { en: 'en', zh: 'zh-cn', ko: 'ko' }[locale.value], size: 'flexible', 'response-field': false,
    callback: given => { token = given; state.value = 'ready' },
    'expired-callback': lose,
    'before-interactive-callback': () => { state.value = 'asking' },
    'unsupported-callback': () => { token = ''; state.value = 'blocked' },
    'error-callback': () => { token = ''; state.value = 'blocked'; remove(); return true },
  })
  if (state.value === 'loading') state.value = widget ? 'shown' : 'blocked'
}
function remove() { if (widget) turnstile?.remove(widget); widget = undefined }

onMounted(() => { if (!LOCAL) void show() })
watch([dark, locale], () => { if (!LOCAL && state.value !== 'blocked') void show() })
onBeforeUnmount(() => { gone = true; remove() })

defineExpose({
  state,
  /** Empty as long as there is none. */
  token: () => token,
  /** A token serves once. After an answer that said no, the widget makes the next one. */
  renew() { if (!LOCAL && widget) { token = ''; state.value = 'shown'; turnstile?.reset(widget) } },
  /** Leads the player to the reason why nothing goes on. */
  point: () => retry.value?.focus(),
})
</script>
<style>
/* 65px is the height of the widget, and it is there from the start. */
.check { position: relative; min-height: 65px; }
.check > p { position: absolute; inset: 0; display: grid; place-content: center; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
.check[data-state='loading'] > p { color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
.check > p > .text-button { justify-self: center; font-size: inherit; line-height: inherit; }
.check-seat { height: 65px; line-height: 0; }
.check[data-state='blocked'] > .check-seat { visibility: hidden; }
</style>
