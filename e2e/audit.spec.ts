import type { Page } from '@playwright/test'
// @ts-expect-error the tools of the makers are plain JavaScript
import { faultsIn } from '../tools/audit-gates.mjs'
import { expect, test } from './stand.ts'

// The gates of docs/AUDIT.md: each of them has to find the fault that it is there for, and nothing in a page that is right.

test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || Boolean(isMobile), 'tools/audit.mjs looks with one browser, and brings its own windows')
test.slow(() => true, 'a test opens up to eight pages, each with a browser window of its own')

const STYLE = `@font-face { font-family: Game; src: url(/font); font-weight: 100 800 }
  *, *::before { box-sizing: border-box; margin: 0; padding: 0 } body { background: #fff; color: #000; font: 12px/20px Game } main { position: relative; height: 844px; overflow: clip }
  button { border: 0; background: none; color: inherit; font: inherit } b { font-weight: 600 } .field { background: #000; color: #fff }
  .head { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; height: 48px; padding: 0 16px } .head > :last-child { text-align: right }
  .button { display: flex; align-items: center; justify-content: center; width: 100%; height: 64px } .button > i { width: 40px; height: 20px; background: currentColor }
  .reading { position: relative; height: 120px } .big { position: absolute; inset: 20px 0 auto; text-align: center; font-size: 96px; line-height: 80px; font-weight: 600 }
  .twin { position: absolute; top: 60px; translate: 0 -50%; display: grid; font-size: 12px; line-height: 16px } .twin[data-side=left] { left: 16px } .twin[data-side=right] { right: 16px; text-align: right }
  .hub { position: absolute; left: -9px; top: 700px; width: 408px; height: 408px; border-radius: 50%; display: grid; justify-items: center; align-content: start; padding-top: 40px }
  .board { position: relative; width: 300px; height: 300px; margin: 0 45px; border: 2px solid } svg { display: block }`
interface Fault { gate: string; where: string; what: string }
interface Exception { gate: string; selector: string; reason: string }
/** What the gates say of a page 390 wide that holds just this. The page of the test stays empty: in it the pictures are compared. */
async function look(page: Page, body: string, { style = '', except = [], further = false }: { style?: string; except?: Exception[]; further?: boolean } = {}): Promise<string[]> {
  const context = await page.context().browser()!.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 4, reducedMotion: 'reduce' }), shown = await context.newPage()
  // With the font of the game, so that every computer finds the same.
  await context.route('http://gates.test/**', route => route.fulfill(route.request().url().endsWith('/font') ? { path: 'public/fonts/jetbrains-mono-latin.woff2' }
    : { contentType: 'text/html', body: `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><style>${STYLE}${style}</style>${body.includes('<main') ? body : `<main>${body}</main>`}` }))
  await shown.goto('http://gates.test/')
  await shown.evaluate(() => document.fonts.ready.then(() => 0))
  const { faults } = await faultsIn(shown, page, { width: 390, except, further }) as { faults: Fault[] }
  await context.close()
  return faults.map(({ gate, where, what }) => `${gate}: ${where}: ${what}`)
}
const HEAD = '<div class="head"><b>7-3</b><b class="time">3:32</b><b>38</b></div>'
const READING = '<div class="reading"><strong class="big">7-3</strong><p class="twin" data-side="left"><b>Expert</b><span>9 x 9</span></p><p class="twin" data-side="right"><b>10th</b><span>century</span></p></div>'
const SCALE = '<svg class="scale" width="390" height="24" viewBox="0 0 390 24" style="margin-top:8px"><text x="195" y="12" font-size="11" text-anchor="middle">12</text><rect y="20" width="390" height="2" /></svg>'
const HUB = '<button class="hub field"><span class="word">Continue</span></button>', BUTTON = '<button class="button field"><i></i></button>'

test('a page that is right has no faults', async ({ page }) => {
  expect(await look(page, `${HEAD}${READING}<p class="field" style="height:44px;padding:12px 16px">All time</p>${SCALE}<div class="board"></div>${BUTTON}${HUB}`)).toEqual([])
})

test('centre: what stands beside the middle of its control', async ({ page }) => {
  expect(await look(page, '<button class="button field"><i style="translate:3px 0"></i></button>')).toEqual(['centre: button.button.field "": x 3.0  y 0.0'])
  expect(await look(page, '<button class="button field"><i style="translate:0 4px"></i></button>')).toEqual(['centre: button.button.field "": x 0.0  y 4.0'])
  // The window cuts the hub off. What is seen of it is measured, sideways.
  expect(await look(page, HUB.replace('word"', 'word" style="margin-left:8px"'))).toEqual([expect.stringMatching(/^centre: button\.hub\.field "Continue": x 4\.\d {2}y 0\.0$/)])
  expect(await look(page, '<button class="button field"><span style="color:#000">Print</span></button>')).toEqual(['centre: button.button.field "Print": nothing is seen in it'])
  // Contents on a ground of their own are measured by that ground, and not by its ink.
  const inside = (by: number) => `<button class="hub" style="padding:0"><span class="field" data-centre style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;border-radius:50%;padding-top:40px"><i style="width:80px;height:20px;background:#fff;translate:${by}px 0"></i></span></button>`
  expect(await look(page, inside(0))).toEqual([])
  expect(await look(page, inside(5))).toEqual(['centre: span.field "": x 5.0  y 0.0'])
})

test('centre: a long page is looked at to its end', async ({ page }) => {
  const long = '<main style="height:3000px"><p style="height:2600px">Read</p><button class="button field"><i style="translate:3px 0"></i></button></main>'
  expect(await look(page, long)).toEqual([])
  expect(await look(page, long, { further: true })).toEqual(['centre: button.button.field "": x 3.0  y 0.0'])
})

test('centre: a line that is centred stands in the middle with what is seen of it', async ({ page }) => {
  // A question, and two answers that are wider for the finger than their words are.
  const ask = (answer: string) => `<p class="ask"><span>Keep it?</span><button style="${answer}">Yes</button><button style="${answer}">No</button></p>`, style = '.ask { display: flex; align-items: center; justify-content: center; gap: 32px } .ask > button { height: 44px }'
  expect(await look(page, ask('width:44px'), { style })).toEqual([expect.stringMatching(/^centre: p\.ask "Keep it\? Yes No": what is seen in it stands 7\.\d px left of its middle$/)])
  expect(await look(page, ask('padding:0 16px;margin:0 -16px'), { style })).toEqual([])
  // Letters that stand apart have the space behind the last one as well. A full stop leaves some empty, and that is right.
  expect(await look(page, '<p class="apart" style="text-align:center;letter-spacing:4px">Word</p>')).toEqual(['centre: p.apart "Word": what is seen in it stands 2 px left of its middle'])
  expect(await look(page, '<p style="text-align:center">It is done.</p>')).toEqual([])
  // Columns of one width are no line, and words that wrap fill their room.
  expect(await look(page, '<p class="columns"><span>Daily</span><span>Settings</span></p>', { style: '.columns { display: flex; justify-content: center } .columns > span { width: 80px; text-align: center }' })).toEqual([])
  expect(await look(page, '<p style="display:flex;justify-content:center;width:120px"><span>Please enter your user name first.</span></p>')).toEqual([])
})

test('twins: the small words beside a large number have one middle with it', async ({ page }) => {
  expect(await look(page, READING.replace('<span>century</span>', '<span>century</span><span>Baghdad</span>'))).toEqual([]) // three lines beside two, on one middle
  expect(await look(page, READING.replace('data-side="right"', 'data-side="right" style="top:68px"'))).toEqual(['twins: p.twin "10thcentury": its middle lies 8 px under that of its twin "Expert9 x 9"', expect.stringMatching(/^twins: p\.twin: the middle of both twins lies [45]\.\d px under that of their number$/)])
  expect(await look(page, READING, { style: '.twin { top: 66px !important }' })).toEqual([expect.stringMatching(/^twins: p\.twin: the middle of both twins lies [67]\.\d px under that of their number$/)])
  expect(await look(page, READING.replace('data-side="right"', 'data-side="right" style="right:22px"'))).toEqual(['twins: p.twin: 6 px nearer to the axis than its twin, or further from it'])
})

test('line: words side by side stand on one line, or have one middle, and do not run together', async ({ page }) => {
  expect(await look(page, HEAD, { style: '.head > :last-child { translate: 0 1px }' })).toEqual(['line: b.time "3:32" and div.head b "38": 1 px beside one line'])
  expect(await look(page, HEAD, { style: '.time { font-size: 19px; line-height: 25px }' })).toEqual([]) // larger, on the middle of the others
  expect(await look(page, HEAD, { style: '.time { font-size: 19px; line-height: 25px; translate: 0 -2px }' })).toHaveLength(2)
  // Two columns are no line, and what a picture says stands where it belongs.
  expect(await look(page, '<div style="display:flex;justify-content:space-between;height:300px"><p>left</p><p style="translate:0 1px">right</p></div>')).toEqual([])
  // What lies wholly under something else is not there: a row of a list under the one that waits at its foot.
  expect(await look(page, '<div style="position:relative;height:44px"><p>Hidden</p><p class="field" style="position:absolute;inset:0;padding-left:40px">Over</p></div>')).toEqual([])
  expect(await look(page, '<p class="words"><span>60 strict</span><span>26 classic</span></p>', { style: '.words { display: flex }' })).toEqual([expect.stringMatching(/^line: p\.words span "60 strict" and p\.words span "26 classic": run into each other, [\d.]+ px apart$/)])
})

test('cover: what lies over something covers it whole or not at all', async ({ page }) => {
  const band = (high: number) => `<div class="field notice" style="position:absolute;inset:0 0 auto;height:${high}px;pointer-events:none"></div>`
  expect(await look(page, `${HEAD}<div class="board"></div>${band(48)}`)).toEqual([])
  expect(await look(page, `${HEAD}<div class="board"></div>${band(24)}`)).toEqual(['7-3', '3:32', '38'].map(text => expect.stringMatching(new RegExp(`^cover: .* "${text}": the edge of div\\.field\\.notice runs through it$`))))
  expect(await look(page, `${HEAD}<div class="board"></div>${band(60)}`)).toEqual(['cover: div.board: the edge of div.field.notice runs through it'])
})

test('cover: a word stands in its field, with room at both sides', async ({ page }) => {
  // High in a circle a word can have its ends outside, although the box of the circle holds it.
  const round = (size: number) => `<p class="field round" style="width:160px;height:160px;border-radius:50%;padding-top:24px;text-align:center;font-size:${size}px">Board of today</p>`
  expect(await look(page, round(12))).toEqual([])
  expect(await look(page, round(16))).toEqual(['cover: p.field.round "Board of today": reaches out of its field p.field.round'])
  expect(await look(page, '<p class="field tight" style="width:min-content;margin-left:40px;padding:0 1px">English</p>')).toEqual(['left', 'right'].map(side => expect.stringMatching(new RegExp(`^cover: p\\.field\\.tight "English": \\d px from the ${side} edge of its field p\\.field\\.tight$`))))
  expect(await look(page, '<p class="room" style="width:40px;overflow:hidden;white-space:nowrap">Clipped at the side</p>')).toEqual(['cover: p.room "Clipped at the side": cut off at the side'])
  expect(await look(page, '<p style="width:60px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">A name that ends in points</p>')).toEqual([])
})

test('cover: the words of a drawing stand closer to it than to the field of something else', async ({ page }) => {
  const under = (gap: number) => `<p class="field spans" style="height:44px"></p>${SCALE.replace('margin-top:8px', `margin-top:${gap}px`)}`
  expect(await look(page, under(8))).toEqual([])
  expect(await look(page, under(0))).toEqual([expect.stringMatching(/^cover: svg\.scale text "12": \d(\.5)? px from the field p\.field\.spans, and \d(\.5)? px from its own drawing$/)])
})

test('type: the words of a drawing count as well, and none is too small', async ({ page }) => {
  const sizes = [11, 12, 14, 16, 20, 28].map(size => `<p style="font-size:${size}px;line-height:32px">Word</p>`).join(''), drawn = (size: number) => `<svg class="ruler" width="195" height="24" viewBox="0 0 390 48"><text x="16" y="40" font-size="${size}">Drawn</text></svg>`
  expect(await look(page, sizes + drawn(28))).toEqual([]) // 14 px, as it is seen
  expect(await look(page, sizes + drawn(36))).toEqual([expect.stringMatching(/^type: page: .*18px\/400 \(text\)$/)])
  expect(await look(page, drawn(18))).toEqual(['type: text "Drawn": 9px is too small'])
  expect(await look(page, drawn(18), { except: [{ gate: 'small', selector: '.ruler', reason: 'a picture' }] })).toEqual([])
})

test('type: every word has one of the two weights', async ({ page }) => {
  expect(await look(page, '<p><b>Yes</b></p><p>and no</p>')).toEqual([])
  expect(await look(page, '<p><strong>Yes</strong></p><p>and no</p>')).toEqual(['type: strong "Yes": its weight is 700, and ours are 400 and 600'])
})
