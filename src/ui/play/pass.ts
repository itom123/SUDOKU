/** Passes something on: with the sheet of the phone where it has one, else into the clipboard. */
export async function passOn(what: { text?: string; url?: string }): Promise<'shared' | 'copied' | 'dropped' | 'failed'> {
  if (navigator.share && matchMedia('(pointer: coarse)').matches)
    try { await navigator.share(what); return 'shared' } catch (error) { if ((error as DOMException).name === 'AbortError') return 'dropped' }
  const text = [what.text, what.url].filter(Boolean).join('\n')
  try { await navigator.clipboard.writeText(text); return 'copied' } catch { return copyByHand(text) ? 'copied' : 'failed' }
}
/** Older browsers, and pages that did not come over https, have no other way. */
function copyByHand(text: string): boolean {
  const field = document.createElement('textarea'), before = document.activeElement
  field.value = text
  field.style.cssText = 'position:fixed;opacity:0'
  document.body.append(field)
  field.select()
  try { return document.execCommand('copy') } catch { return false } finally { field.remove(); if (before instanceof HTMLElement) before.focus({ preventScroll: true }) }
}
