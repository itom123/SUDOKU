import { computed, ref, watch } from 'vue'
import { isBehind, session, sheet, signOut, type Refusal } from '../app/session.ts'
import { t } from '../../i18n/index.ts'
import { toast } from '../app/toast.ts'
import { sendWaiting, waiting } from '../ranking/outbox.ts'

/** Why the player is still signed in; the sheet says it. `unsaved`: something has not reached the account. Null: nobody has tried yet, and the sheet asks. */
export const stayed = ref<Refusal | 'unsaved' | null>(null)
export const leaving = ref(false)
/** The server has been told, and nothing can be taken back any more. */
export const told = ref(false)
/** Something is on its way to the account. Whoever signs out now waits for it. */
export const sending = computed(() => session.sync === 'saving' || waiting.value > 0)
/** What cannot reach the account now, or waits for a choice between two copies, would be lost. */
const loses = (): boolean => session.conflicts.length > 0 || ((session.sync === 'offline' || session.sync === 'signed-out') && (isBehind() || waiting.value > 0))
/** Nobody signs out by one touch that was meant for something else. What would be lost is said at once, and not only after a second press. */
export function askLeave(): void {
  if (leaving.value) return
  stayed.value = null
  if (loses()) stayed.value = 'unsaved'
  sheet.value = 'sign-out'
}
// While the sheet stands open, what was on its way can fail, and what has failed can get there after all.
watch([() => session.sync, waiting, () => session.conflicts.length], () => {
  if (leaving.value || sheet.value !== 'sign-out') return
  if (loses()) stayed.value ??= 'unsaved'
  else if (stayed.value === 'unsaved' && session.sync === 'saved' && !waiting.value) stayed.value = null
})
/** When the warning came up, and with it another button. A press in its first moment was still meant for the one before: the second of two quick taps. */
let warned = -Infinity
watch(stayed, now => { if (now === 'unsaved') warned = performance.now() }, { flush: 'sync' })
/** The signing out that is under way. */
let order: object | null = null
/** Whoever closes the sheet, or goes to another page, while his last saves are still on their way has changed his mind: he plays on, and stays signed in. */
watch(sheet, now => { if (now !== 'sign-out' && leaving.value && !told.value) { order = null; leaving.value = false } }, { flush: 'sync' })
/** The way out of the sheet. Once the server has been told it stands until the answer is here, because a digit that is written now would be lost. */
export function stay(): void { if (!told.value) sheet.value = null }
/** Signs out. When that would lose something, or cannot be done, the sheet stays and says so. */
export async function leave(anyway = false): Promise<void> {
  if (!session.player || leaving.value || (anyway && performance.now() - warned < 500)) return
  const mine = order = {}
  leaving.value = true
  // Finished runs that the ranking has not got yet would be lost too.
  if (!anyway && waiting.value) await sendWaiting()
  if (order !== mine) return
  const why = !anyway && waiting.value ? 'unsaved' : await signOut(anyway, () => (told.value = order === mine))
  if (order !== mine || why === 'called-off') return
  stayed.value = why
  leaving.value = told.value = false
  sheet.value = stayed.value ? 'sign-out' : null
  if (!stayed.value) toast(t('signedOut'))
}
