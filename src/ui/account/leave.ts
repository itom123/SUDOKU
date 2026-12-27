import { computed, ref, watch } from 'vue'
import { isBehind, session, sheet, signOut, type Refusal } from '../app/session.ts'
import { t } from '../../i18n/index.ts'
import { toast } from '../app/toast.ts'
import { sendWaiting, waiting } from '../ranking/outbox.ts'

/** Why the player is still signed in; the sheet says it. `unsaved`: something has not reached the account. Null: nobody has tried yet, and the sheet asks. */
export const stayed = ref<Refusal | 'unsaved' | null>(null)
export const leaving = ref(false)
/** Something is on its way to the account. Whoever signs out now waits for it. */
export const sending = computed(() => session.sync === 'saving' || waiting.value > 0)
/**
 * Nobody signs out by one touch that was meant for something else. What cannot reach the account now, or waits for a choice between two
 * copies, would be lost. The sheet says so at once, and not only after a second press.
 */
export function askLeave(): void {
  if (leaving.value) return
  const cut = session.sync === 'offline' || session.sync === 'signed-out'
  stayed.value = session.conflicts.length || (cut && (isBehind() || waiting.value)) ? 'unsaved' : null
  sheet.value = 'sign-out'
}
// It has got there while the sheet stood open.
watch(() => session.sync === 'saved' && !waiting.value && !session.conflicts.length, safe => { if (safe && stayed.value === 'unsaved') stayed.value = null })
/** Signs out. When that would lose something, or cannot be done, the sheet stays and says so. */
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
