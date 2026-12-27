import { onBeforeUnmount, ref } from 'vue'

/** One polite message at a time. It is taken away first, so that the same words are heard twice when they are said twice. */
export function useVoice() {
  const status = ref(''), shown = ref('')
  let timer: ReturnType<typeof setTimeout> | undefined, line: ReturnType<typeof setTimeout> | undefined
  onBeforeUnmount(() => { clearTimeout(timer); clearTimeout(line) })
  function say(words: string): void {
    if (!words) return
    clearTimeout(timer)
    status.value = ''
    timer = setTimeout(() => { status.value = words }, 100)
  }
  return {
    status,
    /** What `tell` has said, as long as it takes to read it. */
    shown,
    say,
    /** The same for the ear and for the eye. */
    tell(words: string): void {
      say(words)
      clearTimeout(line)
      shown.value = words
      line = setTimeout(() => { shown.value = '' }, Math.max(4000, words.length * 90))
    },
  }
}
export type Say = ReturnType<typeof useVoice>['say']
