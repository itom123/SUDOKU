import { session } from '../app/session.ts'
import { sound, wake } from '../play/sound.ts'

/** A block has landed, a switch has turned, a mark has passed: a short low tone and 8 ms of vibration, each only if the player has switched it on. */
export function land(): void {
  if (session.settings.touch) navigator.vibrate?.(8)
  if (session.settings.sound) void wake().then(() => sound.note(1))
}
