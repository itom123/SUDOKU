import type { Page } from '@playwright/test'

/**
 * Looks at a page as a strict reader would, and says in words what is wrong with it; an empty list when nothing is. The
 * laws are those of docs/DESIGN.md: no sideways scroll, and no scroll at all on a page that is one screen; no word that is
 * cut, stands outside its control or on another word; none under 11px (9px on a board) or too pale to read; the words of
 * a control on one line; with a finger, no target under 44px (24px for a link that stands alone and for the twelve rows of
 * the great board, none for a link in a text). With a sheet open, only the sheet is looked at.
 */
export const faultsOf = (page: Page, { oneScreen = false } = {}): Promise<string[]> => page.evaluate(oneScreen => {
  const faults: string[] = [], found = new Map<string, Set<string>>(), { clientWidth: wide, clientHeight: high, scrollWidth, scrollHeight } = document.documentElement
  const scope = document.querySelector('dialog[open]') ?? document.body
  const nameOf = (element: Element) => {
    for (let at: Element | null = element; at; at = at.parentElement) { const name = at.getAttribute('class')?.trim().split(/\s+/)[0]; if (name) return `.${name}` }
    return element.tagName.toLowerCase()
  }
  const short = (text: string) => `"${text.trim().replace(/\s+/g, ' ').slice(0, 40)}"`
  /** The same fault of the same part comes once, with the words that have it. */
  const say = (what: string, element: Element, text = element.textContent ?? '') => {
    const key = `${what} in ${nameOf(element)}`
    found.set(key, (found.get(key) ?? new Set()).add(short(text)))
  }
  const seen = (element: Element) => element.checkVisibility({ opacityProperty: true, visibilityProperty: true })

  if (scrollWidth > wide) {
    const guilty = [...document.querySelectorAll('body *')].filter(element => element.getBoundingClientRect().right > wide + 1).slice(0, 3)
    faults.push(`the page scrolls sideways by ${scrollWidth - wide}px: ${guilty.map(nameOf).join(', ')}`)
  }
  if (oneScreen) {
    if (scrollHeight > high + 1) faults.push(`the page is ${scrollHeight - high}px longer than the screen`)
    for (const element of document.querySelectorAll('.app, main, main *'))
      if (element.scrollHeight > element.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(element).overflowY) && !element.closest('.board, .ranking-list')) faults.push(`scrolls inside by ${element.scrollHeight - element.clientHeight}px: ${nameOf(element)}`)
  }

  // Colours, as the browser itself reads them.
  const dot = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!, read = new Map<string, number[]>()
  const rgba = (colour: string): number[] => {
    let value = read.get(colour)
    if (!value) { dot.clearRect(0, 0, 1, 1); dot.fillStyle = colour; dot.fillRect(0, 0, 1, 1); read.set(colour, value = [...dot.getImageData(0, 0, 1, 1).data]) }
    return value
  }
  const over = (top: number[], ground: number[], share = top[3]! / 255) => ground.map((value, i) => (i < 3 ? top[i]! * share + value * (1 - share) : 255))
  const light = (colour: number[]) => { const [r, g, b] = colour.map(value => { const c = value / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! }
  function contrastOf(element: Element): number {
    const layers: number[][] = []
    let share = 1
    for (let at: Element | null = element; at; at = at.parentElement) {
      const { backgroundColor, opacity } = getComputedStyle(at), ground = rgba(backgroundColor)
      share *= Number(opacity)
      if (ground[3]) layers.push(ground)
      if (ground[3] === 255) break
    }
    const ground = layers.reduceRight((below, layer) => over(layer, below), [255, 255, 255, 255]), ink = rgba(getComputedStyle(element).color)
    const [a, b] = [light(over(ink, ground, ink[3]! / 255 * share)), light(ground)]
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  }

  const CONTROL = 'button, a.btn, [role=menuitem], [role=menuitemradio], .btn, .segments > *'
  const words: { text: string; element: Element; left: number; right: number; top: number; bottom: number }[] = []
  const nodes = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT), range = document.createRange()
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    const element = node.parentElement!, text = node.nodeValue!
    if (!text.trim() || element.closest('script, style, noscript, title, .sr-only, .app-skip, .ag-mark, [inert], [data-copy], [data-still] [aria-hidden=true]') || !seen(element)) continue // the last two: the words on the block of a choice are those of the field under it, and what a guest sees of the ranking is a picture
    // From the first letter to the last. A space at an end is empty, and where a language has narrower ones, WebKit lays its box over the letter before it.
    range.setStart(node, text.search(/\S/)); range.setEnd(node, text.trimEnd().length)
    // A name that ends in points is seen as far as its own box goes, however long it is.
    const whole = range.getBoundingClientRect(), typed = element.closest('bdi, .typed'), ends = typed && getComputedStyle(typed).textOverflow === 'ellipsis' ? typed.getBoundingClientRect() : { left: -Infinity, right: Infinity }
    const box = new DOMRect(Math.max(whole.left, ends.left), whole.top, Math.min(whole.right, ends.right) - Math.max(whole.left, ends.left), whole.height)
    if (box.width < 1 || box.height < 1) continue

    const board = element.closest('.board, [role=grid]'), drawing = element instanceof SVGGraphicsElement ? element.getCTM() : null
    const style = getComputedStyle(element), size = parseFloat(style.fontSize) * (drawing ? Math.hypot(drawing.a, drawing.b) : 1)
    if (drawing && (box.right < 0 || box.left > wide || box.bottom < 0 || box.top > high)) continue // the ring is larger than the window
    if (size < (board ? 9 : 11) - 0.05) say(`${size.toFixed(1)}px is too small`, element, text)
    if (board) continue // it may be larger than its window, and it has states of its own

    // What a letter needs of its box: capitals and digits stand in the middle of it, Chinese and Korean fill it.
    const [above, below] = /[\u2e80-\uffef]/.test(text) ? [0.12, 0.14] : /[a-z]/.test(text) ? [0.2, 0.1] : [0.22, 0.23]
    const top = box.top + box.height * above, bottom = box.bottom - box.height * below
    // What lies outside a list that scrolls is reached by scrolling: it is neither cut nor in the way of anything.
    // A large digit is cut at its ink: beside that its place is empty, by 5 hundredths of its size at least, or by what the number says itself (parts/bearing.ts).
    let rolled = false, cut = ''
    const big = element.closest('.ink-big'), [before, after] = ['--before', '--after'].map(side => (big ? size * Math.max(0.05, Number(getComputedStyle(big).getPropertyValue(side))) + 0.5 : 1)) as [number, number]
    for (let at: Element | null = drawing ? null : element; at && at !== document.body && !rolled && !cut; at = at.parentElement) {
      const { overflowX, overflowY } = getComputedStyle(at), edge = at.getBoundingClientRect(), beyond = top < edge.top - 1 || bottom > edge.bottom + 1
      if (/hidden|clip/.test(overflowX) && (box.left < edge.left - before || box.right > edge.right + after) && !element.closest('bdi, .typed')) cut = 'cut at the side' // a player's name may end in points
      else if (beyond && /auto|scroll/.test(overflowY) && at.scrollHeight > at.clientHeight + 1) rolled = true
      else if (beyond && /hidden|clip/.test(overflowY)) cut = 'cut above or below'
    }
    if (rolled) continue
    if (!drawing || Math.abs(drawing.b) < 0.01)
      for (const { left, right, top, bottom, width, height } of range.getClientRects()) if (width > 1) words.push({ text, element, left: Math.max(left, ends.left), right: Math.min(right, ends.right), top: top + height * above, bottom: bottom - height * below })
    if (drawing) continue

    // A number that is a vessel is drawn by its outline and its ground.
    if (rgba(style.color)[3] && !element.closest(':disabled, [aria-disabled=true]')) {
      const contrast = contrastOf(element), large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 600)
      if (contrast < (large ? 3 : 4.5)) say(`${contrast.toFixed(1)}:1 is too pale`, element, text)
    }
    if (cut) say(cut, element, text)
    if (box.left < -before || box.right > wide + after) say('outside the window', element, text)
    if (oneScreen && (top < -1 || bottom > high + 1)) say('above or below the window', element, text)
    const control = element.closest(CONTROL)
    if (!control) continue
    const room = control.getBoundingClientRect(), slack = size * 0.06, lines = new Set([...range.getClientRects()].filter(line => line.width > 1).map(line => Math.round(line.top)))
    if (box.left < room.left - 1 - slack || box.right > room.right + 1 + slack || top < room.top - 1 || bottom > room.bottom + 1) say('larger than its control', element, text)
    if (lines.size > 1 && control.matches('.btn, .segments > *, [role=menuitem], [role=menuitemradio]')) say(`a control in ${lines.size} lines`, element, text)
  }
  words.forEach((a, i) => {
    for (const b of words.slice(i + 1))
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1.5 && a.element !== b.element) say(`stands on ${short(b.text)}`, a.element, a.text)
  })

  /** What lies beyond the edge of a list that scrolls is reached by scrolling, a target as well as a word. */
  const isRolled = (at: Element, top: number, bottom: number): boolean => {
    for (let box = at.parentElement; box; box = box.parentElement)
      if (box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY)) { const edge = box.getBoundingClientRect(); return top < edge.top || bottom > edge.bottom }
    return false
  }
  if (matchMedia('(pointer: coarse)').matches)
    for (const target of scope.querySelectorAll('button:enabled, a[href], input:enabled, select, [role=switch]')) {
      const { left, top, width, height } = target.getBoundingClientRect(), least = target.matches('.link, .record-board *') ? 24 : 44, x = left + width / 2, y = top + height / 2, far = least / 2 - 1
      if (!seen(target) || width <= 1 || Math.min(width, height) >= least - 0.5 || target.closest('p, .board, .sr-only, .app-skip, [aria-disabled=true]') || isRolled(target, y - far, y + far)) continue
      // What counts is where a finger is taken: a line around a switch, or a room that is larger than its drawing.
      const takes = (dx: number, dy: number) => { const hit = document.elementFromPoint(x + dx, y + dy); return hit !== null && (target.contains(hit) || (target.closest('label')?.contains(hit) ?? false)) }
      if ((width < least && !(takes(-far, 0) && takes(far, 0))) || (height < least && !(takes(0, -far) && takes(0, far))))
        say(`a target of ${Math.round(width)} x ${Math.round(height)}px`, target, target.getAttribute('aria-label') ?? undefined)
    }
  return [...faults, ...[...found].map(([fault, texts]) => `${fault}: ${[...texts].slice(0, 3).join(', ')}${texts.size > 3 ? ` and ${texts.size - 3} more` : ''}`)]
}, oneScreen)

declare global { interface Window { shifts?: { value: number; at: number; what: string }[] } }
/** Not in the types of TypeScript, because only Chromium has it. */
interface Shift extends PerformanceEntry { value: number; hadRecentInput: boolean; sources: { node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }[] }
/** To be called before the page is opened. */
export const watchShifts = (page: Page): Promise<unknown> => page.addInitScript(() => {
  const found: { value: number; at: number; what: string }[] = window.shifts = []
  const say = ({ node, previousRect: a, currentRect: b }: Shift['sources'][number]) => {
    const element = node instanceof Element ? node : node?.parentElement
    return `${element?.getAttribute('class') || element?.tagName || '?'} ${Math.round(a.x)},${Math.round(a.y)} ${Math.round(a.width)}x${Math.round(a.height)} -> ${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.width)}x${Math.round(b.height)}`
  }
  new PerformanceObserver(list => {
    for (const shift of list.getEntries() as Shift[]) if (!shift.hadRecentInput) found.push({ value: shift.value, at: shift.startTime, what: shift.sources.map(say).join('; ') })
  }).observe({ type: 'layout-shift', buffered: true })
})
/**
 * What has moved by itself since the page was opened. Only Chromium measures it. It takes what moves within half a second after a press for the
 * answer to that press. A slow computer needs longer for a long list: `answers` are the times from a press until everything stood.
 */
export const shiftsOf = (page: Page, answers: readonly (readonly [from: number, to: number])[] = []): Promise<string[]> =>
  page.evaluate(answers => window.shifts!.filter(({ value, at }) => value > 0.0005 && !answers.some(([from, to]) => at >= from && at <= to)).map(({ value, what }) => `moved by ${value.toFixed(4)}: ${what}`), answers)

/** Words that are not drawn with the fonts of the game, except those that a player has typed. Only Chromium tells. */
export async function strangeFontsOf(page: Page): Promise<string[]> {
  const cdp = await page.context().newCDPSession(page)
  async function ask(): Promise<string[]> {
    const strange = new Set<string>()
    await page.evaluate(() => {
      for (const element of document.querySelectorAll('body *'))
        element.toggleAttribute('data-words', element.checkVisibility() && !element.closest('bdi, .typed') && [...element.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.nodeValue!.trim() !== ''))
    })
    const { root } = await cdp.send('DOM.getDocument')
    const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-words]' })
    for (const nodeId of nodeIds) {
      const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
      for (const { familyName, isCustomFont } of fonts) {
        if (isCustomFont) continue
        const { outerHTML } = await cdp.send('DOM.getOuterHTML', { nodeId })
        strange.add(`${familyName}: ${outerHTML.replace(/<[^>]*>/g, '').trim().slice(0, 40)}`)
      }
    }
    return [...strange]
  }
  try {
    await cdp.send('DOM.enable')
    await cdp.send('CSS.enable')
    // A word that changes while we look is gone before its turn comes. Then all of them are asked again.
    for (let again = 4; ; again--) {
      try { return await ask() } catch (error) { if (!again || !/find node|node with given id|does not belong/i.test(String(error))) throw error }
      await page.waitForTimeout(150)
    }
  } finally { await cdp.detach() }
}

/**
 * Gives the window another size and waits until the page has followed. How long that takes is not known: WebKit on Linux tells the
 * page some hundred milliseconds later. So the place of every part has to be the same in six frames, one after the other. Only a frame
 * that was drawn counts: after it a new observer reports, and by then the page has measured itself. In a test with a clock of its own
 * requestAnimationFrame belongs to that clock, and on a slow computer six of its frames pass before one is drawn.
 */
export async function resizeTo(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height })
  await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height])
  await page.evaluate(async () => {
    const drawn = () => new Promise<void>(done => { const eye = new IntersectionObserver(() => { eye.disconnect(); done() }); eye.observe(document.documentElement) })
    const places = () => [...document.querySelectorAll('body *')].map(e => { const { x, y, width, height } = e.getBoundingClientRect(); return [x, y, width, height].map(Math.round).join() }).join(';')
    const end = performance.now() + 3000
    for (let before = '', same = 0; same < 6 && performance.now() < end;) {
      await drawn()
      const now = places()
      same = now === before ? same + 1 : 0
      before = now
    }
  })
}

/** Where the lines of these sentences end, but for their last ones: what stands before the end, a stroke, and what stands after it. */
export const lineEndsOf = (page: Page, sentences: string): Promise<string[]> => page.locator(sentences).evaluateAll(all => all.flatMap(sentence => {
  const node = sentence.firstChild as Text, text = node.data, found: string[] = [], range = document.createRange()
  let last: number | null = null
  for (let i = 0; i < text.length; i++) {
    range.setStart(node, i); range.setEnd(node, i + 1)
    const box = [...range.getClientRects()].find(({ width }) => width > 0)
    if (!box) continue
    if (last !== null && box.top > last + 5) found.push(`${text.slice(0, i)}/${text.slice(i)}`)
    last = box.top
  }
  return found
}))
/** In Chinese a line ends between two words, and none begins with a comma. The places are those of parts/words.ts. */
export const BETWEEN_WORDS = /[\u200b ]\/[^，。；：？！、）”》]/
