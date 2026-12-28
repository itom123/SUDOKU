# AG_> Sudoku: the design "Ring"

The people of the history (Dürer, Euler, Yang Hui, Choi Seok-jeong, Garns and the others), the authors in the sources and the level name 丢勒 1514 belong to the game and stay. No other names of people stand anywhere in it. **The pictures decide:** `docs/design/ring-*.png`, drawn by `docs/design/app.js` (phone) and `wide.js` (desktop) with real data; take geometry, sizes and line weights from that code.

What was wrong and must not come back: boxes in boxes, a website header and footer around a game, a small dial in a frame, tables and rows of cards, plain word buttons in a grid, one size of type for everything, screens that scroll.

## The idea

The phone is an instrument, and the thumb turns it. A large ring rises from the lower edge of the screen. Its marks are boards; each mark is as long as its board is hard, and as full as the player has made it. A fixed needle reads the ring. Above it stands the reading: a very large number and the board itself, drawn as a figure of its givens. The black hub inside the ring is the one button: play.

Campaign, daily boards and lessons are the same instrument with other data. The board screen and the finished board belong to the same hand.

## Laws

1. **One screen, no scrolling**, for dial, level, daily, lessons, a lesson, the game, the result, settings. Only History and About are pages to read. Fits 320 x 568 up to any size; safe areas respected. A window can be narrower, down to 260, when a phone shows everything larger or folds: nothing is cut there either. Whoever gives the words more room than the screen has (WCAG 1.4.12) can scroll it.
2. **One dominant thing per screen**, at least five times larger than the small words. Type sizes: 11 to 12 (small words), 20 to 28 (names, hub), 92 to 176 (the reading), digits of keys 28 to 36. Few sizes between. The small words follow the size of text that is set in the browser, up to 16: `--ag-type-note` (11), `--ag-type-caption` (12) and `--ag-type-body` (14) with their `--ag-lead-…`; nobody writes these numbers.
3. **No frames.** Space, alignment, hairlines and ticks divide. Two greys: `--ag-off` (3:1 on its ground) is a sign that says something, such as a closed mark, an empty box, a step to come, or the line where a cell ends; `--ag-wall` only divides, and may be pale. Inside a board, a ring and a row of steps `--ag-wall` is the darker one too (`base.css`). A filled ink field means: this acts or this is chosen. Never a box in a box. The game board is the only framed thing.
4. **Every mark measures something real.** No decoration, no invented codes, no filler words.
5. **One axis.** The reading, the needle and the hub stand on it; small words stand as twins at both edges, 16px in, and their middle is that of the number, however many lines they need. An upright window from 600px on is wider than what stands in it: there they stand beside the figure, on its edges. A page that lays parts of its own over the instrument, as the days lay a link over these words, keeps them at the edges. A wide window has one margin on every page, 24 to 96 in steps of 16: `--ag-margin`. The page of a level alone has 24 there, because its wall goes to both edges of the window and all else hangs on the columns of the wall. In a window narrower than any phone, level, record and the pages to read have 8. Where a camera takes more than that (`--ag-notch`), it is as wide as the camera, at both sides, so that the axis stays.
6. **Words are few.** No explanations of what can be seen. Consequences, errors and states get one line. British English, Chinese, Korean; no em dash, no emoji, no exclamation mark. A line of Chinese ends between two words, never inside one and never before a comma (`parts/Sentence.vue`).
7. **Ink acts, zone colours guide, signals alert.** Levels 1 to 3 teal, 4 to 6 orange, 7 to 9 purple, 10 to 12 coral: only as small marks (the mark under the needle, the frame of the chosen cell, a bar). Each has 3:1 on its paper, so the orange is deeper on white than on black. Never words. Crit only with a stroke or mark beside it. Blue (`--ag-own`) is for the digits that the player has written on a board, and for nothing else.
8. **It answers at once and moves with weight.** The ring follows the finger 1:1, runs on with friction, clicks into a mark (150 ms, 8 ms vibration where there is one, a soft tick when sound is on). The figure changes cell by cell while the ring turns (each cell flips within 120 ms, in a fixed scattered order). Numbers change through the glitch (`GlitchValue.vue`, ASCII signs, a quarter of a second). Reduced motion: all of it at once.
9. Targets at least 44px. Thumb zone: ring, hub, tools and keys in the lower half; rare things on top.
10. Dark mode is black paper, white ink, the hub white.

## The instrument (`src/ui/instrument/`)

One component, `Instrument.vue`, used by three pages. It gets: items (angle order, length share, state, group), the chosen one, reading (big, name, two small twins of two lines), figure (slot), hub (word, small line, disabled), and emits `turn(index)`, `press()`, `name()` (a tap on the big reading).

- Phone geometry (390 x 844, scale with the width, move with the height): centre of the ring on the axis, 56px under the lower edge; hub radius 204; ring from radius 256 outwards, marks 12 to 86 long, 2.5 degrees apart; minor ticks inside, a long tick between groups, the group's number inside the ring; needle from above, its line ends at the scale. Short screens (height under 700): figure and big reading shrink first, the ring keeps its place.
- Turning: drag anywhere on the ring or the figure; a flick runs on; a tap on a visible mark turns to it; arrows left and right one mark, up and down one group; wheel on desktop. `role="slider"` with `aria-valuetext` ("3-6, Melencolia, hard, in progress, 12:41"), hub is a button.
- States of a mark: closed outline in `--ag-off`; open outline in ink; in progress zone colour; done ink; clean (without help) with a short line over its end.
- Wide (from 1000px): the whole ring stands on the axis, the hub holds the figure in inverted ink with the word under it; the big reading left, the progress ("29", "of 144") right, both on one line; what belongs to the reading (name, rank and size, year and place) hangs under it, and under the progress hang only words of its own; group names run round the ring. Between 600 and 999px: the phone's arrangement, larger.
- The five marks on top, 78px apart, 44px targets: today's daily board (a square with the date, filled when done; until then with a small square in the colour of its level), lessons (four corners joined), the AG mark on the axis (home), record (a ring of 36 ticks filled by progress), settings and account (three sliders; a small square beside it only when something needs attention). The chosen one has a 2px line under it. No words; names for screen readers and as a title on hover.

## Screens

**Home** `/`: the instrument with the 144 boards. Big: `3-6`. Name over it: the level. Twins: rank and board size, year and place. Figure: givens as full squares, the player's digits as small squares, empty cells as dots, ticks on all four edges. Hub: `Continue` with the time, `Play`, `Play again` with the best time, `Closed` with the way to open it (`Finish 6 boards of level 3`, or go to its first board). At start the needle stands on the next board. A tap on the number opens the level.

**Level** `/level/3`: the big number left; beside it name, rank, size, year, place and the chapter in at most four short lines (full text in History), as many whole sentences as have room there and never one more; twelve figures, 3 x 4, without boxes, number left and time right under each, a square for clean, a zone frame round the one in progress, closed ones in `--ag-off`; at the foot a ruler of 12 parts with the part done as a zone bar; neighbours as chevrons with their names on top. Techniques this level asks for: their names in a row at the foot, behind the mark of the lessons, each in two lines at most; where not all have room, the last and hardest ones. Wide: 6 x 2 figures. In a low window, where the boards are narrow and high, the time stands under the number.

**Game** `/play/3-6`: see the picture. Top line: back and `3-6 Melencolia`, the time on the axis (20px), `31 left` and pause. The board is as wide as the phone (8px margins), frame 2px, box lines 2px, cell lines 1px `--ag-wall`; givens 700 in ink, entries 300 to 400 in blue; on an ink field a digit is paper, and a wrong one is red. **Edge gauges:** along all four edges each row and column has a bar as long as it is full. Equal digits: ink field, paper sign. Row, column, box: a light tint. Chosen cell: 4px zone frame. Tools without boxes: undo, erase, notes, hint (12 x 12 and 15 x 15 also zoom), 52px, sign over an 11px word; the active one is an ink field. Keys without boxes in the shape of the box (3 x 3, 2 x 5, 3 x 4, 3 x 5), hairlines between columns only; under each digit a gauge of n ticks, tall for placed, short for missing; full digits fade. Holding `notes` opens the pens (corner, centre, colour) in the place of the tools. The time or pause opens the pause screen: the board covered by its figure, and a short column of acts: go on, fill in notes, check, start again, print, share, settings.
Wide: board on the axis, tools and time left, keys right, equal widths, no frames.
Hint: takes the place of the keys (three presses: where, what, therefore; then do it), one sentence of 16px, the technique's name 20px, never over the board.

**Finished**: the board turns to ink, edge to edge, its signs in paper (givens bold), sweeping from the middle row outwards; under it the time in 92px; twins `3-6 done` and `Clean` or `2 hints`; the ring rises, its mark fills, it turns on by one mark, and the hub says `Next 3-7`. After the last board of a level: its number and `12 of 12`. After all 144: the certificate.

**Daily** `/daily`: the instrument with the days of a month as marks (length: the level of the board that the player gets or has played), weeks as groups. Big: the date `27`. Name over it: `December 2026`. Twins: weekday and board size, days played. Between figure and ring the level and why it is this one, `Level 5 for you`, with two arrows, down to an easier board and up to a harder one. Hub as on Home. Days to come are closed, with stubs for marks. A press on the number leads to **all months** `/daily/months`: a mark for each month (length: share of its days that were played), years as groups, and the calendar of the month as the figure: a press on one of its days opens this one. A played day is a full square, and one with a board under way has a frame in the colour of its level. See docs/DAILY.md.

**Lessons** `/lessons`: the instrument with the 36 techniques, families as groups. Big reading: the technique's name in 28 to 42px over two lines at most, with its number small; figure: the pattern on a small board; twins: family, first level; hub `Learn` or `Again`. **A lesson**: the board of the game screen, the sentence under it, the steps as three ticks, the two acts at the foot (`.ink-foot`). The board takes the room that the longest sentence leaves. In half a window of a desktop the board is small, and the words are wider than it, up to 62 signs.

**Record** `/record`: big `29` with `of 144`; the great board edge to edge, each finished stage's sign in its cell, the others as dots, level numbers down one side; one line of twins (clean, days played, time in all, best level); a ruler of all time per level under it; certificate and file export as two small acts at the foot.

**Settings and account**: a sheet from below, full width, lines of 48px, no boxes. Account first: name and state of saving, or `Sign in`. Then board, daily board, sound, language, theme, data. **Sign in**: two fields with only an ink line under them, 20px type; the check; an ink field from wall to wall at the foot. One line says which account: `Your account at library.a-v-a-n-t-g-a-r-d-e.com`; links `Forgot password` and `Request an invitation`. It opens by itself for whoever comes without an account, and over every board; closed there, it leads home.
Two copies of a board: both figures side by side, filled cells, time and date under each; a tap chooses.

**History, About, certificate**: quiet pages to read: one column, big year numbers, figures of the historical squares; certificate as one sheet in the hand of the ring (the complete ring, the name, the date).

There is no site header and no footer. `About` is the last line of the settings sheet.

## Grafts from the rival drawing "Field"

A second designer's screens (`docs/design/field-*.png`, code in `docs/design/field/`) were better than the ring drawings in these places. They replace what this file says elsewhere. The ring, the hub, the top line and all geometry of the instrument stay.

1. **Large numbers are gauges.** The two numbers of `3-6` fill from below like vessels: the level number by the share of its boards that are done, the board number by the share of cells filled in (full when done). Filled is ink, the rest a halftone of dots inside the outline of the figure (`field-home.png`). CSS: `background-clip: text` with two layers, and over it the same signs once more as a thin `-webkit-text-stroke`. The line shows every outline that a font draws a sign with, so the digits come from a face of their own, `AG Digits`, in which each has one and no notch is narrower than the line (`npm run fonts`). The ink ends between two rows of dots; what has begun shows at the foot of the digits, and only what is full reaches their head. Empty stays readable (3:1 against paper through the outline). The same in the time of the finished screen: solid.
2. **The level page is a wall of twelve boards**, edge to edge, without space between them (`field-level.png`): done boards are ink fields with their figure in paper, the one in progress is ink up to its share of filled cells with zone corner marks, open ones are paper, closed ones only outlined dots. Number and time stand inside each field at the foot. Round dots instead of squares are allowed there. Above it: the number as a gauge, name, rank, and **the historical square of the chapter as a small plate** with its telling cells inverted (`src/ui/learn/Plate.vue`; 15 and 14 for Dürer), beside at most four short lines.
3. **Keys carry a map.** Beside each digit stands a small picture of the boxes of the board (3 x 3, 5 x 2, 3 x 4, 3 x 5 marks in the places of the boxes): a full mark where that box already has the digit, a dot where it is missing (`field-play.png`). It replaces the gauge of ticks. At the top of the digit stands in 12px, as an index does, **how many of it are still to come** (order of the owner, 27 December: nobody should have to go to the board and count). A digit that stands in red does not count as placed, neither in the number nor in the map; a digit that is complete has no number. The number is always there. The map can be switched off, goes under its digit on a narrow key, and gives way on one that is low as well: 10px stay free between a key and the next. The keys keep the shape of a box.
4. **Row, column and box of the chosen cell are a halftone**, not a grey: fine dots in ink, 4px apart, so the board stays pure ink on paper. Notes stay readable on it. In forced colours and print a plain tint.
5. **Boxes done** stand as a small picture of the board at the right end of the top line (`field-play.png`), rows and columns done as ink bars at the edges of the board.
6. **The lens.** On phones with 12 x 12 and 15 x 15 boards, where the height allows it (from 780px), the box of the chosen cell stands enlarged between board and keys, with its notes; a tap in it chooses a cell exactly (`field-play15.png`). The close view stays for smaller phones and as an act.
7. **Undo is a tape:** its number of steps stands beside the arrow. A slide on it to the left runs back step by step, to the right forward.
8. **The finished screen is a field of dots** drawn from the solution itself, so that every board leaves its own picture (`field-done.png`): each digit is a ring round the last cell that was filled, the digit written last in the middle in the zone colour. It opens from that cell outwards in 700 ms. Under it the time as large as the phone, twins (`Clean`, `Best`, `30 / 144`), and the next board as a line with its figure; the ring turns on when the player goes on. This replaces the inverted board. No sentence explains the picture.
10. **The run as a barcode** (from the drawing `docs/design/label-done.png`): on the finished screen, between the time and the sum of the score, a line over the whole width: one bar for each digit at the second it was written (`run.log`), from 0 to the end, a ruler of minutes under it, slips as short coral strokes below the line, par time as a longer tick. The same drawing is `src/ui/ranking/Trace.vue` (ranking builder); use it there.
9. **The five marks on top have small words under them** (11px: Daily, Lessons, none under AG, Record, Settings).

## Input (decided 27 December; where the reports differ, this holds)

`docs/research/06-apps.md` section 7 is the specification for entry, marks, delete, mouse, touch, pad, keyboard reading, highlighting, checking, pause and saving, with its acceptance tests 7.12. `docs/research/07-ergonomics-a11y.md` is the specification for layout, zoom, roles and spoken texts. Differences:

- Keys. Signs: 1 to 9 and A to F (never a command, on any board). Tools: Z digit, X corner, V centre, N colour; tap to choose, hold to use once; Space next, Shift+Space previous. Shift + sign: corner. Ctrl or Cmd + 1 to 9: centre. H hint, K check, P pause, G only this digit, Q whole board or close view, J next empty cell, W where am I, M what is missing, R read the row, L read the column, O read the box, U or Ctrl+Z undo, Y or Ctrl+Y or Ctrl+Shift+Z redo, Backspace, Delete or 0 erase, ? the keys, Esc one step out. One switch turns the letter commands off.
- Esc goes one step out in the settings too: from a page of the sheet to the one before, and from the first one out.
- Arrows stop at the edge (no wrapping). Page Up and Page Down move by one box.
- Corner marks have fixed places in the box shape on every board; centre marks run in a line on 9 x 9 and stand in the fixed places on larger boards when corner marks are empty.
- A mark that breaks a rule is never refused. It is struck for a moment and not for good (order of the owner, 27 December): see Notes below.
- Smart marks (several chosen cells that see each other take corner marks instead of the digit) are on; Tidy marks are on. Marks come back when the digit that removed them is taken away.
- On touch in the whole-board view of 12 x 12 and 15 x 15 a finger aims and chooses on lift; on 9 x 9 and 10 x 10 a drag chooses several cells. In the close view a finger moves the board.
- A line under the board on phones, for 12 x 12 and 15 x 15, shows the notes of the chosen cell in readable size (the pad shows them too in a note pen).
- One pad on the right in the wide layout, tools on the left; the setting "Swap sides" exchanges them.
- No lives, no streak, no countdown. (A ranking exists since 27 December: see below.)

## Modes, notes and the ranking

**Mode.** The word of the mode stands small under the time on the axis (`Classic`). A tap on the time opens the pause screen; its first line is the choice of three with their factor: `Strict x 1.25`, `Classic x 1`, `Guided x 0.6`, each with at most six words of consequence. After the first digit only the modes with more help stay open. Under the top line runs the **tempo ruler**: a line of ticks over the whole width, one for each tenth of par time, a long one at par in the middle; ink runs along it as the clock does. It shows how the time will count, and no number.

**Notes.** Digits as tiny signs in the corners of a cell, in the places of the box (this is `corner`). The tool `Notes` on the phone, the pen `Corner` on wide screens; the key Shift writes one note. In settings: `Corner notes`, a switch, with the line `Off: play without notes, x 1.1`.
**A wrong digit and a wrong note** are answered alike. Wrong is what stands in the same row, column or box already; for a digit also what `Mark wrong digits at once` finds. The digit or the note shakes its head and is struck in red, and for 1.6 seconds each digit that rules it out stands in a red frame (on a red field where equal digits are inverted). The line of notes and the lens show it too. Then the digit stays red and struck, as long as it is wrong, and the note stands like any other. It says only what the rules say, never what the solution says; in `Strict` the game says nothing, as with digits.

**Finished screen.** Under the time the score as the second large number, and the sum that made it as one line of small twins: `2,000 board`, `x 1.12 tempo`, `x 0.89 1 slip`, `x 1.25 strict`, only factors that are not 1 (a clean run shows `x 1 no slip`). Then the change in the ranking: `7 > 5 of 23`. The numbers run up once, 400 ms, through the glitch.

**The top marks** are now: Daily, Lessons, AG, **Ranking**, Settings. The mark of the ranking is three bars, the player's own rank under them as its reading. Record is the player's own card and opens from the ranking and from the large `29` on Home.

**Ranking** `/ranking`. One instrument again, no cards. Above: the player's own rank as the large number, `of 23`, twins: own score, distance to the next. Four views as words in one line, from left to right as time goes: `Yesterday`, `Today`, `This week`, `All time`, each with what it counts in small letters; the chosen one inverted. Yesterday says `still open` until its day has ended everywhere. The page opens with the view of the last visit, and after a finished board with the one in which its run has counted. Then the players as **tapes**: over the whole width of the phone, one tape of 144 marks for each player, a mark for each board of the campaign, in the order of the ring: as tall as the run was strong, solid for strict, half tone for classic, outline for guided, a dot where nothing is done, a gap between the levels. On the tape stand rank (28px), name (14px, 600) and score (20px, on the right edge). A row is 72px. The player's own row is an ink field with paper marks. Who plays now has a zone square and the board with its share: `3-6 41%`. On a day the tape is the run itself instead: from 0 to par and beyond, a tick for each digit written, a stroke for each slip. **Everybody has the board of his own level**, so the level stands in small letters beside the name (`level 9`), par in the middle of the line is that of his own board, and under the rank stands `of 23, each at their own level`. The scale says `par` and `2 x par`, and the time itself only where a single board is measured.
The list scrolls inside the screen; the own row stays at the lower edge when it is out of sight. The leader's tape is twice as high. As long as the player can still play the board of a day, his own row says `Play`, with an arrow in the colour of the level that waits.
**A player's card** (a tap on a row): the instrument with that player's ring in place of one's own, big: the rank, twins: slips per board and tempo (`0.4 slips`, `1.2 x par`), the three modes as a bar in three densities, and the hub `Compare`: both rings, theirs outside, one's own inside. Whoever is ranked on boards of a day alone has nothing to read here: under his name stands `Only ranked on daily boards so far.`, and the hub leads back.
A guest sees the shape of the ranking with the own score of this device and the act `Sign in to compare`. On a day that he has not played yet the act is `Play today's board`.
Names are cut at the end with an ellipsis, never wrapped. Empty ranking: one's own row alone. That of a day says which level waits for the player and invites him to play it.

## Sound and touch

Off at first; the first finished board offers `Hear this board`. Web Audio, no files; tone table and code in `docs/research/08-feel-progression.md` section 6.

## Notices

About and certificate: "SUDOKU and 数独 are registered trademarks of Nikoli Co., Ltd. in Japan. This game is not affiliated with Nikoli." The game calls itself "AG_> Sudoku" (数独, 스도쿠).

## Checked before it is shown

260 x 563, 280 x 653, 320 x 568, 360 x 640, 390 x 664, 390 x 844, 430 x 932, 768 x 1024, 1024 x 768, 1440 x 900, landscape 844 x 390; light and dark; three languages. Nothing cut, nothing overlapping (long ranks beside `12-12`), nothing scrolls sideways, no word under 11px except notes; focus visible; reduced motion; forced colours; print.

## Where the parts are

- `src/i18n/words/hints.ts`: `technique.<id>`, the name of each technique, for all pages. `src/i18n/words/learn.ts`: `rule.<id>`, the one sentence that states it.
- `src/ui/play/explain.ts`: `explain(step, shape)` gives the three sentences of a hint (`where`, `see`, `follow`) in the current language. The lessons use the same function.
- `src/data/lessons.json`: real positions for all 36 techniques. `settings.lessons`: ids of the finished lessons.
- **Frame of every page:** `App.vue` draws `<TopMarks />` above every page but the game, and nothing else around it. A page is `<main class="screen">` (fills the rest of the window, never scrolls: `flex: 1; min-height: 0; display: flex; flex-direction: column`) or `<main class="page">` (History, About, certificate: the document scrolls). Both classes and `.app` stand in `src/styles/base.css`. Pages do not draw TopMarks themselves; the game draws its own top line.
- `src/data/levels.ts`: `year` and `place` are texts in three languages; use `pick()`.
- Shared drawings: `src/ui/micro/Gauge.vue`, `Rings.vue` (the finished board), `KeyMap.vue`; `src/ui/learn/Plate.vue`; `src/ui/instrument/{Instrument,BoardFigure}.vue`. Use them; do not draw the same thing again. What stands at the foot of a sheet, a question or a lesson is one drawing as well: `.ink-foot` (a line of ink; the quiet act has a third, the one that goes on two).
- The dev server on port 5177 keeps its own cache. Who builds beside it does so with another `cacheDir`.

## Rules of the game's edges

- **Start again** (question in the pause): the board is emptied, the run goes on: clock, slips, hints and mode stay.
- Where the pointer is fine, the first empty cell is chosen when a game opens, so that the first digit typed goes into it.
- Notes that a hint or `Fill in notes` writes go into the pen that the player uses; a cell with notes of its own keeps them.
- Signing out and erasing also remove the player's own board, hand and view from the browser. Language and theme stay.
- Reloading the finished screen shows it again, not a fresh board.
- When the player goes on after a board, the ring turns on by one mark (400 ms) before the next board opens; with reduced motion it opens at once.
- Plain http never shows a page and never takes a password: the Worker answers with 301 for pages and 403 for the interface. `run_worker_first` in `wrangler.jsonc` stays as it is: a rule for all files would let browsers keep a missing script for a year.
