# 07. Large boards on phones, and accessibility

Scope: 9x9, 10x10 (boxes 2 rows x 5 columns), 12x12 (3 x 4) and 15x15 (3 x 5) on phones, tablets and desktops; touch, zoom, number pad, browser gestures, safe areas, screen readers, low vision, colour, motion, dyscalculia.

Status of claims: a claim with a link was read on that page. "Computed" means arithmetic in this report. "Tested" means run on this computer (sections 4.3, 5.1, 5.2 and 7.6). "UNVERIFIED" means it still needs a source or a device test. Section 10 lists those together.

## 1. Decisions in one page

1. **One map for everything.** The number pad, the box and the candidate marks inside a cell all use the box shape: 3x3, 2x5, 3x4, 3x5 (rows x columns). A symbol always sits in the same place. This replaces "1 row of 9" and "2 rows of 6".
2. **The pad is the lens.** The pad always shows the notes of the selected cell as pressed keys, so nobody has to read a 6 px mark to know what is in the selected cell.
3. **Two board views, not free zoom.** FIT shows the whole board. CLOSE shows a box-aligned window: 10 columns x 9 rows on 15x15, 8 columns x 6 rows on 12x12. Both have six stops (2 across, 3 down). A box is never cut.
4. **Default to CLOSE when FIT is too small:** FIT cell under 24 px, or candidate marks under 9 px. In practice 15x15 opens in CLOSE on every phone, 12x12 only on short or very narrow screens, 9x9 and 10x10 almost never. One tested function decides this (5.1).
5. **CLOSE is a native scroller** with scroll snap, not a JavaScript transform. The browser then separates tap from drag for us.
6. **FIT uses aim and lift.** Touch, slide until the crosshair is on the right row and column, lift to select. This is what makes a 20 px cell usable.
7. **Never disable page zoom.** No `user-scalable=no`, no `maximum-scale`. Stop double-tap zoom with `touch-action: manipulation`. When the page itself is zoomed, the board hands one-finger drag back to the browser.
8. **Candidate digits below 9 px are replaced by position dots.** Unreadable digits are never drawn.
9. **The board is a real `role="grid"`** with one tab stop. Outside focus mode NVDA uses 1 to 9 and A to F as jump keys. Those are exactly our 15 symbols, so without a working grid role a blind player cannot enter anything.
10. **Single-letter shortcuts must avoid A to F**, and work only while focus is inside the game.
11. **Save after every move.** Pull to refresh, edge swipes and tab eviction cannot all be blocked, so a reload must cost nothing.

## 2. How existing apps show big boards

| App | Board | What it does | Evidence |
|---|---|---|---|
| Sudoku 16x16 (V. Kussakov, iPhone) | 16x16 | Whole board edge to edge. Below it, **two 4x4 pads in the box shape: one enters values, the other lights up the notes of the selected cell** (3, 8, A, F in the screenshot). The full row and column of the selected cell are shaded. Notes are drawn as a left-packed text run ("38AF"), not by position. Listing: "Zoom and Pan grid for better visibility on smaller screens" | [listing and screenshots](https://apps.apple.com/us/app/sudoku-16x16/id406902606) |
| Sudoku 16x16 - Number Puzzles (K. Virani) | 16x16 | Two-row pad ("no scrolling to find the number you need"), landscape mode, zoom because "pencil notes are tiny". **In the store's zoom screenshot the pad is gone**, the selected cell's notes are repeated as text at the top ("1,3,E,G"), and the window cuts through a box and a column | [listing and screenshots](https://apps.apple.com/us/app/sudoku-16x16-number-puzzles/id6751873523) |
| LibreSudoku (open source, Android) | up to 12x12 | Pinch zoom from 1x to **3x**, clamped to the board edge, 2x toggle around a point, animated reset. 12x12 pad is 2 rows of 6. Notes mirror the box shape, inset 7.5% at the sides and 4% top and bottom. Wide layout when width >= 560 dp and width >= 0.85 x height | [BoardZoom.kt](https://github.com/kaajjo/LibreSudoku/blob/main/app/src/main/java/com/kaajjo/libresudoku/ui/components/board/BoardZoom.kt), [BoardGeometry.kt](https://github.com/kaajjo/LibreSudoku/blob/main/app/src/main/java/com/kaajjo/libresudoku/ui/components/board/BoardGeometry.kt), [GameKeyboard.kt](https://github.com/kaajjo/LibreSudoku/blob/main/app/src/main/java/com/kaajjo/libresudoku/ui/game/components/GameKeyboard.kt), [GameBoardLayout.kt](https://github.com/kaajjo/LibreSudoku/blob/main/app/src/main/java/com/kaajjo/libresudoku/ui/game/components/GameBoardLayout.kt) |
| Privacy Friendly Sudoku (open source, Android) | 6x6, 9x9, 12x12 | Pad is always 2 rows, `size/2` per row. Note text is one quarter of the cell width, with no zoom code in the cell view | [SudokuCellView.java](https://github.com/SecUSo/privacy-friendly-sudoku/blob/master/app/src/main/java/org/secuso/privacyfriendlysudoku/ui/view/SudokuCellView.java), [SudokuKeyboardLayout.java](https://github.com/SecUSo/privacy-friendly-sudoku/blob/master/app/src/main/java/org/secuso/privacyfriendlysudoku/ui/view/SudokuKeyboardLayout.java) |
| Accessible Sudoku (J. Sturt) | 4 to 25 | "Play huge grids on small devices". Very large cells, the board runs off the edge of the screen, arrow buttons at the bottom, "100% VoiceOver compatible" | [listing and screenshots](https://apps.apple.com/us/app/accessible-sudoku/id1594352197) |

What to take from this:

- **Copy** the box-shaped second pad of Kussakov's app, merged into one pad. It solves note reading without any zoom.
- **Avoid** the two faults in the zoomed screenshot of the Virani app: the pad disappears, and the window cuts boxes.
- **Zoom is not standard.** Of 15 App Store listings found with boards of 12x12 or larger, 4 mention zoom and 11 do not. A listing that is silent may still have it. A board that is comfortable without any setup would stand out.

## 3. Target size rules that apply

| Rule | Number | Source |
|---|---|---|
| WCAG 2.2 SC 2.5.8 (AA) | 24 x 24 CSS px, or a 24 px circle centred on each undersized target that touches no other target and no other undersized target's circle | [W3C](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) |
| WCAG 2.2 SC 2.5.5 (AAA) | 44 x 44 CSS px | [W3C](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html) |
| Apple, iOS and iPadOS | 44 x 44 pt default, 28 x 28 pt minimum | [HIG Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) |
| Android | 48 x 48 dp, "about 9mm", 8 dp apart | [Android Accessibility Help](https://support.google.com/accessibility/android/answer/7101858?hl=en) |
| One-handed thumb study (Parhi, Karlson, Bederson 2006) | 9.2 mm for single taps, 9.6 mm for taps in series | [doi](https://doi.org/10.1145/1152215.1152260) |
| Hoober | 7 mm at the screen centre, 12 mm at the corners. He sums up another study as "4 millimeters is sort of a disaster" | [UXmatters part 3](https://www.uxmatters.com/mt/archives/2017/07/design-for-fingers-touch-and-people-part-3.php) |

Three consequences:

- **Browser zoom does not count.** W3C notes that zooming in does not change a target's size in CSS pixels ([source](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)). Our own CLOSE view does change it, because the cells are laid out larger.
- **The real test for a board is the pitch.** With 1 px rules, a cell of 23 px has a pitch of 24 px and the circles only touch. A 22 px cell (pitch 23) fails. Use 24 px as the design number.
- A 15x15 FIT cell on a phone is 3.6 to 4.1 mm (table 4.1). That is the size Hoober calls a disaster. It cannot be a plain tap target.

## 4. The real numbers

### 4.1 FIT view: the whole board, 16 px margins

Computed. Rules deducted: 2 px outer frame each side, 2 px between boxes, 1 px between cells. Cells are rounded down to whole pixels. Candidate size is the largest JetBrains Mono size that fits the box-shaped layout with 1 px padding and 1 px between rows. "Angle" is the height of a candidate digit seen from 32.2 cm, the mean distance measured for web pages on phones ([Bababekova 2011](https://pubmed.ncbi.nlm.nih.gov/21499163/)).

| Viewport | Board | Cell px | Cell mm | Main symbol px | Candidate font px | Candidate angle | Verdict |
|---|---|---|---|---|---|---|---|
| 360 | 9 | 34 | 6.4 | 23 | 13.2 | 0.32 deg | good |
| 360 | 10 | 31 | 5.8 | 21 | 9.6 | 0.23 deg | good |
| 360 | 12 | 25 | 4.7 | 17 | 9.1 | 0.22 deg | just passes |
| 360 | **15** | **20** | **3.8** | 14 | **6.0** | **0.15 deg** | **fails size and legibility** |
| 390 | 9 | 38 | 6.3 | 26 | 15.0 | 0.32 deg | good |
| 390 | 10 | 34 | 5.6 | 23 | 10.6 | 0.23 deg | good |
| 390 | 12 | 28 | 4.6 | 19 | 10.5 | 0.23 deg | passes |
| 390 | **15** | **22** | **3.6** | 15 | **6.6** | **0.14 deg** | **fails size and legibility** |
| 430 | 9 | 42 | 7.0 | 29 | 16.8 | 0.36 deg | good |
| 430 | 10 | 38 | 6.3 | 26 | 12.0 | 0.26 deg | good |
| 430 | 12 | 31 | 5.1 | 21 | 11.8 | 0.25 deg | good |
| 430 | **15** | 25 | 4.1 | 17 | **7.6** | **0.16 deg** | size passes, **legibility fails** |

Wider screens, by width alone. These are upper limits: height decides on a real screen, see 4.5.

| Viewport | 9 | 10 | 12 | 15 | 15x15 candidate font |
|---|---|---|---|---|---|
| 768 | 80 | 72 | 59 | 47 | 15.0 |
| 1024 | 108 | 97 | 81 | 64 | 20.6 |
| 1440 | 154 | 139 | 115 | 92 | 30.0 |

At 320 px (the WCAG reflow width) the cells are 30, 27, 22 and 17 px, so 12x12 and 15x15 need CLOSE there.

Physical sizes use 0.1875 mm per CSS px at 360 (from Android's own "48 dp is about 9 mm") and 0.1657 mm at 390 and 430 (460 ppi at 3x, [iPhone 16 data](https://useyourloaf.com/blog/iphone-16-screen-sizes/)).

### 4.2 CLOSE view: a box-aligned window

| Viewport | Board | Window | Cell px | Cell mm | Candidate font px | Angle | Gain |
|---|---|---|---|---|---|---|---|
| 360 | 15 | 10 x 9 | 31 | 5.8 | 9.6 | 0.23 deg | 1.55x |
| 390 | 15 | 10 x 9 | 34 | 5.6 | 10.6 | 0.23 deg | 1.55x |
| 430 | 15 | 10 x 9 | 38 | 6.3 | 12.0 | 0.26 deg | 1.52x |
| 360 | 12 | 8 x 6 | 39 | 7.3 | 15.4 | 0.38 deg | 1.56x |
| 390 | 12 | 8 x 6 | 43 | 7.1 | 17.0 | 0.37 deg | 1.54x |
| 430 | 12 | 8 x 6 | 48 | 8.0 | 19.1 | 0.41 deg | 1.55x |

(Window is columns x rows.)

Why 10 columns: it is exactly two boxes of five, and it gives level 12 the same cell size the player already learned on the 10x10 board of level 10. The window of the 15x15 board has the same width as a full 10x10 board.

The window is shorter than the full board by 29 px (360), 32 px (390) and 41 px (430). That strip holds the pan buttons and the locator map, so the page does not jump when the view changes.

### 4.3 What is legible

- Reading speed is at its maximum when the letter height (x-height) is between about 0.2 and 2 degrees ([Legge and Bigelow 2011](https://doi.org/10.1167/11.5.8)). Digits have no x-height, so this report applies 0.2 degrees to the digit height. That is an adaptation, not a finding of the paper.
- Read from the font file: JetBrains Mono digits and capitals are 0.73 em tall, every glyph advances 0.60 em, and the ink is 0.42 to 0.50 em wide ([font](https://github.com/JetBrains/JetBrainsMono)).
- 0.2 degrees at 32.2 cm is 1.12 mm. That is a font size of 8.2 px at 360 and 9.3 px on an iPhone. **Working minimum for candidate digits: 9 px** (0.19 degrees on an iPhone).
- Minimum cell for 9 px candidates (computed): 25 px on 9x9 and 12x12, 29 px on 10x10 and 15x15. So candidates can be digits in FIT from a viewport of 271 px (9x9), 336 px (10x10), 349 px (12x12) and **487 px (15x15)**.
- 0.2 degrees is the edge of fluent reading for normal sight. It leaves no reserve for low vision. That is why the pad repeats the notes at 24 px.

**Render test.** The layouts were drawn with the real font at 3 device pixels per CSS px in Chrome 159 and inspected enlarged. No glyph was clipped and none overlapped. 8 and B stay distinct at 9 px. The tightest accepted case is 12x12 at 360 px (25 px cell, 9.1 px marks): the rows are 1 px apart and look crowded, so ZOOM is offered there. The 2 px dots stay separate even in a 20 px cell. This proves that the shapes render, not that everyone can read them at arm's length.

### 4.4 Number pad keys

Key width with 16 px margins and 1 px rules between keys (computed):

| Viewport | 9: 3 x 3 | 10: 2 x 5 | 12: 3 x 4 | 15: 3 x 5 | rejected: 9 in one row | rejected: 12 as 2 x 6 |
|---|---|---|---|---|---|---|
| 320 | 94 | 56 | 70 | 56 | 30 | 46 |
| 360 | 107 | 64 | 80 | 64 | 35 | 53 |
| 390 | 117 | 70 | 87 | 70 | 38 | 58 |
| 430 | 130 | 78 | 97 | 78 | 42 | 64 |

(Pad shapes are rows x columns.)

- With 48 px high keys, every chosen pad passes 44 x 44 (AAA) and 48 dp, down to a 320 px screen. A single row of nine fails 44 px on all of these phones.
- 2 x 6 for 12x12 would also pass and would save one row (49 px). It is rejected because it breaks the "same place" rule. Height is the only reason to go back to it.

### 4.5 Real cell sizes, height included

Output of the function in 5.1. The first number is the FIT cell in px. Bold means the board opens in CLOSE, with the window in columns x rows. The visible heights are planning values with the browser bars showing, UNVERIFIED on devices.

| Visible size | Layout | 9x9 | 10x10 | 12x12 | 15x15 |
|---|---|---|---|---|---|
| 320 x 568 | `phone-compact` | 32 | 29 | 23, **CLOSE 36** (8 x 6) | 18, **CLOSE 29** (10 x 9) |
| 360 x 560 | `phone-compact` | 33 | 31 | 25 | 19, **CLOSE 30** (10 x 9) |
| 360 x 640 | `phone` | 34 | 31 | 25 | 20, **CLOSE 31** (10 x 9) |
| 375 x 553 | `phone-compact` | 33 | 32 | 24, **CLOSE 41** (8 x 6) | 19, **CLOSE 29** (10 x 9) |
| 390 x 664 | `phone` | 38 | 34 | 28 | 22, **CLOSE 34** (10 x 9) |
| 430 x 740 | `phone` | 42 | 38 | 31 | 25, **CLOSE 38** (10 x 9) |
| 768 x 954 | `tablet` | 65 | 64 | 48 | 38 |
| 820 x 1106 | `tablet` | 82 | 74 | 61 | 48 |
| 844 x 340, inset 59 | `phone-land` | 34 | 30 | 25 | 20, **CLOSE 34** (10 x 9) |
| 800 x 280 | `phone-land` | 27 | 24, **CLOSE 64** (5 x 4) | 20, **CLOSE 42** (8 x 6) | 16, **CLOSE 42** (10 x 6) |
| 1024 x 690 | `wide` | 64 | 53 | 48 | 35 |
| 1180 x 740 | `wide` | 70 | 62 | 52 | 41 |
| 1440 x 790 | `wide` | 75 | 67 | 56 | 44 |
| 1920 x 950 | `wide` | 89 | 80 | 66 | 53 |

- Short phones are limited by height, not width: at 375 x 553 the 12x12 board falls to 24 px cells and opens in CLOSE.
- All tablet and desktop sizes in the table open in FIT, with 35 to 53 px cells on 15x15. Only small, nearly square windows still open in CLOSE.
- Pad keys in the side panels are narrower than in portrait. For 15 symbols they are 28 to 46 px wide on landscape phones, 36 px at 1024, 43 px at 1180 and 64 px at 1440. That passes 24 px (AA) but not always 44 px, so make them at least 48 px high.

## 5. Interaction

### 5.1 When a board zooms

One function decides the layout, the view and the cell size. Never decide from the device name.

```ts
const BOX: Record<number, [number, number]> = { 9: [3, 3], 10: [2, 5], 12: [3, 4], 15: [3, 5] } // rows, columns
const WINDOWS: Record<number, [number, number][]> = {   // CLOSE windows: columns, rows. Best first, whole boxes only
  9: [[6, 6], [6, 3], [3, 3]],
  10: [[5, 4], [5, 2]],
  12: [[8, 6], [8, 3], [4, 6], [4, 3]],
  15: [[10, 9], [10, 6], [5, 9], [5, 6], [5, 3]],
}
const rules = (cells: number, box: number) => 4 + (cells / box - 1) * 2 + (cells - cells / box)
export const markFit = (cell: number, n: number) =>
  Math.min((cell - 2) / BOX[n][1] / 0.6, ((cell - 2) / BOX[n][0] - 1) / 0.73)
const readable = (cell: number, n: number) => cell >= 24 && markFit(cell, n) >= 9
const cellFor = (W: number, H: number, n: number, cols: number, rows: number) =>
  Math.floor(Math.min((W - rules(cols, BOX[n][1])) / cols, (H - rules(rows, BOX[n][0])) / rows))

function stack(w: number, h: number, n: number) {
  const tablet = w >= 600 && h >= 800
  const compact = !tablet && (h < 600 || w < 336)
  const [head, gap, tool, key, margin] =
    tablet ? [56, 16, 56, 56, 32] : compact ? [40, 4, 44, 44, w < 336 ? 8 : 16] : [44, 8, 48, 48, 16]
  const padRows = BOX[n][0]
  const H = h - head - 3 * gap - tool - (padRows * key + padRows + 3) - Math.max(gap, 8)
  const scrolls = H < 240                                // the page scrolls, width decides
  return { name: tablet ? 'tablet' : compact ? 'phone-compact' : 'phone', W: w - 2 * margin, H: scrolls ? 1e4 : H, scrolls, strip: 28 }
}
function columns(w: number, h: number, n: number, inset: number) {
  const low = h < 500
  const [head, vertical, gap, minKey] = low ? [0, 8, 16, 28] : [48, 24, 24, 36]
  const panel = BOX[n][1] * minKey + BOX[n][1] + 3       // narrowest pad that still works
  const W = w - 2 * Math.max(low ? 16 : 24, inset) - 2 * gap - 2 * panel
  return { name: low ? 'phone-land' : 'wide', W: Math.min(W, 820), H: Math.min(h - head - 2 * vertical, 820), scrolls: false, strip: 0 }
}
/** w, h: visible size (svw, svh). inset: the larger of the left and right safe areas. */
export function plan(w: number, h: number, n: number, inset = 0) {
  const s15 = stack(w, h, 15), c15 = columns(w, h, 15, inset)
  const fit15 = (L: { W: number; H: number }) => cellFor(L.W, L.H, 15, 15, 15)
  const three = w > h && w >= 640 && c15.H >= 264 && fit15(c15) > (s15.scrolls ? 0 : fit15(s15))
  const L = three ? columns(w, h, n, inset) : stack(w, h, n)   // same layout for every board size
  const fit = cellFor(L.W, L.H, n, n, n)
  let win = WINDOWS[n][0], close = 0
  for (win of WINDOWS[n]) {
    close = Math.min(64, cellFor(L.W, L.H - L.strip, n, win[0], win[1]))
    if (readable(close, n)) break
  }
  const view = readable(fit, n) ? 'FIT' : 'CLOSE'
  return { layout: L.name, view, fit, close, win, canZoom: fit < 44, pageScrolls: L.scrolls }
}
```

- **Tested:** this exact code was run for every window from 195 x 280 to 1920 x 1400 in 5 px steps, for all four boards, and again for landscape phones with 62 px side insets: 356,632 cases. No default view has a cell under 24 px or a candidate under 9 px. A first version with only one CLOSE window per board failed on short and landscape screens, which is why each board has a list.
- `w` and `h` come from an invisible element of `100svw` x `100svh`, watched by a `ResizeObserver`. Do not use `window.innerHeight`: it changes when the browser bar moves.
- The layout is chosen for 15x15 and reused for every board, so the controls never move between levels.
- First entry to a 15x15 stage on a phone: show FIT for 600 ms so the player sees the whole board, then go to CLOSE. With reduced motion, start in CLOSE.
- Remember the last view per board size.
- Ways to switch: the ZOOM tool, the key `Z`, or a pinch on the board. ZOOM is disabled when `canZoom` is false.
- On 9x9 and 10x10 CLOSE is only a low-vision aid.

### 5.2 One finger: select or drag

| State | One finger, short | One finger, moving | Two fingers | `touch-action` on the board |
|---|---|---|---|---|
| FIT on a phone | selects on lift | **aims**: the crosshair follows, lift selects, sliding off the board cancels | spread opens CLOSE at that point | `none` |
| CLOSE | selects | **pans** (native scroll, snaps to boxes) | browser zoom | `pan-x pan-y pinch-zoom` |
| FIT on tablet or desktop touch | selects on lift | aims | browser zoom | `pinch-zoom` |
| Page itself is zoomed | selects | pans the page | browser zoom | `auto` |

Why aim and lift:

- A 1988 study found that continuous feedback until the selection is confirmed gave fewer errors than other touch strategies ([Potter, Weldon, Shneiderman](https://doi.org/10.1145/57167.57171)).
- Shift (2007) let people pick small targets by sliding and lifting, with much lower error rates than plain touch ([Vogel and Baudisch](https://doi.org/10.1145/1240624.1240727)). Shift shows a callout. We do not need one: the shaded row and column stick out past the finger on all four sides.
- Selecting on lift, with a way to cancel, also satisfies pointer cancellation ([SC 2.5.2](https://www.w3.org/WAI/WCAG22/Understanding/pointer-cancellation.html)).

Rules for the builder:

- CLOSE is `overflow: auto; scroll-snap-type: both mandatory; overscroll-behavior: contain`, with `scroll-snap-align: start` on the first cell of each allowed stop. When the browser starts to scroll it cancels the pointer, so a plain `click` handler is safe and needs no distance threshold.
- When the selection leaves the window (arrow keys, next empty cell, hint), scroll to the nearest stop that contains it.
- **Panning must also work without dragging.** [SC 2.5.7 (AA)](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html) excepts behaviour that comes from the browser, which may cover native scrolling, but people who use switches or voice control need buttons anyway. A 28 px strip under the window has four buttons and a map, in symmetry: left, up, map, down, right. In side-by-side layouts it sits under the tools. At 28 px high the buttons pass 24 px (AA), not 44.
- Tested in desktop Chrome with scripted scrolling: a 10 x 9 window over 15x15 always came to rest on column 1 or 6 and row 1, 4 or 7. Flings by finger still need a device.
- Selecting several cells on touch: long press 350 ms, then drag. On a mouse: plain drag, or Ctrl and click. The 350 ms is a proposal, tune it on devices.

### 5.3 Pad and thumb zone

- Hoober's observations: 75% of users touch with one thumb only, fewer than half hold the phone in one hand, 36% cradle it in the second hand ([part 1](https://www.uxmatters.com/mt/archives/2017/03/design-for-fingers-touch-and-people-part-1.php)). People prefer to touch the middle of the screen ([part 2](https://www.uxmatters.com/mt/archives/2017/05/design-for-fingers-touch-and-people-part-2.php)), and accuracy is worst at the corners (12 mm).
- So the pad sits directly under the tools at the bottom, and corner keys must be large. A 15x15 corner key is 64 x 48 px, or 12.0 x 9.0 mm at 360.
- Order from top to bottom: header, board, tools, pad. The tools are a row of five, the same grid as the 15-symbol pad: `UNDO  ERASE  NOTES  HINT  ZOOM`. NOTES is on the centre axis because it is used most.
- Each key shows the symbol at 24 px and the remaining count at 12 px. A finished symbol stays in place, dimmed, with a dashed border. Never hide or move a key.
- In NOTES mode a tap toggles the note, and the key is drawn inverted while the note exists. In digit mode the notes of the selected cell appear as a small filled square in the key corner.

### 5.4 Browser gestures without blocking zoom

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
```

```css
html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
html.playing, html.playing body { overscroll-behavior: none; }
.game {
  touch-action: manipulation;              /* no double-tap zoom, pinch still works */
  -webkit-user-select: none; user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
}
.board[data-gesture="aim"]  { touch-action: none; }
.board[data-gesture="pan"]  { touch-action: pan-x pan-y pinch-zoom; }
.board[data-gesture="fit"]  { touch-action: pinch-zoom; }
.board[data-gesture="page"] { touch-action: auto; }
.prose, .hint-text { -webkit-user-select: text; user-select: text; }
```

```ts
// If the page is zoomed, one finger must move the page again.
const vv = window.visualViewport
vv?.addEventListener('resize', () => { pageZoomed.value = vv.scale > 1.01 })
```

| Problem | Fix | Support and limits |
|---|---|---|
| Double-tap zoom | `touch-action: manipulation` on the game root. WebKit applies it to all children ([WebKit](https://webkit.org/blog/5610/more-responsive-tapping-on-ios/)) | iOS 9.3, Chrome Android 36 ([data](https://github.com/mdn/browser-compat-data/blob/main/css/properties/touch-action.json)) |
| Aim, pan and pinch control | `none`, `pan-x`, `pan-y`, `pinch-zoom` | iOS 13; Chrome Android 36, `pinch-zoom` 56. `pan-up`, `pan-down`, `pan-left` and `pan-right` do not exist in Safari (same data) |
| Text selection | both `-webkit-user-select` and `user-select` | **The prefix is still needed**: iOS lists the plain property only from 27.3 ([data](https://github.com/mdn/browser-compat-data/blob/main/css/properties/user-select.json)) |
| Long-press callout | `-webkit-touch-callout: none` | iOS only ([data](https://github.com/mdn/browser-compat-data/blob/main/css/properties/-webkit-touch-callout.json)). On Android, cancel `contextmenu` on the board only |
| Pull to refresh | `overscroll-behavior: none` on the root ([Chrome](https://developer.chrome.com/blog/overscroll-behavior)) | Chrome Android 63, iOS 16. In Safari, and in Chrome before 144, it does nothing on a container that has no overflow ([data](https://github.com/mdn/browser-compat-data/blob/main/css/properties/overscroll-behavior.json)). Whether it stops the iOS pull to refresh on a page that does not scroll is UNVERIFIED |
| Safety net | save the state after every move, restore on load | always works |

Rules:

- **Do not set `user-scalable=no` or `maximum-scale`.** Safari has ignored them since iOS 10 ([WebKit](https://webkit.org/blog/7367/new-interaction-behaviors-in-ios-10/)), so they only harm Android users with low vision. The axe rule fails `user-scalable=no` and any `maximum-scale` under 2 ([Deque](https://dequeuniversity.com/rules/axe/4.10/meta-viewport)).
- `touch-action: none` can stop people with low vision from zooming ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action)). It is allowed here in one state only: FIT, on a phone, page not zoomed. The first pinch opens CLOSE, the next pinch zooms the page, and the header, tools and pad always allow a pinch.
- A change of `touch-action` during a gesture does not affect that gesture (same MDN page), so set it from state, not inside a handler.
- Do not put `<input>` elements in cells. They open the keyboard and cover the pad.

### 5.5 Safe areas and viewport height

- iPhone 16: portrait 59 top and 34 bottom; landscape 59 left and right, 21 bottom ([source](https://useyourloaf.com/blog/iphone-16-screen-sizes/)). iPhone 17: portrait 62 and 34; landscape 62 left and right, 20 top and 20 bottom ([source](https://useyourloaf.com/blog/iphone-17-screen-sizes/)).
- From Chrome 135 on Android the page can extend under the gesture bar ([Chrome](https://developer.chrome.com/docs/css-ui/edge-to-edge)). The bottom pad row needs the inset there too.

```css
.game {
  min-height: 100svh;
  padding: max(0px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right))
           max(8px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left));
}
```

`svh` needs iOS 15.4 or Chrome Android 108 ([data](https://github.com/mdn/browser-compat-data/blob/main/css/types/length.json)); put `min-height: 100vh` before it as a fallback. Use `svh`, not `dvh`, so the board does not resize while the browser bar moves.

## 6. Specification per breakpoint

The function in 5.1 picks the layout. In words:

| Layout | Condition | Arrangement | Header | Side margin / gap | Tool | Pad key height |
|---|---|---|---|---|---|---|
| `phone` | not one of the others | stack: header, board, tools, pad | 44 | 16 / 8 | 48 | 48 |
| `phone-compact` | height < 600 or width < 336 | stack | 40 | 16 / 4 (margin 8 below 336 wide) | 44 | 44 |
| `tablet` | width >= 600 and height >= 800 | stack | 56 | 32 / 16 | 56 | 56 |
| `phone-land` | wider than high, width >= 640, height 280 to 499, larger 15x15 cell than the stack | tools, board, pad | inside the left panel | max(16, inset) / 16 | 5 stacked, 44 each | 48 to 64 |
| `wide` | same test, height >= 500 | tools, board, pad | 48 | max(24, inset) / 24 | 5 stacked, 44 to 56 each | 56 to 72 |

If less than 240 px of height would be left for the board, the page scrolls and the width alone sets the cell. That happens at high browser zoom.

What each reference width gets:

| Width | Layout | 9x9 | 10x10 | 12x12 | 15x15 | Pad keys for 15 |
|---|---|---|---|---|---|---|
| 360 (x 640) | `phone` | FIT 34 | FIT 31 | FIT 25, CLOSE 39 on request | **CLOSE 31**, FIT 20 on request | 64 x 48 |
| 390 (x 664) | `phone` | FIT 38 | FIT 34 | FIT 28, CLOSE 43 on request | **CLOSE 34**, FIT 22 on request | 70 x 48 |
| 430 (x 740) | `phone` | FIT 42 | FIT 38 | FIT 31, CLOSE 48 on request | **CLOSE 38**, FIT 25 on request | 78 x 48 |
| 768 (x 954) | `tablet` | FIT 65 | FIT 64 | FIT 48 | FIT 38 | 110 x 56 (pad at most 560 wide, centred) |
| 1024 (x 690) | `wide` | FIT 64 | FIT 53 | FIT 48 | FIT 35 | 36 x 56 |
| 1440 (x 790) | `wide` | FIT 75 | FIT 67 | FIT 56 | FIT 44 | 64 x 56 |

Fixed sizes:

- Main symbol: 0.68 x cell. Givens at weight 700, entries at 400.
- Candidate digits: `min(markFit(cell, n), max(10, 0.3 * cell))`. When `markFit` is under 9 draw dots: 2 x 2 px squares in the same box positions.
- Rules: 1 px between cells, 2 px between boxes, 2 px frame.
- On screens with 2 or 3 device pixels per CSS px the cell may snap to a device pixel: `Math.floor(size * devicePixelRatio) / devicePixelRatio`. At 360 px and 3x this gives 20.33 instead of 20.
- Panels in `wide` and `phone-land` are equally wide, at most 340 px. Board at most 820 px.
- **Do not lock the orientation** ([SC 1.3.4, AA](https://www.w3.org/WAI/WCAG22/Understanding/orientation.html)).
- A game is exempt from the rule against two-way scrolling, but only the game part. Menus, level lists, settings and hint text must reflow at 320 px ([SC 1.4.10](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html)).

## 7. Accessibility

### 7.1 What blind players use today

| App | Practice | Source |
|---|---|---|
| Blindfold Sudoku (Objective Ed) | "you play by listening": tap a cell to hear it, **swipe right to hear the row, down to hear the column, up to hear the square**. Different sounds for givens and own entries. Several candidates per cell. The player sets how much is spoken and how fast | [listing](https://apps.apple.com/us/app/blindfold-sudoku/id915175243) |
| Sudoku - No Ads & Offline (N. Sarigul) | "any cell can read its whole row, column or box, and hints say where their cells are"; text up to twice as large; follows Reduce Motion and Differentiate Without Color | [listing](https://apps.apple.com/us/app/sudoku-no-ads-offline/id6502922368) |
| Hue9 | pairs each colour with a symbol, so nothing depends on colour alone | [listing](https://apps.apple.com/us/app/hue9-color-sudoku-puzzle/id6758043250) |

The shared need is a **spoken row, column and box on demand**. Moving through 15 cells to rebuild a row in memory is not playable. These are vendors' descriptions. No first-hand accounts from blind players could be read: AppleVis refused the request and web search was unavailable. Test with blind players before claiming that the game is accessible to them.

### 7.2 Why the grid role is required

NVDA's browse mode uses single letters to jump: `a` annotation, `b` button, `c` combo box, `d` landmark, `e` edit field, `f` form field, and `1` to `9` for headings of that level ([NVDA user guide](https://download.nvaccess.org/documentation/userGuide.html)). Together these are exactly our 15 symbols. In focus mode the keys reach the page. NVDA switches to focus mode by itself when focus lands on a control that needs it. `role="grid"` with real focus on a cell is how we ask for that. Test it: it is the most likely total failure for a blind player, on every level.

### 7.3 Structure

```html
<main>
  <h1 class="visually-hidden">Level 12, stage 3</h1>
  <div role="grid" aria-label="Sudoku board, 15 by 15, boxes of 3 rows by 5 columns"
       aria-describedby="board-keys">
    <div role="row"> <!-- 15 rows, 15 cells each, all in the DOM -->
      <div role="gridcell" tabindex="-1" aria-readonly="true"
           aria-label="5, given, row 4, column 7">5</div>
      <div role="gridcell" tabindex="0"
           aria-label="empty, notes 2, 5, A, row 4, column 8">
        <svg aria-hidden="true"><!-- marks --></svg>
      </div>
    </div>
  </div>
  <div role="toolbar" aria-label="Tools"> <!-- 5 buttons --> </div>
  <div role="group" aria-label="Symbols"> <!-- 9, 10, 12 or 15 buttons --> </div>
  <div role="group" aria-label="Move the view"> <!-- CLOSE only --> </div>
  <p id="board-keys" hidden>Arrow keys move. Type a symbol to place it. N switches notes. R, V and X read the row, column and box.</p>
  <div id="status" role="status" aria-live="polite" aria-atomic="true" class="visually-hidden"></div>
</main>
```

| Part | Role and state | Notes |
|---|---|---|
| Board | `grid`, `row`, `gridcell` | Real elements, not canvas, so a finger can explore them with VoiceOver or TalkBack. All cells stay in the DOM in both views, so `aria-rowcount` and `aria-colcount` are not needed (APG asks for them only when rows or columns are missing) |
| Focus | one cell has `tabindex="0"`, all others `-1`; arrows move real focus | [APG grid pattern](https://www.w3.org/WAI/ARIA/apg/patterns/grid/). At the edge focus stays; wrapping "would be disorienting" |
| Givens | `aria-readonly="true"`, still focusable | allowed by [ARIA 1.2](https://www.w3.org/TR/wai-aria-1.2/#grid). Never `disabled`: the player must be able to read them |
| Conflict | `aria-invalid="true"` and the word in the label | ARIA 1.2 supports it on `gridcell`. Remove it when solved |
| Selection | leave out `aria-selected` for normal play. Add it, with `aria-multiselectable="true"` on the grid, only in multi-select | ARIA: not on descendants that are not selectable |
| Notes | in the cell's label. Marks are `aria-hidden` | One SVG `<text>` per cell with a list of x and y positions draws all marks. One element per mark would mean up to 3,375 on 15x15 |
| Pad key | `button`, name starts with the visible symbol: "5, 3 left". In NOTES mode add `aria-pressed` | a name that starts with the visible text keeps "Tap 5" working in voice control |
| Finished symbol | `aria-disabled="true"`, name "5, complete" | stays focusable |
| NOTES, ZOOM | `aria-pressed="true"` or `"false"` | the name never changes |
| Timer | `role="timer"`, no live updates | off by default |
| Completion | `role="dialog"`, `aria-modal="true"`, labelled by its heading, focus moves in and returns | not `alert` as well |

**Label order: value, state, position.** The part that changes comes first, so a player can move on without waiting for the coordinates. Setting "Cell speech": *Full* (default) or *Short* (value and state only). Short exists because NVDA and JAWS may add their own row and column numbers, which would be spoken twice (UNVERIFIED, test per screen reader).

### 7.4 Keyboard

| Key | Action |
|---|---|
| Arrows | one cell |
| Home, End | first, last cell of the row |
| Ctrl+Home, Ctrl+End | first, last cell of the board |
| Page Up, Page Down | one box up, down |
| 1 to 9, A to F | place the symbol, or toggle the note in NOTES mode |
| Shift + symbol | the other mode, once |
| Backspace, Delete, 0 | erase |
| N | notes on or off |
| R, V, X | read the row, the column (vertical), the box |
| M | read what is missing in the row, column and box |
| W | where am I: position, notes, progress |
| J, Shift+J | next, previous empty cell |
| K | next conflict |
| U or Ctrl+Z, Y or Ctrl+Shift+Z | undo, redo |
| H | hint |
| Z | FIT or CLOSE |
| Escape | clear multi-select, close a panel |
| ? | list of keys |

**Reading the keys:** take the symbol from `event.key`. If that is not 1 to 9 or A to F, use `event.code` (`Digit1`, `Numpad1`, `KeyA`). This covers Shift+1, which types "!", and letter keys that report a Korean letter when Korean input is on.

No shortcut uses A, B, C, D, E or F, on any level, so the keys never change meaning. Single-letter shortcuts are allowed at level A when they can be turned off, remapped, or are active only on focus ([SC 2.1.4](https://www.w3.org/WAI/WCAG22/Understanding/character-key-shortcuts.html)). Bind them to the game region, never to `window`.

Every reading command also needs a button for touch users, in a READ panel: row, column, box, missing, next empty.

### 7.5 Exact spoken texts

Cell label, built from parts in this order: value, state, notes, position.

| Part | English | Simplified Chinese | Korean |
|---|---|---|---|
| Given | 5, given | 5，已知数 | 5, 주어진 숫자 |
| Entry | 5 | 5 | 5 |
| Empty | empty | 空格 | 빈칸 |
| Notes | notes 2, 5, A | 候选数 2、5、A | 메모 2, 5, A |
| Conflict | conflict | 重复 | 중복 |
| Position | row 4, column 7 | 第4行第7列 | 4행 7열 |
| Box (only with W) | box 5 | 第5宫 | 박스 5 |
| Board | Sudoku board, 15 by 15, boxes of 3 rows by 5 columns | 数独盘面，15 乘 15，每宫 3 行 5 列 | 스도쿠 판, 15 곱하기 15, 박스는 3행 5열 |

Live region `#status`, polite, one message per action:

| Event | English | Simplified Chinese | Korean |
|---|---|---|---|
| Placed | 5 placed. 3 left. | 已填入 5，还剩 3 个。 | 5 입력. 3개 남음. |
| Placed, conflict | 5 placed. Conflicts with row 4, column 2. | 已填入 5，与第4行第2列重复。 | 5 입력. 4행 2열과 중복. |
| Last of a symbol | 5 placed. 5 is complete. | 已填入 5。5 已全部填完。 | 5 입력. 5 모두 완료. |
| Row complete | Row 4 complete. | 第4行已完成。 | 4행 완성. |
| Column complete | Column 7 complete. | 第7列已完成。 | 7열 완성. |
| Box complete | Box 5 complete. | 第5宫已完成。 | 박스 5 완성. |
| Erased | Erased. | 已清除。 | 지움. |
| Note added | Note 5 added. | 已添加候选数 5。 | 메모 5 추가. |
| Note added, conflict | Note 5 added. Conflicts with row 4, column 2. | 已添加候选数 5，与第4行第2列重复。 | 메모 5 추가. 4행 2열과 중복. |
| Note removed | Note 5 removed. | 已删除候选数 5。 | 메모 5 삭제. |
| Given cell | Given. Cannot be changed. | 这是已知数，不能修改。 | 주어진 숫자는 바꿀 수 없습니다. |
| Notes on (by key) | Notes on. | 候选模式已开启。 | 메모 모드 켜짐. |
| Notes off (by key) | Notes off. | 候选模式已关闭。 | 메모 모드 꺼짐. |
| Undo | Undone. Row 4, column 7, empty. | 已撤销。第4行第7列，空格。 | 실행 취소. 4행 7열, 빈칸. |
| Read row | Row 4: 5, empty, empty, 9. Missing 1, 2, A. | 第4行：5，空，空，9。缺 1、2、A。 | 4행: 5, 빈칸, 빈칸, 9. 없는 숫자 1, 2, A. |
| CLOSE | Close view. Rows 4 to 12, columns 1 to 10. | 放大视图。第4至12行，第1至10列。 | 확대 보기. 4행부터 12행, 1열부터 10열. |
| FIT | Full board. | 完整盘面。 | 전체 보기. |
| Progress (W) | 143 of 225 cells filled. 2 conflicts. | 共 225 格，已填 143 格，2 处重复。 | 225칸 중 143칸 입력. 중복 2곳. |
| Hint | Hint. In box 3, only one cell can be 5. | 提示：第3宫只有一格能填 5。 | 힌트. 박스 3에서 5가 들어갈 칸은 하나뿐입니다. |
| No empty cell | No empty cells. | 没有空格了。 | 빈칸이 없습니다. |
| Completion dialog title | Solved | 已解出 | 완성 |

Rules for the region: it exists in the page from load, it holds one message, and it is cleared and refilled after about 100 ms so that the same text is spoken twice when needed. Combine results into one message. Do not announce autosave, the timer or highlight changes. This covers status messages ([SC 4.1.3, AA](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)). The Chinese and Korean texts are drafts and need a native reader.

### 7.6 Low vision and contrast

- Text must resize to 200% without loss ([SC 1.4.4](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html)). Browser zoom does this as long as nothing blocks it. At 400% on a 1280 px screen the function returns `phone-compact` with `pageScrolls: true`, and the default cells are still at least 29 px.
- Setting "Large symbols": main symbol 0.68 to 0.82 of the cell, weight 700, board starts in CLOSE on every size.
- Contrast: 4.5:1 for every symbol. Many are small (17 px on 12x12 at 360), so never rely on the 3:1 rule for large text. Rules and the selection frame need 3:1 ([SC 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)).
- Greys that pass (computed). Candidates: `#595959` on white 7.0:1 and on a `#f0f0f0` tint 6.2:1; in dark mode `#a6a6a6` on black 8.6:1 and on `#1a1a1a` 7.2:1. Thin rules: no lighter than `#8a8a8a` (3.5:1 on white, 3.0:1 on the tint); in dark mode no darker than `#6e6e6e` (4.1:1 on black, 3.4:1 on `#1a1a1a`). `#949494` passes on white but fails on a tinted cell (2.7:1).
- Uppercase A to F only. Lowercase b looks like 6. The confusable pair that remains is B and 8. Zero is never a symbol, so D and 0 cannot be confused.
- Chrome used to apply a minimum font size by default for Chinese and Korean. It is now off by default ([Chrome Status](https://chromestatus.com/feature/5150487577362432)), but people can still set one, and older versions still have it. Tested in Chrome 159 with the minimum set to 12: 6 px HTML text doubled in width, SVG text did not change. **Draw candidates as SVG text**, or they burst out of the cells for some Chinese and Korean players.

### 7.7 Marking that never depends on colour

| State | Black on white | Extra shape | Forced colours |
|---|---|---|---|
| Given | weight 700 | none | `CanvasText`, 700 |
| Entry | weight 400 | none | `CanvasText`, 400 |
| Selected cell | 3 px inner frame | frame | `outline: 3px solid Highlight; outline-offset: -3px` |
| Row, column, box of the selection | light tint | crosshair ticks on the board frame | 1 px `Highlight` line on the frame |
| Same symbol | inverted cell | inversion | `background: Highlight; color: HighlightText` |
| Conflict | accent colour | **2 px bar under the symbol**. Never a line through it: covering a number makes it hard to recognise ([Accessible Numbers](https://accessiblenumbers.com/leave-space-around-numbers)) | `outline: 2px dashed CanvasText` and the bar |
| Hint cell | accent colour | corner square | 2 px `Highlight` border |
| Finished symbol | dimmed key, still 4.5:1 | dashed key border, count reads 0 | `GrayText` and dashed border |

- In forced colours `box-shadow` becomes `none`, and only url-based background images survive ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/forced-colors)). Draw states with borders, outlines and SVG strokes using `currentColor`, never with shadows or gradients.
- `forced-colors: active` never matches on Apple devices. Use `prefers-contrast: more` there (iOS 14.1, Chrome Android 96) ([data](https://github.com/mdn/browser-compat-data/blob/main/css/at-rules/media.json)). For it: all rules in full ink, tints off, frames 1 px thicker.
- Check the four accent colours in greyscale. If two states look the same in grey, the shape is missing.

### 7.8 Motion

With `prefers-reduced-motion: reduce`: the view change is instant, `scroll-behavior: auto`, no entry zoom, completion is one static state change. Without it: view change 200 ms, nothing flashes, nothing loops.

### 7.9 Dyscalculia, dyslexia, attention

- Accessible Numbers, whose guide is used by the NHS and the Government Digital Service, advises among other things: leave space around numbers, explain what numbers mean, and let people make mistakes when entering numbers ([guide](https://accessiblenumbers.com/)).
- Applied here: no timer unless switched on; no limit on mistakes and no lost lives; unlimited undo; counts in text and speech written as "3 left"; the small count on the pad keys, where only a digit fits, can be switched off; statistics hidden behind one tap.
- Say it on the first screen: Sudoku needs no arithmetic. The symbols could be anything.
- Hints in words and place, not in notation: "In box 3, only one cell can be 5", not "R2C8=5".
- Optional setting: letters A to I instead of 1 to 9 on 9x9 boards. The font already has them. The keys stay 1 to 9, because H would clash with the hint key. UNVERIFIED benefit for dyscalculia.

## 8. Checklist

Structure and names
- [ ] `role="grid"`, 9, 10, 12 or 15 `role="row"`, and `role="gridcell"` for every cell in both views
- [ ] One tab stop for the board. Tab order: header, board, tools, pad, view buttons
- [ ] Every cell name follows value, state, notes, position, in all three languages
- [ ] Givens `aria-readonly="true"` and focusable; conflicts `aria-invalid="true"`
- [ ] No `aria-selected` outside multi-select
- [ ] `lang` is set to `en`, `zh-Hans` or `ko` and changes with the language switch
- [ ] One `role="status"` region, present from load, texts exactly as in 7.5

Keyboard and pointer
- [ ] The whole game works with the keyboard; focus is always visible (3 px frame)
- [ ] 1 to 9 and A to F place symbols with NVDA running, on all four boards
- [ ] No shortcut uses A to F; none works outside the game
- [ ] Pad and tool keys at least 44 x 44 px in portrait at every width from 320; pad keys at least 36 px wide in `wide` and 28 px in `phone-land`
- [ ] Default view has cells of at least 24 px on every screen (unit test: run the sweep from 5.1 in CI)
- [ ] Panning works with buttons, without dragging
- [ ] Selection happens on lift and can be cancelled by sliding off

Zoom and layout
- [ ] No `user-scalable`, no `maximum-scale`
- [ ] Pinch works on header, tools, pad and in CLOSE
- [ ] With the page zoomed, one finger on the board moves the page
- [ ] 200% and 400% browser zoom at 1280 px: everything reachable
- [ ] Portrait and landscape both work
- [ ] Nothing sits under a notch, the home indicator or the Android gesture bar

Seeing
- [ ] No candidate digit under 9 px; dots instead
- [ ] Every state is distinguishable in greyscale and in Windows high contrast
- [ ] Text 4.5:1, rules and frames 3:1, in light and dark
- [ ] `prefers-reduced-motion`, `prefers-contrast` and `forced-colors` handled

Safety
- [ ] State saved after every move; reload returns to the same cell, view and mode

## 9. Test plan

| Test | Devices |
|---|---|
| Aim and lift: 50 random cells in 15x15 FIT. Target 95% right. If it is lower, FIT becomes view-only on phones and a tap opens CLOSE at that cell | one 360 px Android, one 390 to 402 px iPhone |
| Pull down hard on board, pad and header, 20 times each | iOS Safari, Chrome Android |
| Pinch, then one-finger pan on the board | both |
| Play one 12x12 stage to the end by ear | NVDA with Chrome and Firefox, VoiceOver on iOS, TalkBack |
| Type 1 to 9 and A to F in the grid | NVDA, JAWS, and once each with Korean and Chinese input on |
| Bottom pad row clear of the system bar | iPhone with home indicator, Android with gesture bar |

## 10. Not verified

- **Search was limited.** The web search tool had an expired key and DuckDuckGo asked for a human check. The app survey therefore rests on five App Store searches (US store), store screenshots and open-source code. It is not a full market survey.
- **First-hand practice of blind Sudoku players.** AppleVis refused the request. Only vendor descriptions were read.
- That `role="grid"` switches NVDA to focus mode. The guide says it switches for controls that need it; it was not tested here.
- Whether NVDA, JAWS and VoiceOver repeat coordinates in an ARIA grid, and whether VoiceOver on iOS speaks them at all.
- `overscroll-behavior` against the iOS pull to refresh when the page has no overflow.
- Visible page heights are planning assumptions.
- All browser tests ran in desktop Chrome 159, headless. Nothing was run on a phone or in Safari.
- That aim and lift reaches 95% on 20 px cells. The two studies support the method, not this number.
- The 350 ms long press, the 600 ms entry view and the 200 ms view change are design proposals.
- What `event.key` returns for letters with Korean or Chinese input switched on, per system.
- Benefit of letters instead of digits for people with dyscalculia.
- Chinese and Korean texts need a native check.

## 11. Sources

Standards: [WCAG 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html), [2.5.5](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html), [2.5.7](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html), [2.5.2](https://www.w3.org/WAI/WCAG22/Understanding/pointer-cancellation.html), [2.1.4](https://www.w3.org/WAI/WCAG22/Understanding/character-key-shortcuts.html), [1.3.4](https://www.w3.org/WAI/WCAG22/Understanding/orientation.html), [1.4.4](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html), [1.4.10](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html), [1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html), [4.1.3](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html); [APG grid](https://www.w3.org/WAI/ARIA/apg/patterns/grid/); [ARIA 1.2](https://www.w3.org/TR/wai-aria-1.2/)

Platforms: [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/accessibility), [Android touch targets](https://support.google.com/accessibility/android/answer/7101858?hl=en), [WebKit on iOS 10 zoom](https://webkit.org/blog/7367/new-interaction-behaviors-in-ios-10/), [WebKit on fast taps](https://webkit.org/blog/5610/more-responsive-tapping-on-ios/), [Chrome edge to edge](https://developer.chrome.com/docs/css-ui/edge-to-edge), [Chrome overscroll](https://developer.chrome.com/blog/overscroll-behavior), [Chrome Status, minimum font size](https://chromestatus.com/feature/5150487577362432), [MDN touch-action](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action), [MDN forced-colors](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/forced-colors), [MDN browser-compat-data](https://github.com/mdn/browser-compat-data), [axe meta-viewport](https://dequeuniversity.com/rules/axe/4.10/meta-viewport), iPhone sizes [16](https://useyourloaf.com/blog/iphone-16-screen-sizes/) and [17](https://useyourloaf.com/blog/iphone-17-screen-sizes/), [NVDA user guide](https://download.nvaccess.org/documentation/userGuide.html)

Research: [Legge and Bigelow 2011](https://doi.org/10.1167/11.5.8), [Bababekova 2011](https://pubmed.ncbi.nlm.nih.gov/21499163/), [Parhi 2006](https://doi.org/10.1145/1152215.1152260), [Vogel and Baudisch 2007](https://doi.org/10.1145/1240624.1240727), [Potter 1988](https://doi.org/10.1145/57167.57171) (these five were read as abstracts, through OpenAlex and Europe PMC; the ACM pages block automated access), Hoober [1](https://www.uxmatters.com/mt/archives/2017/03/design-for-fingers-touch-and-people-part-1.php), [2](https://www.uxmatters.com/mt/archives/2017/05/design-for-fingers-touch-and-people-part-2.php), [3](https://www.uxmatters.com/mt/archives/2017/07/design-for-fingers-touch-and-people-part-3.php), [Accessible Numbers](https://accessiblenumbers.com/)

Apps and code: listed in sections 2 and 7.1; font from [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono)
