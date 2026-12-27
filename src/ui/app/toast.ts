import { shallowRef } from 'vue'
import type { IconName } from '../parts/iconPaths.ts'

/** A short notice on a band over the top line. There is one place and one notice at a time: the words of a new one take the place of the old. */
export interface Toast { id: number; text: string; icon?: IconName }
export const notice = shallowRef<Toast | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined, count = 0

/** For something that has happened and needs no answer, such as `Copied`. An error that needs an act belongs where the act is. */
export function toast(text: string, { icon, ms = 4000 }: { icon?: IconName; ms?: number } = {}): void {
  clearTimeout(timer)
  notice.value = { id: ++count, text, ...(icon ? { icon } : {}) }
  timer = setTimeout(() => { notice.value = null }, ms)
}
