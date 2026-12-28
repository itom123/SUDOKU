import { faultsOf, shiftsOf, strangeFontsOf, watchShifts } from './look.ts'
import { expect, open, test } from './stand.ts'

// The instruments themselves: each of them has to find the fault that it is there for.

test('a good page has no faults', async ({ page }) => {
  await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width">
    <style>body { margin: 0; font: 14px/20px monospace } button { width: 200px; height: 44px }</style>
    <h1 style="margin:0;font-size:104px;line-height:.96">3-6</h1><p style="margin:0">Under the number</p><button>Start</button>
    <label style="display:flex;align-items:center;height:48px">Sound <button style="width:40px;height:24px"></button></label>
    <div style="height:60px;overflow:hidden"><ul style="margin:0;padding:0;height:60px;overflow-y:auto"><li>One</li><li>Two</li><li>Three</li><li>Four</li><li>Five</li></ul></div>
    <p style="margin:0;word-spacing:-3px">Each row has <i>1 to 9</i> once.</p>
    <p style="color:#6b6b6b">Soft words</p><p class="sr-only" style="position:absolute;width:1px;height:1px;overflow:hidden;font-size:8px">Only spoken</p>`)
  expect(await faultsOf(page, { oneScreen: true })).toEqual([])
})

test('faults are found', async ({ page, isMobile }) => {
  await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width">
    <style>body { margin: 0; font: 14px/20px monospace }</style>
    <p class="tiny" style="font-size:10px">Tiny</p>
    <svg class="chart" viewBox="0 0 200 20" width="100" height="10"><text y="15" font-size="20">Drawn</text></svg>
    <p class="clipped" style="width:40px;overflow:hidden;white-space:nowrap">Clipped at the side</p>
    <p class="low" style="height:12px;overflow:hidden">Two<br>lines</p>
    <button class="btn" style="width:40px;padding:0;white-space:normal">Two lines</button>
    <button class="narrow" style="width:30px;padding:0;white-space:nowrap;display:block">Too long</button>
    <p class="pale" style="color:#999">Pale</p><p class="glass" style="opacity:.4">Glass</p><p class="dark" style="background:#000;color:color-mix(in srgb, #fff 30%, #000)">Dark</p>
    <p class="first">Grandmaster</p><p class="second" style="margin-top:-34px">12-12</p>
    <main class="room" style="height:50px;overflow-y:auto"><div style="height:80px">Scrolls</div></main>
    <div class="wide" style="width:3000px;height:2000px">Wide</div>`)
  const faults = (await faultsOf(page, { oneScreen: true })).join('\n')
  expect(faults).toContain('10.0px is too small in .tiny: "Tiny"')
  expect(faults).toContain('10.0px is too small in .chart: "Drawn"')
  expect(faults).toContain('cut at the side in .clipped: "Clipped at the side"')
  expect(faults).toContain('cut above or below in .low: "Two", "lines"')
  expect(faults).toContain('a control in 2 lines in .btn: "Two lines"')
  expect(faults).toContain('larger than its control in .narrow: "Too long"')
  expect(faults).toContain('2.8:1 is too pale in .pale: "Pale"')
  expect(faults).toMatch(/is too pale in \.glass: "Glass"/)
  expect(faults).toMatch(/is too pale in \.dark: "Dark"/)
  expect(faults).toContain('stands on "12-12" in .first: "Grandmaster"')
  expect(faults).toMatch(/scrolls sideways by \d+px: .*\.wide/)
  expect(faults).toMatch(/the page is \d+px longer than the screen/)
  expect(faults).toContain('scrolls inside by 30px: .room')
  if (isMobile) expect(faults).toMatch(/a target of 40 x \d+px in \.btn: "Two lines"/)
  else expect(faults).not.toContain('a target of')
})

test('a page that jumps is found', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium measures shifts')
  await watchShifts(page)
  await open(page, '/about')
  await page.evaluate(() => { document.body.innerHTML = '<p class="late" hidden style="height:200px">Late</p><h1 class="pushed">Title</h1>' })
  await page.waitForTimeout(500)
  expect(await shiftsOf(page)).toEqual([])
  await page.evaluate(() => { document.querySelector<HTMLElement>('.late')!.hidden = false })
  await expect.poll(() => shiftsOf(page)).toEqual([expect.stringContaining('moved by')])
})

test('a font that is not ours is found', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium names the fonts')
  await open(page, '/')
  await page.evaluate(() => { document.querySelector('main')!.insertAdjacentHTML('beforeend', '<p>龘</p><p style="font-family:serif">Serif</p>') })
  const strange = (await strangeFontsOf(page)).join('\n')
  expect(strange).toContain('龘')
  expect(strange).toContain('Serif')
})
