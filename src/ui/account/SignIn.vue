<template>
  <Sheet ref="sheet" :title="t(purpose ?? (session.sync === 'signed-out' ? 'signInAgain' : 'signIn'))" :page="step" :back="!!purpose" @back="back" @close="$emit('close')">
    <form id="sign-in" :key="step" ref="form" class="sign-in" :data-step="step" novalidate :aria-busy="busy" @submit.prevent="submit">
      <template v-if="purpose">
        <p class="sign-in-where">{{ t(finish ? 'codeHint' : purpose === 'register' ? 'registerHint' : 'recoverHint') }}</p>
        <template v-if="!finish">
          <label for="account-email">{{ t('email') }}</label>
          <span class="ink-field" :data-wrong="wrong === 'email' || undefined"><input id="account-email" ref="emailField" v-model.trim="email" name="email" type="email" maxlength="254" autocomplete="email" required autocapitalize="none" autocorrect="off" spellcheck="false" :readonly="busy" :aria-invalid="wrong === 'email' || undefined" aria-describedby="sign-in-message" @input="message = null"></span>
        </template>
        <template v-else>
          <label for="account-code">{{ t('emailCode') }}</label>
          <span class="ink-field" :data-wrong="wrong === 'code' || undefined"><input id="account-code" ref="codeField" v-model.trim="code" name="code" type="text" inputmode="numeric" maxlength="8" autocomplete="one-time-code" autocapitalize="none" autocorrect="off" spellcheck="false" :readonly="busy" :aria-invalid="wrong === 'code' || undefined" aria-describedby="sign-in-message" @input="message = null"></span>
          <template v-if="purpose === 'register'">
            <label for="account-user">{{ t('username') }}</label>
            <span id="account-rule">{{ t('usernameRule') }}</span>
            <span class="ink-field" :data-wrong="wrong === 'user' || undefined"><input id="account-user" ref="userField" v-model="username" name="username" type="text" maxlength="32" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" :readonly="busy" :aria-invalid="wrong === 'user' || undefined" aria-describedby="account-rule sign-in-message" @input="message = null"></span>
          </template>
        </template>
      </template>
      <template v-else>
        <p v-if="success" class="sign-in-where" role="status">{{ t(success) }}</p>
        <p v-else class="sign-in-where">{{ t('accountShared') }}<Sentence v-if="!session.player" class="sign-in-shows" :text="t('rankingShows')" /></p>
        <label for="sign-in-name">{{ t('identifier') }}</label>
        <span class="ink-field" :data-wrong="wrong === 'name' || undefined"><input id="sign-in-name" ref="nameField" v-model="identifier" name="username" type="text" maxlength="254" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next" :autofocus="fine" :aria-invalid="wrong === 'name' || undefined" aria-describedby="sign-in-message" @input="message = null" @keydown.enter="next"></span>
      </template>
      <template v-if="!purpose || finish">
        <label for="sign-in-password">{{ t(purpose ? 'newPassword' : 'password') }}</label>
        <!-- The eye comes after the field, so that Tab leads from the name to the password. A press leaves the focus in the field, and with it the keyboard of a phone. -->
        <span class="ink-field sign-in-secret" :data-wrong="wrong === 'password' || undefined"><input id="sign-in-password" ref="passwordField" v-model="password" name="password" :type="visible ? 'text' : 'password'" maxlength="1024" :autocomplete="purpose ? 'new-password' : 'current-password'" :readonly="busy" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go" :aria-invalid="wrong === 'password' || undefined" aria-describedby="sign-in-message" @input="message = null"><button type="button" :aria-label="t(visible ? 'passwordHide' : 'passwordShow')" :title="t(visible ? 'passwordHide' : 'passwordShow')" @mousedown.prevent @click="visible = !visible"><Eye :open="visible" /></button></span>
      </template>
      <SecurityCheck v-if="!finish" ref="check" />
      <div id="sign-in-message" ref="alert" class="sign-in-message" role="alert"><p v-if="message" class="message" :data-tone="calm ? 'warn' : 'crit'"><Icon name="exclamationTriangle" /><Sentence :text="t(message)" /></p></div>
      <div v-if="!purpose" class="sign-in-links">
        <button type="button" class="text-button" :disabled="busy" @click="begin('register')">{{ t('register') }}</button>
        <button type="button" class="text-button" :disabled="busy" @click="begin('recover')">{{ t('forgot') }}</button>
      </div>
    </form>
    <template #foot><div class="sheet-foot"><button type="submit" form="sign-in" data-ink :aria-disabled="busy || undefined">{{ t(action) }}</button></div></template>
  </Sheet>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { t, type Key } from '../../i18n/index.ts'
import { api, type Purpose } from '../../net/api.ts'
import { session, signIn } from '../app/session.ts'
import { toast } from '../app/toast.ts'
import Eye from '../parts/Eye.vue'
import Icon from '../parts/Icon.vue'
import Sentence from '../parts/Sentence.vue'
import SecurityCheck from './SecurityCheck.vue'
import Sheet from './Sheet.vue'

/** `close`: the player leaves it. `done`: he is signed in. */
const emit = defineEmits<{ close: []; done: [] }>()
/** The shared account service is deliberately not named in the game. */
/** On a touch screen the keyboard would cover the sheet before anyone has read it. */
const fine = matchMedia('(pointer: fine)').matches
const identifier = ref(session.player?.username ?? ''), password = ref(''), visible = ref(false), busy = ref(false)
const purpose = ref<Purpose | null>(null), finish = ref(false)
const step = computed(() => !purpose.value ? 'login' : finish.value ? 'finish' : 'start')
const action = computed(() => {
  if (!purpose.value) return busy.value ? 'signingIn' : 'signIn'
  if (!finish.value) return busy.value ? 'sendingCode' : 'sendCode'
  return busy.value ? 'savingAccount' : purpose.value
})
const email = ref(''), code = ref(''), username = ref('')
const message = ref<Key | null>(null), success = ref<Key | null>(null)
const sheet = useTemplateRef('sheet'), form = useTemplateRef('form'), alert = useTemplateRef('alert')
const emailField = useTemplateRef('emailField'), codeField = useTemplateRef('codeField'), userField = useTemplateRef('userField')
const nameField = useTemplateRef('nameField'), passwordField = useTemplateRef('passwordField'), check = useTemplateRef('check')
/** Nothing the player did wrong. */
const calm = computed(() => message.value === 'refused.library_offline' || message.value === 'refused.offline' || message.value === 'needCheck')
const wrong = computed(() => {
  switch (message.value) {
    case 'needIdentifier': return 'name'
    case 'needEmail': return 'email'
    case 'needCode': case 'refused.invalid_code': return 'code'
    case 'usernameRule': case 'refused.username_taken': return 'user'
    case 'needPassword': case 'refused.weak_password': case 'refused.invalid_credentials': return 'password'
    default: return null
  }
})

function show(mode: Purpose | null, last = false) {
  purpose.value = mode
  finish.value = last
  password.value = code.value = username.value = ''
  if (!mode) email.value = ''
  visible.value = false
  message.value = success.value = null
  void nextTick(() => {
    form.value?.parentElement?.scrollTo(0, 0)
    sheet.value?.toTitle()
  })
}
function begin(mode: Purpose) {
  if (identifier.value.includes('@')) email.value = identifier.value.trim()
  show(mode)
}
function back() {
  if (!busy.value) show(finish.value ? purpose.value : null)
}
function fail(key: Key) {
  message.value = key
  void nextTick(() => {
    const fields = { email: emailField, code: codeField, user: userField, password: passwordField, name: nameField }
    alert.value?.scrollIntoView({ block: 'nearest' })
    if (wrong.value) fields[wrong.value].value?.focus()
  })
}
async function account(mode: Purpose) {
  if (!finish.value && !emailField.value?.validity.valid) return fail('needEmail')
  if (finish.value) {
    if (!/^[0-9]{8}$/.test(code.value)) return fail('needCode')
    if (mode === 'register' && !/^[a-z0-9_]{3,32}$/.test(username.value)) return fail('usernameRule')
    if (!password.value) return fail('needPassword')
  }
  busy.value = true
  message.value = null
  const details = { email: email.value, purpose: mode }
  try {
    if (!finish.value) {
      const turnstileToken = await tokenOf()
      if (!turnstileToken) {
        if (check.value?.state === 'blocked') check.value.point()
        else fail('needCheck')
        return
      }
      const answer = await api.startAccount({ ...details, turnstileToken })
      if (!answer.ok) { check.value?.renew(); return fail(`refused.${answer.code}`) }
      show(mode, true)
      return
    }
    const answer = await api.finishAccount({ ...details, code: code.value, password: password.value, ...(mode === 'register' && { username: username.value }) })
    if (!answer.ok) return fail(`refused.${answer.code}`)
    identifier.value = mode === 'register' ? username.value : email.value
    show(null)
    success.value = mode === 'register' ? 'registered' : 'recovered'
  } finally { busy.value = false }
}

/** On a phone the key after the name is called `next`: so it leads on to the password. Nobody has forgotten that yet. */
function next(event: KeyboardEvent): void {
  if (event.isComposing || !identifier.value.trim() || password.value) return
  event.preventDefault()
  passwordField.value?.focus()
}
async function submit() {
  if (busy.value) return
  if (purpose.value) return account(purpose.value)
  success.value = null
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
.sign-in-links { display: flex; justify-content: space-between; gap: 0 16px; flex-wrap: wrap; }
.sign-in-links > .text-button { font-size: inherit; line-height: inherit; min-height: 48px; }
/* The widget is never narrower than 300px, so on the smallest phone it reaches a little over the margins. */
.sign-in > .check { margin-inline: min(0px, (100vw - 332px) / 2); }
/* A phone on its side: the two fields stand beside each other. */
@media (max-height: 480px) and (min-width: 640px) {
  .sheet-body > .sign-in[data-step=login] { max-width: 760px; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-flow: column; grid-template-rows: auto 16px auto auto auto; column-gap: 48px; }
  .sign-in-where { grid-column: 1 / -1; padding-bottom: 16px; }
  .sign-in > .ink-field { margin-bottom: 8px; }
  .sign-in[data-step=login] > .check { grid-area: 4 / 1 / 5 / 2; } .sign-in[data-step=login] .sign-in-message { grid-area: 4 / 2 / 5 / 3; }
  .sign-in-links { grid-area: 5 / 1 / 6 / 3; }
  .sign-in[data-step=login] > label { grid-area: 2 / 1; } .sign-in[data-step=login] > label + .ink-field { grid-area: 3 / 1; } .sign-in[data-step=login] > .ink-field + label { grid-area: 2 / 2; } .sign-in[data-step=login] > label + .sign-in-secret { grid-area: 3 / 2; }
}
</style>
