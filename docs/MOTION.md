# Motion of AG_> Sudoku (order of the owner, 27 December 2026)

"add animation widely that fits into our design, not the actual game but all toggle interaction and UXUI". The board in play stays as it is: a digit stands at once. Everything round it moves. One thing on the board moves as well, by a later order of the same day: a digit or a note that cannot stand there.

## The idea: ink moves

Nothing fades in, bounces, floats or grows because it can. The interface is an instrument printed in ink, so there are six moves, and every movement is one of them. Each says what has changed.

| Move | What it is | Where |
|---|---|---|
| **Flood** | ink rises or runs into a shape along its edge (`clip-path`) | gauges, the hub when pressed, a chosen field, buttons |
| **Slide** | one ink block travels to its new place, the words under it invert as it passes | segments, the mark under the chosen place, switches |
| **Tick** | the marks of a scale appear one after the other along the scale | rulers, the ring, tapes, barcode, steps of a lesson |
| **Flip** | the cells of a figure change in a scattered order | every figure of a board, the level wall, the great board |
| **Glitch** | ASCII signs and slices for a quarter of a second | words and numbers that change (`GlitchValue`), nothing else |
| **Shutter** | a sheet or a page enters behind one hard edge, never as a cloud | sheets, dialogs, page changes, notices |

## Laws

1. **At once.** The first frame after the finger shows the answer; the movement only carries it on. No act waits for a movement. A new act interrupts the old one from where it is, without a jump.
2. **Short.** 70 ms press, 110 ms small, 150 ms a block that travels, 240 ms a sheet, a page, a gauge, 400 ms the ring, a wall, a tape. Nothing longer, except the finish picture (700 ms). Curves: `--ag-ease` for what travels, `--ag-ease-in` for what enters, `--ag-ease-out` for what leaves. Leaving takes two thirds of the time of entering.
3. **Staggers** are at most 240 ms from the first to the last, however many parts there are, and follow the reading: along the scale, from the touched place outwards, from the axis to both sides.
4. **Nothing shifts.** Only `transform`, `clip-path`, `opacity` of ink and SVG geometry. Layout, size and line breaks are final from the first frame. Layout shift stays 0.
5. **Once.** A movement on entry runs when the player comes to a page, not when data arrive again, not on going back (going back shows the end state at once, with the page change alone). The mark on the axis is the only thing that moves by itself.
6. **Cheap.** 60 frames a second on a phone four times slower than this PC, no blur, no shadow, no filter on large parts, no `:has()` that restyles the page, `will-change` only while it moves.
7. **Quiet when asked.** With reduced motion every end state stands at once, and nothing is lost. A movement never carries a meaning that is not also there at rest. No flash over three a second.
8. Sound and touch, when on: the click of the ring and 8 ms of vibration belong to a mark that passes, a block that lands and a switch that turns.

## Every part

**Switch.** The knob slides 16 px in 110 ms and ink runs in or out behind it. It takes its new colour at once, with a rim of the ground that it brings along, so it is one whole square in every frame (gate G2; a slice of the glitch would split it). Held down, the knob is 4 px wider towards where it will go. It can be dragged.
**Segments** (language, theme, mode, spans of the ranking, paper). One ink block slides to the choice in 150 ms. All fields of a choice are twins (G3), so the block keeps its size; words invert exactly where it covers them, never a frame later.
**Lines of a sheet** that open something: press floods the line from the touched point in 70 ms; the chevron moves 4 px. A line that is only on or off moves its switch when any part of it is pressed.
**Sheets.** Shutter from below in 240 ms with its upper hairline first; the lines follow as one piece, no fading. The page behind is printed in halftone at once (its ink through a screen of 4 px, fine dots on its paper), not grey. A sheet follows the finger down and closes past a third or with a flick; otherwise it returns. When it closes the page is free at once, and a picture of the sheet sinks. A sheet within a sheet pushes sideways, 150 ms, and back, while the edge moves to its new height. A sheet that leads to another page goes with the old page.
**A wrong digit, a wrong note.** It stands at once, shakes its head (240 ms) and has a line in crit drawn through it (150 ms). The digits that rule it out are framed at once and do not move. After 1.6 seconds the frames go at once, with a note its line too. With reduced motion the same marks stand for the same time.
**Fields.** The ink line under a field draws itself from the axis to both sides when the field gets the focus (150 ms). An error draws the line in crit from left to right and shakes nothing. The eye opens and closes with its lid.
**Buttons and links.** Ink fields: press darkens at once, release floods back. Underlines draw from left to right on hover (110 ms), only where there is a pointer that hovers.
**Top marks.** The line under the chosen mark slides to the next one (shared block, 240 ms) across page changes. The marks answer to being chosen: the date turns over like a leaf, the four corners join up line by line, the three bars rise one after the other, the knobs of the sliders move to a new place. 240 ms, once.
**Notices.** An ink band over the top line: below lie the hub, the keys and the thumb. Shutter from above, one slip of the glitch when the words have landed, out upwards. A second notice changes the words, and the band stays.

**Page changes.** With the View Transitions API where it exists, else at once. Its picture swallows every press, whatever its style says (measured in Chromium and WebKit); so the first press ends the movement and is handed on to what stands there. WebKit crashes when it changes whether the window can scroll while such a picture stands; so there the window can always scroll, and History and About come and go at once (`transition.ts` says more). What both pages have keeps its place and changes over: the large number, the name, the figure, the hub, the line under the marks. The rest changes behind a vertical edge that passes in 240 ms, to the left when going deeper, to the right when going back. From the hub into a board: the hub's circle opens over the window (`clip-path: circle`) and the board stands inside it. From a figure on the wall: the figure becomes the board. Never a blank or grey frame.

**Instrument.** On arrival the ring grows once: marks rise from the ring outwards, from the needle to both sides, 400 ms; the needle drops 8 px into place; the gauges flood; the figure flips in. The hub answers a press by an ink wave from the touched point and sinks (the ring's inner line comes 2 px closer). Turning over a closed board, the hub empties like a vessel; over an open one it fills. When a mark has been earned since the last visit, it fills now, in front of the player, with one tick.
**Level wall.** Boards flip in, in reading order, 240 ms in all; done ones flood with ink from below. Pressing a closed one: its dots contract once and the line that says how to open it slides in.
**Daily.** A new month: the marks of the old one sink into the ring, those of the new one rise, in the direction of time.
**Lessons.** Links draw themselves along their way, notes that fall are struck by a line that is drawn, the step marks fill like a scale; the sentence changes with the glitch.
**Ranking.** Tapes tick in from left to right, 400 ms, each row 20 ms after the one above; bars rise from their line. Another view is another list: in its first frame everybody stands in his place there, with rank, name and score. Only the tapes move, 240 ms: whoever stood there before has his bars go from their old height to the new one, every other tape rises from its line, and so does the ink in the vessels of a guest. One's own row, the one field of ink, slides over the others to its new place, which is the only one that is free until then. The list changes at most every 350 ms, however fast the views are chosen; the block of the choice follows every press. Rows travel only when a rank changes while the player looks. An answer that comes while the edge of the page still passes is drawn when it has passed (`pageStands()` of `motion/transition.ts`), or it would hold the edge up. The own rank changes with glitch and flood. Who plays now: the zone square is still; it does not blink.
**A player's card** opens out of the row: the row's tape bends into the ring, on a strip of paper that covers what it passes. The ring stands under it from the first frame on, unseen, so that a finger has it whole. Where there is no tape, as in the ranking of a day, the card comes behind an edge like a page, and it always goes behind one. Compare: the second ring slides out from under the first; figure, line and ring keep their place and size.
**Record.** Signs of the great board flip in along the level just finished. **History:** each year floods once when it comes into view; plates tick in. **Certificate:** none.
**Finished screen** is part of the game and stays; its numbers may count up as they do.
**The paper over tools and keys** (pause, question, hint, pens, and the ring between two boards) is a shutter from below, `play/Shutter.vue`: 240 ms, the pens 150. A line of 2 px runs ahead of it, as over a sheet, and has left the place when the paper lies there. What has not come up yet is cut off and is no part of the page. **The close view** of a large board: the board grows or shrinks round the chosen cell, 240 ms, in the frame of the new view.
**Loading** longer than 400 ms: ticks run along the ruler or ring that is about to be filled. No spinner anywhere.

## Where it is written

`src/styles/motion.css` (times, keyframes, the shared classes) and `src/ui/motion/` (parts and helpers). Components use these; no component has times or curves of its own. "How to use it" stands at the end.

## Held against Atlassian and Ant (read 27 December 2026)

From https://atlassian.design/foundations/motion and https://ant.design/docs/spec/motion:

- **Frequency.** What a player does dozens of times a day stays under 150 ms: switch, segments, press, chevrons, marks. The longer moves are for things done once in a while: arrival, sheet, page, a new month.
- **One leads.** In any moment one movement leads and at most one other follows. On arrival: the ring leads, the figure follows, everything else already stands. Never three things at once.
- **Leaving is quicker** than entering, without stagger, as one piece.
- **Take it away as a test.** If a movement can go without the player losing a hint of what happened, where he is or what he can do, it goes. The arrow of a menu moves only as far as it must.
- **Nothing sweeps or flickers over large areas.** While the ring turns fast, the figure and the hub do not change with every mark: they hold still above 6 marks a second and settle when it slows down (review of 27 December: more than three flashes a second on the desktop). The figure keeps the same pace when the arrows of the level change it. The large number may run, without noise.
- **Everything works without it.** Every end state is reached and readable with reduced motion.

## How to use it

Everything below is loaded already: `App.vue` imports `motion.css` and starts the press. Nobody writes a time, a curve, a keyframe or an `:active` rule of his own. With reduced motion every time is 0, and nothing has to be asked.

**Press.** Every `button`, `a` and `label` under a finger carries `data-pressed` from the first frame on (in a list that scrolls after 70 ms, because the finger may be about to pull it). `class="ink-press"` floods it from the touched point. `ink-go` on an arrow inside sends it 4 px ahead (`data-to="back"`: back). Other answers hang on `[data-pressed]`, such as `[data-pressed] .ring-line { transform: scale(0.99) }`. The flood is the `::after` of the control; its own `::after` it must not have.

**A choice, a switch.** `motion/Segments.vue` and `motion/Switch.vue`, and nothing else with `role="radio"` or `role="switch"`.
`<Segments v-model="span" :label="t('rank.spans')" :options="[{ value, label, lang?, icon?, hidden?, closed? }]" bare />`: `bare` has no line round it, `small` is 32 high instead of 40, `closed` cannot be chosen. More than a word in a field: the slot, `<template #default="{ option }">{{ option.label }}<small>{{ option.note }}</small></template>`; it is drawn twice, so it holds words and signs only. A field is `.segments-field`. One under the other: `--beside: 0; --columns: 1fr` on the `.segments`.
A drawn control that is no switch says its landing with `land()` of `motion/feel.ts` (sound and 8 ms, if they are on).

**Acts.** `class="ink-button"`: an ink field, its words in the middle, 64 high (`--high`), as wide as its room; `data-paper`, `data-crit`; `data-foot` at the foot of the window, for the bar of the phone. `class="text-button"`: words with a line, 44 x 44 at least. `class="ink-line"` on the words inside a link that stand on one line: the line draws itself under a hovering pointer.
**Fields.** `<span class="ink-field" :data-wrong="…"><input></span>`: the line runs from the axis to both sides, and in crit from the left.

**A large number.** `<strong class="ink-big" :style="bearings(text)">` with `bearings` of `parts/bearing.ts`: 600, -0.06em, a line of 0.73, and its ink stands on the axis of whatever centres it, or with `data-edge="left"` / `"right"` exactly on that edge. A `Gauge` goes inside it. Another tightness: `--tight`.
**A sign at an edge.** `<Icon flush="right" />`: its ink touches the edge, not its frame.

**Arrival, once.** `const arriving = useOnce()` of `motion/useOnce.ts`, and `:data-arrive="arriving || undefined"` on the page or on a part of it. Not on the way back, not with new data. Inside it move, each at its turn `--wait` from 0 to 1 (240 ms in all):

| Class | What it does |
|---|---|
| `ink-ticks` | a scale or a tape is drawn from left to right, 400 ms |
| `ink-flood` | ink rises in a shape, 240 ms. Both: `data-from="left, right, above, below, axis"` |
| `ink-rise` | bars of an `svg` rise from their line |
| `ink-flip` | cells of a figure: `:style="{ '--wait': scatter(i) }"` of `motion/scatter.ts` |
| `ink-gauge` | a vessel drawn by `calc(var(--share) * 100%)` fills; it also follows when `--share` changes |
| `ink-stroke` | a line of a drawing with `pathLength="1"` draws itself |
| `ink-out` | from `--from` of its size outwards, from under something round; set the `transform-origin` |
| `ink-drop` | falls into its place by `--by` (-8px) |

`ink-shake` needs no arrival: what carries it shakes its head once, by `--by` (2px) to both sides, 240 ms. For what breaks a rule, and for a given that was to be changed; for nothing else.

`inOrder(i, count, middle)` gives the turn from the middle to both sides. What is put in later and shall move then carries `data-arrive` itself. In a long page `v-sight` (`vSight` of `useOnce.ts`) on a part waits until it is seen. Rows that change places: `<TransitionGroup move-class="ink-travel">`; a bar whose `transform` changes: `class="ink-travel"`. Still loading after 400 ms: `ink-coming` on the scale that will be filled. A changed word: `GlitchValue`.

**Page changes** need nothing: a link or `go()`. Into a board they open out of `.instrument-hub` or `.halt-hub`. What goes over from page to page: `defineOptions({ parts: ['number', 'name', 'figure'] })` in the file of both pages, and `data-part="number"` on the element. Its box is what travels, on paper; so a figure on ink is marked with its ground. Of several figures the one in the pressed link is meant. `cameBack()` of `app/router.ts` says whether the player came back. Nobody changes the `overflow` of `html` or `body`: in a page change WebKit crashes over it.

**Sheets.** `account/Sheet.vue` with `v-if`; it sinks by itself. Lines: `.sheet-line` (`data-two`: with a `<small>` under the name), `.sheet-text`, `.sheet-foot` for the acts. Another page of the same sheet: change `page`, and `back`.

**From a script:** `timeOf('press' | 'small' | 'slide' | 'shut' | 'grow' | 'leave' | 'spread')` in ms and `curveOf('ease' | 'ease-in' | 'ease-out')` of `motion/still.ts`; `still()` says that nothing shall move. A script moves `transform` and `clip-path` only, and begins where the last movement has come to. Ink that runs is cut (`clip-path`), never squeezed: an element that is scaled nearly flat leaves a smear beside it.

**Before it is finished:** films at 0, 25, 50, 75 and 100 percent, looked at one by one, and `node tools/audit.mjs`. It opens the sheets as well (`--sheets`), looks at the words on the travelling block, and at every number from 48 px on that stands near the axis.
