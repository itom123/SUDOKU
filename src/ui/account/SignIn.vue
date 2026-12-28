<template>
  <Sheet :title="t(session.sync === 'signed-out' ? 'signInAgain' : 'signIn')" @close="$emit('close')">
    <form id="sign-in" class="sign-in" novalidate :aria-busy="busy" @submit.prevent="submit">
      <p class="sign-in-where">{{ t('accountAt') }}<br><a :href="LIBRARY" target="_blank" rel="noopener" lang="en">{{ LIBRARY.slice(8) }}</a><Sentence v-if="!session.player" class="sign-in-shows" :text="t('rankingShows')" /></p>
      <label for="sign-in-name">{{ t('identifier') }}</label>
      <span class="ink-field" :data-wrong="wrong === 'name' || undefined"><input id="sign-in-name" ref="nameField" v-model="identifier" name="username" type="text" maxlength="254" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next" :autofocus="fine" :aria-invalid="wrong === 'name' || undefined" aria-describedby="sign-in-message" @input="message = null" @keydown.enter="next"></span>
      <label for="sign-in-password">{{ t('password') }}</label>
      <!-- The eye comes after the field, so that Tab leads from the name to the password. A press leaves the focus in the field, and with it the keyboard of a phone. -->
      <span class="ink-field sign-in-secret" :data-wrong="wrong === 'password' || undefined"><input id="sign-in-password" ref="passwordField" v-model="password" name="password" :type="visible ? 'text' : 'password'" maxlength="1024" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go" :aria-invalid="wrong === 'password' || undefined" aria-describedby="sign-in-message" @input="message = null"><button type="button" :aria-label="t(visible ? 'passwordHide' : 'passwordShow')" :title="t(visible ? 'passwordHide' : 'passwordShow')" @mousedown.prevent @click="visible = !visible"><Eye :open="visible" /></button></span>
      <SecurityCheck ref="check" />
      <div id="sign-in-message" class="sign-in-message" role="alert"><p v-if="message" class="message" :data-tone="calm ? 'warn' : 'crit'"><Icon name="exclamationTriangle" /><Sentence :text="t(message)" /></p></div>
      <p class="sign-in-links"><a :href="`${LIBRARY}/forgot-password`" target="_blank" rel="noopener">{{ t('passwordForgot') }}</a><a :href="`${LIBRARY}/waitlist`" target="_blank" rel="noopener">{{ t('invitation') }}</a></p>
    </form>
    <template #foot><div class="sheet-foot"><button type="submit" form="sign-in" data-ink :aria-disabled="busy || undefined">{{ t(busy ? 'signingIn' : 'signIn') }}</button></div></template>
  </Sheet>
</template>
<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue'
import { t, type Key } from '../../i18n/index.ts'
import { session, signIn } from '../app/session.ts'
import { toast } from '../app/toast.ts'
import Eye from '../parts/Eye.vue'
import Icon from '../parts/Icon.vue'
import Sentence from '../parts/Sentence.vue'
import SecurityCheck from './SecurityCheck.vue'
import Sheet from './Sheet.vue'

/** `close`: the player leaves it. `done`: he is signed in. */
const emit = defineEmits<{ close: []; done: [] }>()
const LIBRARY = 'https://library.a-v-a-n-t-g-a-r-d-e.com'
/** On a touch screen the keyboard would cover the sheet before anyone has read it. */
const fine = matchMedia('(pointer: fine)').matches
const identifier = ref(session.player?.username ?? ''), password = ref(''), visible = ref(false), busy = ref(false)
const message = ref<Key | null>(null)
const nameField = useTemplateRef('nameField'), passwordField = useTemplateRef('passwordField'), check = useTemplateRef('check')
/** Nothing the player did wrong. */
const calm = computed(() => message.value === 'refused.library_offline' || message.value === 'refused.offline' || message.value === 'needCheck')
const wrong = computed(() => (message.value === 'needIdentifier' ? 'name' : message.value === 'needPassword' ? 'password' : message.value === 'refused.invalid_credentials' ? 'password' : null))

/** On a phone the key after the name is called `next`: so it leads on to the password. Nobody has forgotten that yet. */
function next(event: KeyboardEvent): void {
  if (event.isComposing || !identifier.value.trim() || password.value) return
  event.preventDefault()
  passwordField.value?.focus()
}
async function submit() {
  if (busy.value) return
  if (!identifier.value.trim()) { message.value = 'needIdentifier'; nameField.value?.focus(); return }
  if (!password.value) { message.value = 'needPassword'; passwordField.value?.focus(); return }
  message.value = null
  busy.value = true
  /** Something of a guest is here, and it goes into the account. */
  const brought = !session.player && session.records.size + session.games.size > 0
  const turnstileToken = await tokenOf()
  const refused = turnstileToken ? await signIn({ identifier: identifier.value.trim(), password: password.value, turnstileToken }) : null
  busy.value = false
  if (turnstileToken && !refused) { emit('done'); toast(t(brought ? 'signedInMerged' : 'signedIn', { name: session.player?.displayName ?? '' }), { ms: brought ? 6000 : 4000 }); return }
  if (refused) { message.value = `refused.${refused}`; check.value?.renew() }
  else if (check.value?.state === 'blocked') check.value.point()
  else message.value = 'needCheck'
  if (refused === 'invalid_credentials') { passwordField.value?.focus(); passwordField.value?.select() }
}
/** The widget often needs a moment longer than the player. Empty when it waits for the player or cannot come. */
async function tokenOf(): Promise<string> {
  for (let waited = 0; waited < 15_000; waited += 200) {
    const token = check.value?.token(), state = check.value?.state
    if (token || !state || state === 'asking' || state === 'blocked') return token ?? ''
    await new Promise(done => setTimeout(done, 200))
  }
  return ''
}
</script>
<style>
/* What belongs to one field stands close, and 24 lie between one field and the next. */
.sign-in { display: grid; grid-template-columns: minmax(0, 1fr); padding: 0 16px 8px; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.sign-in a { font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }
.sign-in-where { padding-block: 0 24px; text-align: center; }
.sign-in-shows { display: block; margin-top: 8px; text-wrap: balance; }
/* The words begin under their names. */
.sign-in input { height: 44px; padding: 0; font-size: 20px; line-height: 28px; }
.sign-in > .ink-field { margin-bottom: 24px; }
.sign-in-secret > input { padding-right: 48px; }
.sign-in-secret > button { position: absolute; top: 0; right: 0; display: flex; align-items: center; justify-content: flex-end; width: 48px; height: 44px; }
.sign-in-secret > button:focus-visible { outline-offset: -2px; }
/* Two lines are kept free, so that a message moves nothing. */
.sign-in-message { display: grid; align-items: center; min-height: 48px; }
.sign-in-links { display: flex; justify-content: space-between; gap: 16px; }
.sign-in-links > a { display: flex; align-items: center; min-height: 48px; }
.sign-in-links > a + a { text-align: right; }
/* The widget is never narrower than 300px, so on the smallest phone it reaches a little over the margins. */
.sign-in > .check { margin-inline: min(0px, (100vw - 332px) / 2); }
/* A phone on its side: the two fields stand beside each other. */
@media (max-height: 480px) and (min-width: 640px) {
  .sheet-body > .sign-in { max-width: 760px; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-flow: column; grid-template-rows: auto 16px auto auto auto; column-gap: 48px; }
  .sign-in-where { grid-area: 1 / 1 / 2 / 3; padding-bottom: 16px; }
  .sign-in > .ink-field { margin-bottom: 8px; }
  .sign-in > .check { grid-area: 4 / 1 / 5 / 2; } .sign-in-message { grid-area: 4 / 2 / 5 / 3; }
  .sign-in-links { grid-area: 5 / 1 / 6 / 3; }
  .sign-in > label { grid-area: 2 / 1; } .sign-in > label + .ink-field { grid-area: 3 / 1; } .sign-in > .ink-field + label { grid-area: 2 / 2; } .sign-in > label + .sign-in-secret { grid-area: 3 / 2; }
}
</style>
