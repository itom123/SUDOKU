import { ref } from 'vue'
import { session, sheet, signOut, type Refusal } from '../app/session.ts'
import { t } from '../../i18n/index.ts'
import { toast } from '../app/toast.ts'
import { sendWaiting, waiting } from '../ranking/outbox.ts'

/** Why the player is still signed in; the sheet says it. `unsaved`: something has not reached the account. */
export const stayed = ref<Refusal | 'unsaved' | null>(null)
export const leaving = ref(false)
/** Signs out. When that would lose something, or cannot be done, the sheet opens. */
export async function leave(anyway = false): Promise<void> {
  if (!session.player || leaving.value) return
  leaving.value = true
  // Finished runs that the ranking has not got yet would be lost too.
  if (!anyway && waiting.value) await sendWaiting()
  stayed.value = !anyway && waiting.value ? 'unsaved' : await signOut(anyway)
  leaving.value = false
  sheet.value = stayed.value ? 'sign-out' : null
  if (!stayed.value) toast(t('signedOut'))
}
