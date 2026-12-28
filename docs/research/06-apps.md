# 06. What the best Sudoku products do

Research date: 27 December 2026. Topic: features, exact input behaviour, complaints, and a recommended input specification.

## 0. How to read this report

**Method.** The web search tool was out of service (expired key), so I went straight to first-hand sources:

- the live pages and the public scripts that SudokuPad, NYT Sudoku, sudoku.com and sudoku.coach send to every browser (read for behaviour only; copy no code from them),
- App Store and Google Play listings,
- 1,460 US App Store reviews of seven apps, plus reviews of NYT Games and Times Puzzles,
- the published text files of two open-source players.

**Marks.** "UNVERIFIED" means I could not confirm it. "PROPOSAL" means it is my design advice, not something a product does. Review numbers (for example `6526506727`) are App Store review ids; the feeds are linked in section 10.

**N** is the grid size: 9, 10, 12 or 15.

### The ten points that matter most

1. **Letters A to F are digits in levels 10 to 12.** SudokuPad's usual keys (C for Centre, W A S D to move) clash with them. Never use A, B, C, D, E or F as a command, at any level.
2. **Safari deletes a site's local data after seven days of Safari use without a visit** ([WebKit][wk-7day]). There are no accounts, so do not lock levels behind saved progress, and offer a save file.
3. **A 15x15 cell is only 22.9 px wide on a 360 px phone.** WCAG 2.2 asks for 24 px. Level 12 needs a zoom.
4. **No lives and no "three mistakes".** Players call it a punishment for mis-taps. Show rule conflicts only; compare with the solution only when asked.
5. **Hints must come in stages, read the player's own marks, and never cover the board.**
6. **One tap must never do two things.** Players say that many of their "mistakes" are taps in the wrong mode or on the wrong key.
7. **Placing a digit should clear that digit from the marks of its peers, in the same undo step.**
8. **Fill all marks with one press.** On 15x15 nobody wants to write them by hand.
9. **Support both cell first and digit first without a mode switch.**
10. **Never move or remove a control after launch without keeping the old way.** About 6% of the low reviews are about exactly this.

---

## 1. The products at a glance

| Product | State in Dec 2026 | Rating | Known for |
|---|---|---|---|
| Good Sudoku | iOS, v1.0.30, 21 Jul 2025, free with purchase | 4.22 (1,346) | teaching, focus on one digit, 70,000 puzzles ([store][gs-store]) |
| NYT Sudoku | web and NYT Games app, three puzzles a day | n/a | clean, simple, weak hints ([page][nyt]) |
| Sudoku.com (Easybrain) | iOS v7.24.0, 18 Dec 2026 | 4.76 (1.89 million) | scale: 100M+ Android downloads ([iOS][sc-ios], [Android][sc-and]) |
| SudokuPad (Sven Neumann) | web v0.621.1 | n/a | the best expert input ([page][sp-help]) |
| Cracking the Cryptic | iOS v1.2.36, 27 May 2026 | 4.37 (214) | hand-made puzzles ([store][ctc-store]) |
| sudoku.coach | web | n/a | lessons, practice, campaign ([site map][co-map]) |
| Brainium | iOS v4.5.28, 29 Jun 2026 | 4.75 (161,246) | hints with animation, left-hand layout ([store][br-store]) |
| Logic Wiz | iOS v4.7.4, 18 Dec 2026 | 4.79 (1,714) | 40+ variants, seven levels ([store][lw-store]) |
| Andoku 3 | Android, 2 Oct 2026 | 56.9K reviews, 1M+ downloads | nine levels, tutorials, offline ([Play][an-play]) |
| Enjoy Sudoku | iOS, Android, Mac, web | n/a | long-time expert favourite ([site][enj]) |
| LibreSudoku | Android, open source, GPL-3.0 | 757 GitHub stars | 6x6, 9x9 and **12x12** ([readme][libre]) |
| OpenSudoku | Android, open source | n/a | branches and staged hints ([text file][open]) |
| Times Puzzles | iOS v2.6.0, 16 Dec 2026 | **1.8** (252, UK) | a warning, not a model ([store][times-store]) |
| GridGames | web, no sign-up | n/a | new puzzles every day, many variants ([page][grid]) |
| Nikoli | smartphone app page | n/a | hand-made puzzles ([page][nikoli]) |

---

## 2. Feature matrix

Y = yes, N = no, opt = a setting, ? = not verified, "none found" = I read the code or settings and saw nothing.

| Feature | Good Sudoku | NYT | Sudoku.com | SudokuPad | sudoku.coach | Brainium | Logic Wiz | Andoku 3 | Libre | Open | CTC app |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Cell first | Y | Y | Y | Y | Y | Y | ? | ? | Y | Y | Y |
| Digit first | N (2020) | N | Y in app | none found | Y | Y | ? | ? | Y | Y | ? |
| Select many cells | Y | N | N on web | Y | Y | ? | ? | ? | ? | ? | Y |
| Corner and centre marks | ? | N, one kind | N, one kind | Y | Y | ? | Y | ? | ? | Y | Y |
| Cell colours | ? | N | ? | Y | Y | ? | Y | ? | ? | ? | Y |
| Fill all marks | Y | Y | ? | none found | Y | Y | ? | Y | Y | Y | ? |
| Placed digit clears peers' marks | ? | auto mode only | Y | N, turns them red | opt | opt | ? | ? | opt | ? | ? |
| Undo / redo | undo | undo only | undo, no limit | both | both | ? | ? | both, no limit | undo | undo, checkpoints, branches | ? |
| Finished digit shown | ? | fades | blocked | opt: fade or count | opt | ? | ? | ? | remaining count | Y | ? |
| Wrong entry | hearts in two modes | silent; opt | 3 mistakes = lost | conflicts only | opt | opt | limit, adjustable | opt | off / rules / solution | rules / solution | ? |
| Hint teaches | Y | N | Y | none found | Y, staged | Y | Y | Y | Y, staged | Y, staged | hand-written |
| Full keyboard play | reported broken on Mac | Y | Y | Y | Y | iPad | ? | ? | ? | Y | N |
| Dark mode | ? | Y | Y | alpha | Y | Y | Y | Y | ? | ? | ? |
| Offline | reported broken since 2025 | reported poor | Y | ? | ? | ? | ? | Y | Y | ? | ? |
| Own puzzle in or out | Y | none found | ? | Y | Y | ? | Y | Y, camera too | Y | Y | N |
| Daily | 3 a day | 3 a day, no archive | Y, calendar | n/a | ? | Y | weekly | ? | ? | n/a | n/a |
| Lessons | Y, with practice | N | rules pages | N | Y, practice and campaign | in hints | Y | Y | Y | help pages | N |

Sources for each column are in section 3.

---

## 3. Exact behaviour, product by product

### 3.1 SudokuPad 0.621.1 (the model for expert input)

Read from the live site: [help][sp-help], [main script][sp-js], [tools][sp-tools], [settings][sp-set].

**Tools and keys**

| Input | Effect |
|---|---|
| Z, X, C, V | Digit, Corner, Centre, Colour |
| hold Shift (or Alt) + digit | corner mark, only while held |
| hold Ctrl (or Cmd) + digit | centre mark, only while held |
| Ctrl + Shift + digit | colour |
| Space, PageDown / Shift+Space, PageUp | next / previous tool (the help page still says Ctrl+Space) |
| arrows, or W A S D | move; **wraps round the edge** |
| Shift or Ctrl + arrow | extend the selection |
| Ctrl+A, Ctrl+Shift+A, Ctrl+I, Esc | all, none, invert, none |
| Backspace, Delete | clear one layer |
| Ctrl+Z, Ctrl+Y | undo, redo |
| Enter, P | check, pause |
| Ctrl+P | left to the browser for printing |

**Entry**

- *Group toggle.* Typing a value acts on the whole selection. If at least one selected cell lacks it, every cell gets it. If all have it, it is removed from all.
- *Marks are hidden, not lost.* A digit covers the marks in its cell. Remove the digit and they come back.
- *Delete takes one layer per press.* It clears the first layer that any selected cell has. Order with the Digit tool: digit, centre, corner, colour. With another tool, that tool's own layer comes first.
- *Peers' marks are not removed.* Marks that conflict with a placed digit turn red instead (on by default) ([conflict script][sp-conf]).

**Selection**

- A press selects at once. Pressing the only selected cell again deselects it.
- Ctrl or Shift + press adds or removes. The first cell decides which, for the whole drag.
- *Dead zone:* while dragging, a cell joins only when the pointer is within 0.45 of a cell from its centre. This makes diagonal drags clean.
- *Double tap or long press* (both 500 ms, within 6 px) selects similar cells: the same digit; else the same colour; else cells holding **every** centre mark of this cell; else cells sharing **any** corner mark.
- "Show Seen Cells" tints the cells seen by **all** selected cells together ([script][sp-seen]). It is ideal for wings and chains.

**Checking**

- By default only rule conflicts are shown. The solution is used only by the Check button, and to announce a finished solve. A full but wrong grid gets no message by itself.
- Check gives distinct answers: "Looking good so far! ... The digits you entered are correct", "Darn, that's not the solution!", "You solved the puzzle!".

**Time, saving, undo**

- The timer stops when the tab is hidden and resumes when it returns. Pause opens a dialog and blurs the board.
- Every action except a selection is saved to local storage as a replay log, so undo survives a reload.
- Restart can itself be undone.
- Undo repeats while held: after 700 ms, then every 100 ms ([helper][sp-util]).
- Settings can be exported and imported as a JSON file ([script][sp-exp]).

**Limits that matter to us**

- The digit counter is labelled "Count (9x9 Only!)" ([script][sp-count]) and one selection shortcut refuses any other size. The zoom for big grids is still under "Experimental" as "Test Large Puzzle UI" ([script][sp-large]).
- Its **Letter Tool** (off by default) has six schemes for the clash between letters and hotkeys, five of them offered in the settings: hold Alt for letters, hold Alt for hotkeys, the same two with Shift, a "/" toggle, and one that keeps Z X C V but drops W A S D ([script][sp-letter]). No single scheme was good enough. Our game must choose one from the start.
- It ignores key repeat, so a held arrow moves one cell only.

### 3.2 NYT Sudoku

Read from the [page][nyt] and its [script][nyt-js].

- Three puzzles a day: easy, medium, hard.
- **Space** toggles Normal and Candidate. **Holding Shift** gives Candidate until release. Escape pauses. Arrows stop at the edge.
- Typing the digit already in the cell does nothing. In Candidate mode, typing on a filled cell removes the digit and writes the mark.
- **Auto Candidate Mode** computes all candidates after each entry. If the player removes one by hand, it stays removed. Hand-made and automatic marks are kept in separate stores, so switching the mode loses nothing.
- In manual mode, placing a digit does **not** clear peers' marks. A player complains of exactly this (`14382188027`).
- Undo restores the cell and moves the selection to it. I found no redo in the script.
- **Hint** selects the next cell from a fixed list and says "Hint: Row 3, column 5. Try solving this cell next." It gives no reason. A Hacker News commenter calls it "a woeful hint system" ([comment][hn-nyt]).
- Settings: check guesses when entered, start in auto candidate mode, error counter, timer, highlight conflicts, row and column, box, identical numbers, sound on solve.
- The board is one `role="grid"`, and hints are announced to screen readers.

### 3.3 Sudoku.com (Easybrain)

Read from the [web page][sc-web], its [script][sc-js] and the store listings.

- Typing the same digit again clears the cell.
- Placing a digit clears the cell's notes **and** the same digit from peers' notes. **One undo restores all of it**, including the neighbours, and moves the selection back.
- A finished digit is blocked on the pad and the keyboard. Key 0 erases.
- Mistakes are counted against the solution. The web page says "You have made 3 mistakes and lost this game".
- The app has digit first: hold a number to lock it, then tap cells (`11921430071`). Two flaws are reported: the hold also overwrites the selected cell (`6983756058`), and marks of the locked digit are not bold (`6117106552`).
- Features were removed over time, says a player: the left-hand mode, several technique hints, and swiping across the pad to write notes, which later came back in part (`10671425583`).

### 3.4 sudoku.coach

Read from its [script][co-js] and [site map][co-map].

- Keyboard: arrows or W A S D; Ctrl + digit = cell candidate; Shift + digit = box candidate; **Alt + digit = highlight a digit**; Space switches solution and candidate; double click selects similar cells; Ctrl+Shift+Alt + drag selects symmetrically; N fills naked singles; P pauses.
- Its X and C keys are the **reverse** of SudokuPad (X = cell/centre, C = box/corner). So there is no shared standard for tool letters, only for Shift and Ctrl.
- Strings: Ctrl+C copies the puzzle, **Ctrl+X copies it as 81 digits**, Ctrl+V pastes.
- Digit first has a second choice for keyboards: "Keyboard activates Numbers" or "Keyboard writes Numbers".
- **Hints are staged:** "Show Next Tip", again, then "Show Solution". A menu offers "List all Techniques" and "Show all Steps to next Single". If the board is already wrong, it says so and offers "Ok, let me correct that".
- It has a page for each technique, a practice page for each technique, and a campaign.

### 3.5 Good Sudoku

From the [store text][gs-store], the [press kit][gs-press] and 181 reviews. I could not run it.

- **Its idea:** remove counting and note keeping so the player sees the patterns. "Many Sudoku players spend a lot of time counting" ([site][gs-site]).
- **Focus on a digit:** tap a number and the board shows which cells could still hold it (`8073514976`). That reviewer adds that it "takes away the 'aha!' moment", and praises that it can be switched off.
- Three pencils: black, blue and red. Red crosses out a candidate. Players ask for a legend (`13197026884`). What blue does is UNVERIFIED.
- By default it refuses a note that is impossible on the current board (`8073514976`).
- **Hints:** the solver runs while you play and reads "your answers and your notes", then names the next technique ([store][gs-store]). "Show Me" draws it, and a book icon opens the lesson.
- Each level states which techniques it needs, and each technique can be practised alone ([press kit][gs-press]).
- Missing: digit first. An Enjoy Sudoku player writes that leaving digit view, tapping a cell and tapping a number makes it "hard to remember what I was doing" (`6526506727`).

### 3.6 The open-source players (the clearest written rules)

**OpenSudoku** ([text file][open]):

- "Insert on cell tap": pick a number, then tap cells. Touching a given selects its number. **Holding a cell writes the other kind** (a mark instead of a value, or the reverse).
- Undo has checkpoints and branches, plus "**Undo to before mistake**": it goes back to the last moment the puzzle could still be solved.
- Wrong values can be judged two ways: "only values directly breaking the Sudoku rules" or "values not matching the final solution".
- Hint: "Points at the next step to take. Ask for more detail, step by step, up to the strategy and the cells it changes, and apply it if you like."
- The list can show puzzles solved with hints or with mistakes.

**LibreSudoku** ([readme][libre], [text file][libre-str]):

- Input method: cell first or value first. Mistake check: off, rule violations, or compare with solution. Three-mistake limit is optional.
- "Auto erase notes" and "Compute notes".
- Hints "highlight where to look, explain the technique and let you apply or undo the move". **"If your notes already reflect an elimination, it verifies the logic and continues to the next step."** This solves Good Sudoku's worst hint complaint.
- The app requests no internet access.

### 3.7 The others, in brief

- **Brainium** ([store][br-store]): "Number Painting" fills squares fast with one number or note (digit first). Options for auto-fill, auto-clear and auto-check. Right or left hand in landscape.
- **Andoku 3** ([site][an-site], [Play][an-play]): unlimited undo and redo, bookmarks to return to a position, hints that use the same techniques as the tutorials, camera capture, offline.
- **Enjoy Sudoku** ([support][enj-sup]): "Check Entries" or a hint tells you where the mistake is. Hints can walk through the whole solution. Space toggles pencil mode on the Mac. Its manual is inside the app, so the rest is UNVERIFIED.
- **Cracking the Cryptic**: puzzles unlock with stars ([store][ctcc-store]). Hints are written by hand, and players report wrong cell names in them (section 4).
- **Logic Wiz** ([store][lw-store]): Beginner to Master, then "SET". Smart hints, several mark styles, cloud sync, a puzzle editor.
- **Times Puzzles** ([store][times-store]): two-week archive, subscription. One player wants "two sets of numbers, one for final and the other for possibilities" (`7307337710`). See the proposal in 7.9.
- **GridGames** ([page][grid]): daily puzzles, no sign-up. In-game behaviour UNVERIFIED.
- **Nikoli** ([page][nikoli]): the page describes an app with Sudoku and Akari. A Japanese App Store search found none sold under Nikoli's name; whether it can still be installed is UNVERIFIED. Nikoli puzzles also appear in the CTC app ([store][ctc-store]).

---

## 4. What players complain about

### 4.1 How often

Sample: 1,460 US reviews of Good Sudoku, Sudoku.com, Brainium, Logic Wiz, the two CTC apps and PeopleFun Sudoku. 660 have one to three stars. I counted words by pattern, so read these as rough sizes. The sample is "most helpful" plus "most recent", not random. One review can count more than once.

| Theme | Share of the 660 low reviews | Where it is worst |
|---|---|---|
| Ads | 59% | Sudoku.com 150 of 194 |
| Crash, freeze, bug | 11% | Good Sudoku 27 of 92 |
| Hints: wrong, vague or limited | 10% | CTC apps 21 of 43 |
| Needs a connection or login | 6% | Good Sudoku 30 of 92 |
| An update made it worse or removed something | 6% | Brainium 15 of 167 |
| Wrong taps, small keys | 4% | all |
| Hard to read, colours, dark mode | 4% | all |
| Mistake limit | 2% | Sudoku.com, Logic Wiz |
| Lost progress, streak or statistics | 2% | all |

Our game has no ads and no login, so the largest cause is already gone. The rest is ours to get right.

### 4.2 The complaints and the answer

| Complaint | Evidence | What we do |
|---|---|---|
| Punished for a mis-tap | "Most of the 'errors' I make are just misclicks" (`7908998339`); wrong mode charged as an error (`5113397845`) | no lives, no limit, no game over |
| Forgot which mode was on | lost hearts while thinking Highlight was on (`6313291573`) | the pad itself changes look with the tool |
| The app changes mode by itself | Good Sudoku guesses when you are done and leaves the mode (`7139580690`) | a tool changes only when the player changes it |
| Keys too small, too near the edge | the "1" is "so narrow and so close to the edge" (`6001319275`) | keys at least 44 px high, pad in box shape |
| Leaving the app types a digit | "an error of 5 because of swiping up to exit" (`8876561561`) | bottom safe area, act on release, cancel on slide |
| Holding a number also writes it | `6983756058` | a hold locks the digit and writes nothing |
| Hints are wrong | "r2c8 can only be 9" was "flat out wrong" (`13020480017`) | every hint is built by the solver from the live board |
| Hints state, but do not explain | "how do you see that?" (`5284558477`) | stages: where, what, why |
| Hints cover the board | `6343434780` | the hint text sits outside the board |
| Hints ask for things already known | told to cross out numbers never noted (`8402924972`, `12739686006`) | the hint engine reads the player's marks |
| Hint drawing vanishes too fast | "about a split second" (`6267175530`) | nothing in a hint is timed |
| Needs the network | "hang forever waiting for a connection" (`14675998363`); fails on the subway (`14199073266`) | all puzzles cached; no request during play |
| Progress lost on return | Times (`14753693176`), CTC (`13266834134`) | save after every step |
| Streak broken by one day | motivation "tanked" (`7217696309`) | count days played; allow catch-up |
| Leaderboard discourages | it "mildly negs me every single day" (`7217696309`) | no global ranking |
| No archive | NYT (`14877733823`) | the archive is always open |
| Puzzles locked | must grind easy ones to reach their level (`11314312466`, `6527525420`) | every level open from day one |
| Layout forced to change | single row removed (`13930300565`); own colours removed (`13930751079`) | freeze control positions; add, do not replace |
| Hard to read | gray marks on orange (`6302519792`); a new gray background behind the givens (`13098285136`) | text contrast at least 4.5 to 1, marks too |
| Colour alone carries meaning | colour-blind player lost the board after an update (`8074642670`) | always a second sign: shape, line or weight |
| White flash in dark mode | causes pain (`14627531170`) | set the theme before the first paint |
| Control pushed off a small screen | `14869162287`, `14933594556` | test at 320 x 568 |
| Keyboard slow or missing | second arrow press ignored for half a second (`14936392405`); no Mac keyboard (`11889949954`) | full keyboard play, repeat allowed |
| Cannot skip the start | asks to skip the note and the easy game (`12284531479`) | no forced tutorial |
| A puzzle seems to have several solutions | reported for Good Sudoku (`6517833405`) and CTC (`9819848996`); not proven | prove one solution for all 144 puzzles in the build |

---

## 5. What sets the great ones apart

1. **They respect the player's method.** SudokuPad records what you do and judges nothing. Good Sudoku lets you switch its help off, and one player raised the rating from 3 to 4 stars for that reason (`8073514976`).
2. **They remove work, not thought.** Filling candidates is "pure rote" (`5113397845`). Good Sudoku automates "the simplest things" so players reach "the more fun, more complicated parts" ([comment][hn-gs]).
3. **They teach on your own board.** The hint uses your position, names the technique and links to its lesson.
4. **Difficulty means something.** Good Sudoku lists the techniques each level needs. NYT and sudoku.com only say "hard".
5. **The input disappears.** Drag, hold Shift, double tap: no menus and no waiting.
6. **Nothing is ever lost.** SudokuPad can even undo a restart.
7. **They are calm.** The best loved qualities in reviews are "clean", "polished" and "no clutter". This suits the AG_> identity.

**The gap we can fill:** no product I studied has a finished answer for 12x12 and 15x15 on a phone. LibreSudoku offers 12x12. SudokuPad's big-grid zoom is an experiment. A good 15x15 on a phone would be a real first among these products.

---

## 6. Table stakes in 2026, and the best version of each

| Feature | Best version | Decision for our game |
|---|---|---|
| Cell first and digit first | sudoku.coach, OpenSudoku | both, chosen by what the player does |
| Select many by drag | SudokuPad | the same, with the 0.45 dead zone |
| Corner and centre marks | SudokuPad | the same |
| Colours | SudokuPad | the four accents and two greys, each with a shape |
| Automatic marks | NYT (removed ones stay removed) | "Fill marks" once, then keep tidy |
| Undo and redo | OpenSudoku, SudokuPad | no limit, survives reload, repeats when held |
| Same digit and peers | NYT, sudoku.com | on by default, each can be turned off |
| Remaining count | LibreSudoku | small number on each key |
| Error policy | LibreSudoku's three choices | Off / **Conflicts** / Solution |
| Teaching hints | sudoku.coach, LibreSudoku | three stages, no limit, free |
| Timer | SudokuPad, NYT | can be hidden; stops when the tab is hidden |
| Pause covers the board | NYT, SudokuPad | the grid stays, all symbols go |
| Autosave and resume | SudokuPad | after every step |
| Statistics | LibreSudoku, OpenSudoku | per level: solved, best, median, with or without hints |
| Streak | none is kind | count of days played, no loss message |
| Daily and archive | Good Sudoku gets harder over the week | one a day from a fixed pool, archive open |
| Keyboard | SudokuPad | section 7.4 |
| Dark mode | Brainium follows the device | follow the device, plus a manual choice |
| Offline | Andoku 3, LibreSudoku | service worker holds the whole game |
| Printing | none verified | one puzzle per page, black on white, always |
| Share and import | sudoku.coach (copy, paste, 81 digits) | section 7.8 |
| Settings | short and grouped | section 7.10 |

---

## 7. Recommended input specification

Everything here is a PROPOSAL built on the evidence above. A builder can use the rules directly.

### 7.1 Terms

- **Symbol**: 1 to 9, then A = 10, B = 11, C = 12, D = 13, E = 14, F = 15.
- **House**: a row, a column or a box. **Peers**: cells that share a house.
- **Tool**: Digit, Corner, Centre or Colour. One is always active.
- **Selection**: a set of cells. The last one added is the **cursor**.
- **Lock**: a symbol held on the pad for digit-first play. A lock and a selection never exist together.
- **Step**: everything one player action changes. Undo works on whole steps.

### 7.2 What an entry does

**Digit tool**

1. A given never changes.
2. One cell selected: write the symbol. If it is already there, clear it.
3. Several cells selected and none is a peer of another: write into all. If all have it, clear all.
4. Several cells selected and at least two are peers: the same digit cannot be right in both, so write a **corner mark** instead ("Smart marks", on by default). The pad already shows the Corner look before the key is pressed.
5. Placing a digit also removes that symbol from the marks of all peers ("Tidy marks", on by default). Same step, so one undo restores everything.
6. The cell's own marks are kept under the digit and return when it is removed.
7. Deleting or replacing a digit gives back the peers' marks that its own placement removed, unless another digit now rules them out.

**Corner, Centre and Colour tools**

8. If any selected empty cell lacks the mark, add it to all. If all have it, remove it from all.
9. Filled cells are skipped by Corner and Centre. Colour works on every cell.
10. A mark that breaks a rule is allowed and drawn struck through. Never refuse it.
11. The tool never changes by itself, except for rule 4, which ends with the selection.

**Delete**

12. One layer per press, the same layer for every selected cell. First the active tool's own layer, if any selected cell shows it. Otherwise the first one present of: digit, centre, corner, colour. (Marks under a digit are hidden, so they do not count until the digit is gone.)

**Fill marks**

13. One press writes every possible symbol as centre marks in all empty cells that have none. One step. If marks exist, ask once: "Keep my marks" or "Replace all".

### 7.3 Mouse and touch

Use Pointer Events with pointer capture. The same rules serve mouse, touch and pen.

**On the board**

| Action | Result |
|---|---|
| press a cell | selected at once, on press; other cells are released |
| press the only selected cell again | with the mouse: deselected on release, if there was no drag and it is not the second tap of a double tap. A finger: it stays selected (28 December 2026: players tap a cell again to make sure, and then every digit landed one cell late) |
| drag, more than 10 px | adds each cell when the pointer is within 0.45 cell of its centre; fill gaps between fast samples with a straight line |
| Shift, Ctrl or Cmd + press or drag | adds, or removes if the first cell was selected |
| double click with the mouse (same cell, within 400 ms). A finger selects the one cell, also by two taps and by resting | select similar: same digit; else all cells with every centre mark of this cell; else cells sharing a corner mark; else the same colour |
| press outside the board and controls | selection cleared |
| two fingers | 15x15 only: pan and zoom |
| wheel, right click | left to the browser |

- Set `touch-action: none` on the board, so a drag selects and does not scroll ([MDN][mdn-touch]). Leave a scroll margin of at least 16 px beside it.
- A touch between two cells counts for the nearest centre.

**On the pad**

| Action | Result |
|---|---|
| short press, cells selected | acts on release. Sliding off the key cancels |
| short press, nothing selected | locks that symbol (digit first) |
| hold 400 ms | the same as a short press, once, while the key is still down: a phone makes no click of it, and a slow thumb needs so long |
| press the locked symbol, Esc, or the empty page | unlocks |

**While a symbol is locked**

- Tapping a cell applies the active tool. Dragging paints: the first cell decides add or remove.
- Tapping a filled cell moves the lock to its symbol.
- The locked symbol and all marks of it are shown bold on the board.

**Pad layout**

- The pad has the shape of a box: 3x3, 2x5, 3x4, 3x5 (rows x columns). Marks inside a cell use the same places. The player learns one map.
- Keys at least 44 px high with 4 px gaps. Five columns on a 360 px screen give keys 64 px wide.
- Keep the lowest key above `env(safe-area-inset-bottom)` plus 16 px.
- The key shows the look of the active tool: large in Digit, small in the corner for Corner, small in the middle for Centre, a swatch for Colour.
- A small number shows how many are left (N minus placed). At zero the key fades to 30% but still works, because a wrong digit may be among those placed.

### 7.4 Keyboard

| Key | Action |
|---|---|
| 1 to 9 | the symbol, with the active tool |
| A to F | symbols 10 to 15 when the grid has them. Otherwise nothing. **Never a command** |
| Shift + symbol | corner mark while held |
| Ctrl + 1 to 9 (Cmd on a Mac) | centre mark while held |
| Z, X, V, N | Digit, Corner, Centre, Colour. Tap to choose. **Hold and type to use it only while held** |
| Space / Shift+Space | next / previous tool |
| arrows | move the cursor; wraps; repeats when held |
| Shift or Ctrl + arrow | extend the selection |
| Home, End / with Ctrl | ends of the row / of the grid |
| Backspace, Delete, 0 | remove one layer |
| Ctrl+Z / Ctrl+Y or Ctrl+Shift+Z | undo / redo; repeat when held |
| Ctrl+A | select all |
| Ctrl+C / Ctrl+V | copy the puzzle as a string / paste one |
| G | focus view for the current symbol |
| H | hint; press again for the next stage |
| K / P | check / pause |
| ? | the list of keys |
| Esc | one thing at a time: close the dialog, then drop the lock, then clear the selection |

**Why these tool keys.** Z X V N are the bottom row with C and B left out, because C and B are symbols. Do not accept C for Centre on 9x9 either: a player who learns it would type the digit C in level 11.

**Why a held tool key.** Ctrl works for centre marks 1 to 9, but Ctrl+A, Ctrl+C, Ctrl+D and Ctrl+F already mean something in browsers. Do not capture Ctrl with B, D, E or F. For centre marks A to F, hold V or choose Centre.

**Rules for the builder**

1. **Digits: read `event.code`** (`Digit1` to `Digit9`, `Numpad1` to `Numpad9`). It ignores Shift and the layout, so French keyboards and Shift + digit both work. SudokuPad does the same ([script][sp-js]).
2. **Letters: read `event.key` first**, because MDN warns that `code` does not tell you the printed letter ([MDN][mdn-code]). If `key` is not a Latin letter, use `event.code`. This is needed for our Korean and Chinese players, whose input method sends Hangul or "Process".
3. **Test for a symbol before testing for a command.**
4. **Shift + numpad on Windows.** With NumLock on, Windows hides the Shift: the page receives an unshifted `Numpad4` whose `key` is `ArrowLeft`. SudokuPad carries a workaround: a Shift release less than 30 ms before a numpad digit counts as held ([script][sp-js]). Rule: if `code` is a numpad digit, NumLock is on and `key` is a navigation name, treat it as Shift + digit. Check this **before** the arrow keys.
5. Ignore `event.repeat` for symbols. Allow it for arrows, undo and redo.
6. Do nothing when the focus is in a text field or a dialog, or when a button has the focus and the key is Space or Enter.
7. Call `preventDefault` on pointer-down on the pad, so the board keeps the keyboard focus.
8. WCAG 2.1.4 asks that single-letter commands can be turned off or changed ([W3C][wcag-key]). Add one switch: "Letter shortcuts". It never affects A to F as symbols.

```ts
const NAV = ['End','ArrowDown','PageDown','ArrowLeft','Clear','ArrowRight','Home','ArrowUp','PageUp']

/** Returns the symbol a key press means on an N x N grid, or null. The caller checks Ctrl/Cmd for centre marks. */
export function readSymbol(e: KeyboardEvent, n: number): { value: number; shift: boolean } | null {
  const d = /^(Digit|Numpad)([1-9])$/.exec(e.code)
  if (d) {
    const nav = d[1] === 'Numpad' && NAV.includes(e.key)
    if (nav && !e.getModifierState('NumLock')) return null           // NumLock off: a navigation key
    return { value: +d[2], shift: e.shiftKey || nav }                // NumLock on: Shift was held
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return null
  const letter = /^[a-z]$/i.test(e.key) ? e.key : /^Key([A-Z])$/.exec(e.code)?.[1]
  const v = letter ? letter.toUpperCase().charCodeAt(0) - 55 : 0     // A = 10 ... F = 15
  return v >= 10 && v <= n ? { value: v, shift: e.shiftKey } : null
}
```

(Checked in Node with 16 simulated key events: French top row, Shift + digit, numpad with NumLock on and off, Mac numpad, Korean input, letters on each grid size, Ctrl+C. Not yet tested on real keyboards.)

### 7.5 Highlighting

- Same symbol: digits in reverse (white on black), marks of that symbol bold. On by default.
- Row, column and box of the cursor: a light tint. On by default, each can be turned off.
- **Two or more cells selected: tint only the cells that all of them see.** This is SudokuPad's "Show Seen Cells", and it teaches wings.
- Focus view (G): fade every cell that cannot hold the symbol. **Off by default**, because it removes the search that some players enjoy.
- Conflict: a red symbol **and** a second sign, such as a diagonal line. Mark both cells.

### 7.6 Errors, checking and hints

**Errors** has three choices: Off, **Conflicts** (default), Solution. No choice ends a game.

**Check (K)** answers one of three things: "Correct so far", "Something is wrong", "Solved". If something is wrong, offer two buttons: "Go back to the last correct position" and "Show me where".

**A full but wrong grid:** say "Full, but not solved" and offer the same two buttons. Never clear anything by itself.

**Hint stages**

| Press | The player sees | Example |
|---|---|---|
| 1. Where | an area is outlined | "Look at box 5." |
| 2. What | the technique is named, its cells are marked | "Hidden pair: 4 and 7." |
| 3. Why | the reason, the result, and an Apply button | "4 and 7 fit only in these two cells of box 5, so their other marks can go." |

- If the board already has a wrong digit, or a correct mark was removed, say that first. No technique can be trusted on a broken board.
- Offer the easiest step that is still useful. Skip an elimination the player has already made, or one that only concerns marks never written.
- Text goes beside or under the board, never on it. Nothing disappears by itself.
- Apply is one undo step. Hints are free and unlimited. The result page says "2 hints", without a penalty.
- Each technique name opens its lesson. Return leads back to the same position.

### 7.7 Timer, pause and saving

- The timer starts when the board appears. It stops when the tab is hidden, on pause, and while a dialog covers the board.
- Hiding the timer changes the display only. The time is still recorded.
- Pause removes every symbol from the grid and leaves the lines. Any key or press on "Resume" continues.
- Save after every step, at most every 250 ms, and always on `visibilitychange` to hidden and on `pagehide`. Store the givens id, the list of steps, the elapsed time and a version number.
- Restart is a step and can be undone.
- **Safari:** all script-written storage, including the service worker cache, is deleted after seven days of Safari use without interaction with the site. Apps on the home screen are counted separately ([WebKit][wk-7day]). So:
  1. ask for `navigator.storage.persist()` after the first solved stage (WebKit grants it by heuristics such as home-screen use, [WebKit][wk-persist]),
  2. offer "Save file" and "Open file" for all progress. This also moves progress between devices,
  3. keep all 144 stages open, so lost data never locks anyone out.

### 7.8 Puzzle strings

- Format: N x N characters, row by row. `0` or `.` is empty. Letters may be upper or lower case.
- The length gives the size: 81 = 9x9, 100 = 10x10 (box 2x5), 144 = 12x12 (3x4), 225 = 15x15 (3x5).
- Accept spaces and line breaks when pasting. Refuse with a clear reason: wrong length, a symbol too large, no solution, more than one solution.
- Share link: put the string after `#`, so it never reaches the server.

### 7.9 Screen sizes

Cell width with 8 px margins, computed as (width - 16) / N:

| Screen width | 9x9 | 10x10 | 12x12 | 15x15 |
|---|---|---|---|---|
| 320 | 33.8 | 30.4 | 25.3 | **20.3** |
| 360 | 38.2 | 34.4 | 28.7 | **22.9** |
| 390 | 41.6 | 37.4 | 31.2 | 24.9 |
| 430 | 46.0 | 41.4 | 34.5 | 27.6 |

WCAG 2.2 sets 24 px as the minimum target and 44 px as the enhanced one ([W3C][wcag-size]). A 15x15 cell fails the minimum below 376 px.

- **15x15 on a phone:** two views, "Fit" and "2x", changed by a button or a pinch. In 2x the cursor is always kept in view.
- **Cell strip (12x12 and 15x15 on a phone):** one line under the board shows the cursor cell in readable size, for example `R7 C12  1 4 A F`. Fifteen marks inside a 23 px cell cannot be read.
- **Centre marks sit in fixed places** (the pad's map) from 10x10 up. On 9x9 offer a choice: fixed places or a compact line.
- **Wide screens (1100 px and up):** two pads, mirrored on the centre axis. The left pad writes marks, the right pad writes digits. No mode to forget, and it fits the symmetry of the identity. A "Swap sides" setting serves left-handed players.

### 7.10 Settings and defaults

| Group | Setting | Default |
|---|---|---|
| Play | Errors: Off / Conflicts / Solution | Conflicts |
| Play | Tidy marks | on |
| Play | Smart marks | on |
| Play | Count of remaining digits | on |
| View | Same digit | on |
| View | Row, column and box | on |
| View | Timer | shown |
| View | Large symbols | off |
| View | Theme: Device / Light / Dark | Device |
| Controls | Letter shortcuts | on |
| Controls | Swap sides | off |
| Sound | Sound | off |
| Data | Save file, Open file, Reset | n/a |

Motion follows the device setting for reduced motion.

### 7.11 Accessibility

- The board is one tab stop with `role="grid"`. Arrows move inside it. Tab leaves it.
- Each cell speaks: "Row 3, column 7, empty, marks 1, 4, A" or "Row 3, column 7, 5, given".
- Hints, conflicts and completion go to a polite live region.
- Everything works at 200% text size and at 320 px width.

### 7.12 Acceptance tests

1. Drag over 5 cells in one row, press 4: five corner marks 4, no digit. Press 4 again: all gone.
2. Select two cells that do not see each other, press 4: both hold the digit 4.
3. Place 7. All 7 marks in its row, column and box vanish. One undo brings all of them back.
4. Write marks 1 2 3, place 5, press Delete once: marks 1 2 3 are visible again.
5. Shift+Numpad4 on Windows with NumLock on writes corner mark 4 and does not move the cursor.
6. With a Korean input method active, the A key writes A on a 10x10 grid.
7. On a French keyboard, the unshifted top-row key for 1 writes 1.
8. On 9x9, keys A to F do nothing. On 12x12, C writes the digit C.
9. Hold V, type A B, release: two centre marks, and the tool is the same as before.
10. Hold a pad key for 400 ms or longer with a cell selected: the digit is written once, and the cell stays selected. With nothing selected the digit is locked.
11. Press a pad key, slide off, release: nothing happens.
12. Lock 3 and drag over three empty cells with the Corner tool: three marks, one undo step.
13. Hold the right arrow for one second: the cursor keeps moving and wraps at the edge.
14. Place nine 5s, one of them wrong: key 5 is faded and still works.
15. Make a wrong entry that breaks no rule: nothing is shown until Check.
16. Fill the grid with an error: the game says so and offers to go back. Nothing is cleared.
17. Ask for a hint on a broken board: the first message is about the error.
18. Apply a hint, undo once: the board is exactly as before.
19. Close the tab straight after an entry and reopen: the same board, time, tool and undo history.
20. Hide the tab for a minute: the timer has not moved.
21. Pause: no symbol can be read on the board or by a screen reader.
22. Go offline and open any of the 144 stages: it works.
23. Dark mode, cold load: no white frame.
24. 320 x 568: every control is visible without scrolling on 9x9.
25. 360 px wide, 15x15, 2x view: each of the 225 cells can be reached and is at least 44 px.

---

## 8. Recommended decisions, in order

1. Reserve A to F as symbols everywhere. Tools on Z X V N, with hold-to-use.
2. No lives. Conflicts only by default. Check on request.
3. Tidy marks, Smart marks and Fill marks, all in single undo steps.
4. Three-stage hints made by the solver, which read the player's marks.
5. All 144 stages open from the start. A save file, because the browser may delete progress.
6. Two views and a cell strip for 15x15 on phones. Test this first; it is the largest unknown.
7. A pad with the shape of the box, and two mirrored pads on wide screens.
8. Cell first and digit first together: a selection means cell first, a lock means digit first.
9. A daily puzzle with an open archive and a gentle count of days. It can follow the first release.
10. Freeze control positions at launch.

**Do not build:** ads, lives, global ranking, forced tutorials, notification requests, pop-ups that interrupt play.

**Open source.** LibreSudoku is GPL-3.0, so learn from its rules but do not copy its code into a closed project. MIT-licensed projects to look at: [super-sudoku](https://github.com/TN1ck/super-sudoku) (TypeScript; not studied here) and [kyoyama-kazusa/Sudoku](https://github.com/kyoyama-kazusa/Sudoku) (a solver with logical techniques). Stars and licences come from the [GitHub search][gh].

---

## 9. UNVERIFIED

- **Good Sudoku:** the exact look of focus mode, what the blue pencil does, and whether digit first was added after 2020. I read the listing, press kit and reviews, but could not run it.
- **Sudoku.com:** the web version was read in code; the app's details come from listings and reviews. They may differ.
- **sudoku.coach:** labels and keys are read from its code. I did not play through a full hint.
- **Enjoy Sudoku:** the manual is only inside the app.
- **The Times:** the web player did not open for me. Notes come from the store page and reviews.
- **GridGames:** only page texts were readable.
- **Nikoli:** whether the app can still be installed.
- **Press reviews and Reddit:** not read; search was down and Reddit refused access.
- **Ctrl or Cmd + digit** may be taken by some browsers or by macOS. SudokuPad and sudoku.coach both rely on it, but I did not test each browser. The held V key is the safe way.
- **Complaint shares** are pattern counts in a sample that is not random.
- **Printing:** I found no product whose print layout I could check.
- The proposals in section 7 are untested with players. The times (400 and 500 ms) and the 2x zoom need a trial on real phones.

---

## 10. Sources

Review feeds (Apple, pages 1 to 3, "mosthelpful" and "mostrecent"):
[Good Sudoku](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1489118195/sortby=mosthelpful/json),
[Sudoku.com](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1193508329/sortby=mosthelpful/json),
[Brainium](https://itunes.apple.com/us/rss/customerreviews/page=1/id=418044512/sortby=mosthelpful/json),
[Logic Wiz](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1530683853/sortby=mosthelpful/json),
[Cracking the Cryptic](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1629992934/sortby=mosthelpful/json),
[CTC Classic Sudoku](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1488838275/sortby=mosthelpful/json),
[PeopleFun Sudoku](https://itunes.apple.com/us/rss/customerreviews/page=1/id=366247306/sortby=mosthelpful/json),
[NYT Games](https://itunes.apple.com/us/rss/customerreviews/page=1/id=307569751/sortby=mosthelpful/json),
[Times Puzzles, UK](https://itunes.apple.com/gb/rss/customerreviews/page=1/id=1531296302/sortby=mosthelpful/json).

[sp-help]: https://sudokupad.app/
[sp-js]: https://sudokupad.app/script.js
[sp-tools]: https://sudokupad.app/controls-tools.js
[sp-set]: https://sudokupad.app/app-settings.js
[sp-conf]: https://sudokupad.app/feature-conflictchecker.js
[sp-seen]: https://sudokupad.app/feature-showseencells.js
[sp-util]: https://sudokupad.app/utilities.js
[sp-exp]: https://sudokupad.app/feature-settingssave.js
[sp-count]: https://sudokupad.app/feature-marksolveddigits.js
[sp-large]: https://sudokupad.app/feature-largepuzzle.js
[sp-letter]: https://sudokupad.app/tool-letter.js
[nyt]: https://www.nytimes.com/puzzles/sudoku/medium
[nyt-js]: https://www.nytimes.com/games-assets/v2/sudoku.33194e6293a9cb66f868.js
[hn-nyt]: https://news.ycombinator.com/item?id=35671550
[hn-gs]: https://news.ycombinator.com/item?id=41946940
[sc-web]: https://sudoku.com/
[sc-js]: https://sudoku.com/build/ref-game.4a5e45e4.js
[sc-ios]: https://apps.apple.com/us/app/sudoku-com-number-games/id1193508329
[sc-and]: https://play.google.com/store/apps/details?id=com.easybrain.sudoku.android&hl=en&gl=US
[co-js]: https://sudoku.coach/js/jCfXtZf-1776367508519.js
[co-map]: https://sudoku.coach/sitemap.xml
[gs-site]: https://www.playgoodsudoku.com/
[gs-press]: https://www.playgoodsudoku.com/presskit/
[gs-store]: https://apps.apple.com/us/app/good-sudoku-by-zach-gage/id1489118195
[br-store]: https://apps.apple.com/us/app/sudoku/id418044512
[lw-store]: https://apps.apple.com/us/app/sudoku-variants-by-logic-wiz/id1530683853
[ctc-store]: https://apps.apple.com/us/app/cracking-the-cryptic/id1629992934
[ctcc-store]: https://apps.apple.com/us/app/classic-sudoku/id1488838275
[an-site]: https://www.andoku.com/apps/andoku3/
[an-play]: https://play.google.com/store/apps/details?id=com.andoku.three.gp&hl=en&gl=US
[enj]: http://www.enjoysudoku.com/
[enj-sup]: http://www.enjoysudoku.com/mac/support.html
[libre]: https://github.com/kaajjo/LibreSudoku
[libre-str]: https://raw.githubusercontent.com/kaajjo/LibreSudoku/main/app/src/main/res/values/strings.xml
[open]: https://gitlab.com/opensudoku/opensudoku/-/raw/develop/app/src/main/res/values/strings.xml
[times-store]: https://apps.apple.com/gb/app/times-puzzles/id1531296302
[grid]: https://gridgames.app/sudoku
[nikoli]: https://www.nikoli.co.jp/ja/app/
[gh]: https://api.github.com/search/repositories?q=sudoku+in:name,description&sort=stars&order=desc&per_page=40
[wk-7day]: https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/
[wk-persist]: https://webkit.org/blog/14403/updates-to-storage-policy/
[wcag-size]: https://raw.githubusercontent.com/w3c/wcag/main/understanding/22/target-size-minimum.html
[wcag-key]: https://raw.githubusercontent.com/w3c/wcag/main/understanding/21/character-key-shortcuts.html
[mdn-code]: https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code
[mdn-touch]: https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action
