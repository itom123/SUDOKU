# 08. Feel, progression, sound, teaching and honest retention

Research date: 27 December 2026 (Europe/London).

**How to read this.** A line with a URL is a fact I read on that page. **PROPOSAL** is my design. **CHECKED** means I ran code on it. Section 17 lists what I could not verify. WebSearch was down all session (expired key), so every source was fetched directly by address.

---

## 1. The design in twelve lines

1. **The campaign map is itself a Sudoku.** 12 levels x 12 stages = 144 cells = one 12x12 board. Each solved stage prints one symbol. The finished map is a valid board: the 145th puzzle.
2. **Every symbol has a tone.** 15 symbols = three octaves of a five-note scale, 220.00 to 1567.98 Hz. No two tones of the scale are a semitone apart. The only semitone in the game is the sound of a clash.
3. **A finished board plays its own middle row**, in pairs from both edges to the centre axis. A finished level plays its own line of the map.
4. **Praise follows the rule, never the hidden solution.** A row sweeps when it holds all symbols once, right or wrong. Otherwise the animation leaks the answer.
5. **Clean** = the game told you nothing: no hint, no check. One mark, drawn as an inverted cell. No stars, points or coins.
6. All 12 stages of an open level can be played in any order. **8 of 12 opens the next level.** One board solved without help (the gate) opens any level at once.
7. Each level has four acts of three stages: SHOW, BUILD, TURN, PROVE. The TURN is the mirror form of the level's first technique.
8. One lesson per technique, four small boards, at most 60 words. Hints use the same three sentences: WHERE, WHAT, THEREFORE.
9. First run: a board with three gaps. 30 words in total, and the player has already seen a finished board.
10. Daily puzzle with an open archive. **No streak, no countdown.** "Days played" can only grow.
11. The share text is the order in which the nine boxes closed: a 3x3 square of 1 to 9, the same form as the Lo Shu. No spoiler, no link, help always declared.
12. Sound is off until the player asks. Vibration is off by default and exists only on Chromium phones.

---

## 2. What the sources show

| Source | Finding | Consequence here |
|---|---|---|
| Juiciness study, N = 3018, four versions of one game | No feedback and extreme feedback both gave significantly less play time than medium and high. https://doi.org/10.1016/j.entcom.2020.100359 (abstract read at https://api.openalex.org/works?search=effects%20of%20juiciness%20in%20an%20action%20RPG) | Feedback on every event, but short. No confetti. |
| Self-determination studies of games | Autonomy and competence each predicted enjoyment and the wish to play again. In study 1 (n = 89) only competence predicted who actually kept playing. https://selfdeterminationtheory.org/SDT/documents/2006_RyanRigbyPrzybylski_MandE.pdf | Teaching is the retention system. Free choice of stage is the second one. |
| Streak research, seven studies | An intact logged streak becomes "a meaningful goal in and of itself"; a broken one lowers engagement, more so if people blame themselves. https://academic.oup.com/jcr/article-abstract/49/6/1095/6623414 | No streak at all. |
| Wordle | Wardle names endless play, push notifications and sign-up requests, then: "I enjoy doing the opposite of all those things." He removed the link from the share text; after that, people "were sharing for themselves". https://slate.com/culture/2022/01/wordle-game-creator-wardle-twitter-scores-strategy-stats.html | Share text without a link. |
| Wordle, the grid | A player, Elizabeth S in New Zealand, invented the emoji grid; Wardle built it in. He calls it a "visual component that tells a story". Same source | The share text must tell the story of a solve without a spoiler. |
| SpaceChem (Zachtronics) | Histograms replaced global leaderboards, which are "a fantastic incentive for cheating" and tell most players only "that you suck". Three measures that pull against each other. https://www.gamedeveloper.com/design/postmortem-zachtronics-industries-i-spacechem-i- | No leaderboard. Three plain numbers per solve: time, notes, changes. |
| SpaceChem, teaching | "Most players follow the instructions without recognizing the purpose of what they're doing." Same source | Every lesson ends with a near miss the player must reject. |
| Threes | "We want players to do three things: Listen + Do + See." "I've seen too many people sort of half learn the rules." https://asherv.com/threes/threemails/ | One sentence, one action, one visible result. |
| Good Sudoku | Each difficulty names the techniques it needs; techniques can be practised alone and are tracked. https://www.playgoodsudoku.com/ Its hints infer what you know from your digits and notes. A 2020 reviewer said the practice answer passed too fast to study. https://apps.apple.com/us/app/good-sudoku-by-zach-gage/id1489118195 | Name the technique. Lessons never advance by themselves. |
| Simon Tatham's Solo | "Each level requires a mode of reasoning which was not necessary in the previous one." https://manpages.debian.org/testing/sgt-puzzles/sgt-solo.6.en.html | The definition of a level in this game. |
| Mario's Picross | Mistakes cost 2, 4, then 8 minutes of a 30 minute clock. The menu shows your time and whether you used the hint. One reviewer noted that the hint prompt always defaults to yes. https://en.wikipedia.org/wiki/Mario%27s_Picross | Keep the honest record in the menu. Drop the penalty and the preset yes. |
| Picross S | All aids can be switched off one by one. https://www.nintendolife.com/reviews/switch-eshop/picross_s Small puzzles slowly fill one large picture. https://en.wikipedia.org/wiki/Picross_S | The map is our large picture. |
| The Witness | Ideas arrive one at a time without text; a player stuck in one region can go to another; Blow says explaining at once "kills epiphany". https://en.wikipedia.org/wiki/The_Witness_(2016_video_game) | Any order inside a level. The secret of the map is never explained before the end. |
| Monument Valley | Ten levels, one mechanic each, about 90 minutes; made so that most players could finish. https://en.wikipedia.org/wiki/Monument_Valley_(video_game) | One idea per level, and no dead end. |
| Super Mario 3D Land | Learn it, use it in a harder case, meet a twist, show mastery. https://www.gamedeveloper.com/design/the-structure-of-fun-learning-from-i-super-mario-3d-land-i-s-director | The four acts. |
| Worked examples | Solved examples help beginners; fading the steps works; the benefit shrinks or reverses for experts. https://en.wikipedia.org/wiki/Worked-example_effect | Lessons fade from shown to found, and can always be skipped. |

---

## 3. Six rules of feedback (PROPOSAL)

1. **The digit is instant.** It prints in the same frame as the input. 0.1 s is the limit for "instantaneous" (https://www.nngroup.com/articles/response-times-3-important-limits/).
2. **Animation never blocks input.** The only exception is the finished board, and any key or tap skips it. Nielsen Norman Group finds 100 to 400 ms right for most interface motion and calls 500 ms "a real drag" (https://www.nngroup.com/articles/animation-duration/).
3. **Inversion is the one effect.** Ink becomes paper and back. No scaling, bouncing, shaking, blur or particles.
4. **One event, one sound.** Only the highest event sounds: board, then all of one digit, then row/column/box, then digit. Row, column and box may sound together.
5. **Nothing is said by colour, sound or touch alone.** A clash has a colour, a mark and a sentence.
6. **Feedback states a fact, not a verdict.** "All nine are here", not "correct".

---

## 4. The feedback table (PROPOSAL)

Times use the AG_> tokens: 70, 110, 150, 240, 400, 700 ms, curve `cubic-bezier(0.2, 0, 0.38, 0.9)` (report 09; the curve is IBM Carbon's productive standard easing, https://raw.githubusercontent.com/carbon-design-system/carbon/main/packages/motion/src/tokens.ts).

`tone(n)` is the pitch of symbol n in section 6. A/D = attack/decay in ms.

| Event | Picture | Total ms | Sound | Vibration |
|---|---|---|---|---|
| Select a cell | 2 px frame jumps, no tween | 0 | none | none |
| Digit in | Digit at 0 ms. Cell inverted for 70, fades back in 110 | 180 | tone(n), A 2, D 90 | `10` |
| Note in or out | Appears or vanishes, no inversion | 0 | tone(n) at 35% gain, A 2, D 35 | none |
| Erase | Vanishes | 0 | tone(n) at 50% gain gliding to half its pitch, A 2, D 60 | none |
| Undo, redo | The cell changes, frame moves to it | 0 | none | none |
| Row complete | Inversion runs from the new digit to both ends | 420 | 659.26 Hz at 90 ms, 880.00 at 180 (rises) | `[10,40,10]` |
| Column complete | Same, up and down | 420 | 880.00 at 90, 659.26 at 180 (falls) | `[10,40,10]` |
| Box complete | Same, outward by distance | 420 | 440.00 and 659.26 together at 90 | `[10,40,10]` |
| All N copies of a digit placed | All copies invert together for 240, fade 110. The pad key drops to 29% ink and is struck through | 350 | tone(n) three times at 0, 80, 160; D 50, 50, 320 | `[10,30,10,30,10]` |
| Clash (same symbol twice in a unit) | New digit in signal ink with a 2 px underline; the older copy gets a 2 px signal frame; the status line names the unit | 110 | 392.00 + 415.30 Hz together, gain 0.07 each, A 2, D 140 | `[30,40,30]` |
| Check finds wrong digits | Each wrong digit gets the clash mark at once | 110 | clash sound once, however many | `[30,40,30]` |
| Hint stage opens | Frames appear, sentence prints | 150 | none | none |
| Board finished | Section 5.2 | 2,020 to 2,500 | section 5.2 | `[20,60,20,60,40]` |
| Level finished | Its line of the map inverts step by step | 1,440 + chord | its 12 tones, 120 ms apart, then the chord | `[20,60,20,60,20,60,60]` |

**Mistake policy**

- A **clash** breaks a rule anyone can see. It is shown at once and does not cost the clean mark. It can be switched off.
- A digit that is **wrong but does not clash** is never revealed by itself. The player may press CHECK. That costs the clean mark.
- No mistake counter, no limit, no time penalty.
- A full board with no repeat is always the solution, because each puzzle has exactly one. So "finished" needs no hidden answer, and a full wrong board always shows a clash. Text: "The board is full, but some digits repeat."
- Filling in basic notes automatically only applies the rule. It keeps the clean mark; the result card then shows `NOTES AUTO`.

---

## 5. Motion

### 5.1 The sweep

`delay(cell) = 240 * d / dMax` ms, where `d` is the distance in cells from the new digit and `dMax` the largest distance in that unit. Each cell is inverted for 70 ms and fades back in 110. The total is 420 ms on every board size. A cell that belongs to two sweeps inverts once, at the earlier time. For boxes use Chebyshev distance.

### 5.2 The finished board

| Start (9x9) | What happens |
|---|---|
| 0 | The last digit gives its normal answer (180 ms). The clock stops. |
| 180 | Silence and stillness, 240 ms. |
| 420 | The middle row plays in pairs from the edges inwards: columns 1+9, 2+8, 3+7, 4+6, 5. 120 ms per step. Each pair inverts and sounds both tones (D 320). |
| 1,020 | The board inverts from the centre outwards, ring by ring, 40 ms per ring. The chord 220.00 + 329.63 + 440.00 Hz starts (gain 0.09 each, A 20, D 1,400). |
| 1,220 | Held inverted, 400 ms. |
| 1,620 | Returns to paper in 400 ms. The result card fades in below in 240 ms. It never covers the board. |
| 2,020 | Done. |

Totals: 9x9 and 10x10 2,020 ms, 12x12 2,180 ms, 15x15 2,500 ms (CHECKED). Formula: `180 + 240 + 120*ceil(N/2) + 40*ceil(N/2) + 800`.

Even boards have no middle row. Take the left cell from row N/2 and the right cell from row N/2 + 1, so the picture stays symmetric around the centre point.

The chord is a fifth and an octave with no third, so it is neither cheerful nor sad.

### 5.3 Flash safety

WCAG 2.3.1 allows at most three flashes in one second. A flash is a pair of opposing luminance changes of 10% or more. The area limit is 25% of a 10 degree field, about 21,824 px at 1024x768 (https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html; the page also gives 87,296 px in one place, so use the smaller figure).

A black and white inversion always counts as a flash. Therefore:

- The finished board flashes once.
- **At most 3 sweeps may start in any 1,000 ms.** Further completions in that second only sound. This matters at the end of a board, when a fast player closes several units per second.

### 5.4 Reduced motion

With `prefers-reduced-motion: reduce`: keep the single-cell inversion (a colour change is not motion, https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html). Replace sweeps by a 2 px frame around the unit for 400 ms. Drop the rings and all noise. The result card appears at once. Sound is unchanged. Also offer the same switch in the settings.

---

## 6. Sound: no files, all synthesised (PROPOSAL)

### 6.1 Why five notes

A pentatonic scale of this kind has no semitones. Orff removed the other bars from classroom xylophones because children then cannot make "any real harmonic mistakes" (https://en.wikipedia.org/wiki/Pentatonic_scale). Our players choose the order of the digits, so any order must sound right. CHECKED: no pair in our 15 tones forms a semitone, major seventh or tritone in any octave.

The clash is 392.00 + 415.30 Hz. The two beat 23.3 times per second, inside the range heard as roughness, which starts at about 20 per second (https://en.wikipedia.org/wiki/Consonance_and_dissonance).

### 6.2 Tone table (A minor pentatonic, A4 = 440 Hz)

| Symbol | Note | Hz | Gain | | Symbol | Note | Hz | Gain | | Symbol | Note | Hz | Gain |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | A3 | 220.00 | 0.160 | | 6 | A4 | 440.00 | 0.113 | | B | A5 | 880.00 | 0.080 |
| 2 | C4 | 261.63 | 0.147 | | 7 | C5 | 523.25 | 0.104 | | C | C6 | 1046.50 | 0.073 |
| 3 | D4 | 293.66 | 0.138 | | 8 | D5 | 587.33 | 0.098 | | D | D6 | 1174.66 | 0.069 |
| 4 | E4 | 329.63 | 0.131 | | 9 | E5 | 659.26 | 0.092 | | E | E6 | 1318.51 | 0.065 |
| 5 | G4 | 392.00 | 0.120 | | A | G5 | 783.99 | 0.085 | | F | G6 | 1567.98 | 0.060 |

Frequencies agree with https://en.wikipedia.org/wiki/Piano_key_frequencies. A true coincidence worth keeping: on the letter boards the symbols C, D and E sound the notes C, D and E.

Triangle wave, not sine: its odd harmonics help the low tones carry on small speakers. Gain is `0.16 * sqrt(220 / f)`, a rough balance to be tuned by ear.

### 6.3 Code

```js
// sound.js: every sound of the game, no files
const DEG = [0, 3, 5, 7, 10];                         // A C D E G
export const hz = n => 220 * 2 ** ((DEG[(n - 1) % 5] + 12 * Math.floor((n - 1) / 5)) / 12);  // n = 1..15
const level = f => 0.16 * Math.sqrt(220 / f);         // high tones are played softer
let ctx, out;

export async function wake() {                        // call from the click that turns sound on
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    out = ctx.createGain(); out.gain.value = 0.8; out.connect(ctx.destination);
  }
  if (ctx.state !== 'running') await ctx.resume();
}

function voice(f, { at = 0, attack = 2, decay = 90, gain = level(f), to = 0 } = {}) {  // times in ms
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + at / 1000, peak = t + attack / 1000, end = peak + decay / 1000;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'triangle';
  o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, end);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, peak);         // 2 ms: no click
  g.gain.exponentialRampToValueAtTime(0.0001, end);   // must never be 0
  o.connect(g); g.connect(out); o.start(t); o.stop(end + 0.01);
}

export const sound = {
  digit: n => voice(hz(n)),
  note: n => voice(hz(n), { decay: 35, gain: level(hz(n)) * 0.35 }),
  erase: n => voice(hz(n), { decay: 60, gain: level(hz(n)) * 0.5, to: hz(n) / 2 }),
  row() { voice(659.26, { at: 90, decay: 160 }); voice(880, { at: 180, decay: 260 }); },
  column() { voice(880, { at: 90, decay: 160 }); voice(659.26, { at: 180, decay: 260 }); },
  box() { voice(440, { at: 90, decay: 260 }); voice(659.26, { at: 90, decay: 260 }); },
  allOf(n) { [0, 80, 160].forEach((at, i) => voice(hz(n), { at, decay: i < 2 ? 50 : 320 })); },
  clash() { voice(392, { decay: 140, gain: 0.07 }); voice(415.3, { decay: 140, gain: 0.07 }); },
  chord(at = 0) { [220, 329.63, 440].forEach(f => voice(f, { at, attack: 20, decay: 1400, gain: 0.09 })); },
  line(steps, at = 0) {                               // steps: [[1, 9], [2, 8], ... [5]]
    steps.forEach((s, k) => s.forEach(n => voice(hz(n), { at: at + k * 120, decay: 320 })));
    this.chord(at + steps.length * 120);
  },
};
```

Facts behind it: a context must be created or resumed inside a user gesture (https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices). An exponential ramp to 0 throws an error (https://developer.mozilla.org/en-US/docs/Web/API/AudioParam/exponentialRampToValueAtTime). CHECKED: the loudest moment of the finish sequence peaks at 0.25 of full scale before the 0.8 master gain, over 160 random rows, so no limiter is needed.

### 6.4 When sound starts

Off at first. After the first finished board the card shows `HEAR THIS BOARD`. The press plays the finish sequence once, then asks "Keep sound on?" with YES and NO of equal size. Chrome's own advice is to wait for an interaction so that sound does not surprise people (https://developer.chrome.com/blog/autoplay). One volume, one switch, key S. No music: the board is the instrument.

---

## 7. Vibration (PROPOSAL)

- Support: Chrome, Edge, Opera and Samsung Internet. Never in Safari on any device. Firefox dropped it at version 129. (https://raw.githubusercontent.com/Fyrd/caniuse/main/features-json/vibration.json)
- Android says a good key click lasts 10 to 20 ms, that the motor may ring 20 to 50 ms longer, that one-shot vibrations are best avoided for this, and: "Given the choice of buzzy haptics or no haptics for touch feedback, choose no haptics." (https://developer.android.com/develop/ui/views/haptics/haptics-principles) The web API offers only one-shot vibrations.
- So: **off by default**. Show the setting only if `'vibrate' in navigator && matchMedia('(pointer: coarse)').matches`.
- A new pattern replaces the running one, and a touch on the page is needed first (https://developer.mozilla.org/en-US/docs/Web/API/Navigator/vibrate). Send only the pattern of the highest event.

---

## 8. ASCII and noise vocabulary (PROPOSAL)

**Hard limit, CHECKED in the font file.** The AG_> Latin subset of JetBrains Mono holds 229 characters. It has **no** box-drawing characters, **no** block elements, no square and no left arrow. It has printable ASCII, `·`, `×`, `±`, `¦` and the up and down arrows. So draw with ASCII, or with CSS 1 px rules. Anything else falls back to another font and breaks the grid. The advance width is 600 of 1000 units: at 14 px one column is 8.4 px.

| Glyph | Meaning |
|---|---|
| `·` | open stage |
| `_` | stage in progress (the cursor of AG_>, blinking 530 ms on, 530 off, still under reduced motion) |
| `7` | solved: its symbol, ink on paper |
| inverted `7`, or `[7]` in plain text | solved clean |
| `#` | one unit of a bar |
| `-` | no data |
| `/` | separator in titles: `LEVEL 04 / STAGE 07` |
| `>` | you are here |

**Noise.** Titles may resolve out of noise. The set is `# / \ | _ > < + = : .` and **never contains a digit, a letter A to F or x**, because those are symbols of the board. Rules:

- Only for the name of a level when it opens, the word above a finished board, and the daily date. **Never on the board, a number, a button or a sentence.**
- 400 ms in total, a new glyph every 35 ms, the centre settles first and the edges last.
- English titles only. Chinese and Korean characters are twice as wide as the noise, so there the characters simply appear from the centre outwards.
- The real text sits in a visually hidden sibling; the moving copy is `aria-hidden`.

```js
const NOISE = '#/\\|_><+=:.';
export function resolveTitle(el, text, ms = 400) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = text; return; }
  const mid = (text.length - 1) / 2, t0 = performance.now();
  const frame = t => {
    const p = (t - t0) / ms;
    if (p >= 1) { el.textContent = text; return; }
    let s = '';
    for (let i = 0; i < text.length; i++) {
      const open = Math.abs(i - mid) / (mid || 1) * 0.6;          // centre 0, edges 0.6
      s += text[i] === ' ' || p >= open + 0.4 ? text[i]
         : p < open ? ' ' : NOISE[(i * 7 + Math.floor(t / 35)) % NOISE.length];
    }
    el.textContent = s; requestAnimationFrame(frame);
  };
  frame(t0);
}
```

---

## 9. The campaign (PROPOSAL)

### 9.1 The map

Columns are levels, rows are stages. Boxes are 3 stages x 4 levels, the same form as the boards of level 11. CHECKED by code: all 36 rows, columns and boxes hold 1 to C once, and **every cell and its opposite add up to 13**, the property of "associative" magic squares. Level 1 stage 1 prints `1`; level 12 stage 12 prints `C`.

```
LEVEL     1 2 3 4   5 6 7 8   9 A B C
        +---------+---------+---------+
STAGE 01| 1 C 8 5 | 9 6 B 7 | 4 2 A 3 |
STAGE 02| 4 9 2 B | C 1 3 A | 6 8 5 7 |
STAGE 03| 3 7 6 A | 4 5 2 8 | C 1 9 B |
        +---------+---------+---------+
STAGE 04| 8 A 4 6 | B 7 1 5 | 9 3 C 2 |
STAGE 05| 7 5 3 C | 2 8 9 6 | A 4 B 1 |
STAGE 06| 9 B 1 2 | A 3 4 C | 5 6 7 8 |
        +---------+---------+---------+
STAGE 07| 5 6 7 8 | 1 9 A 3 | B C 2 4 |
STAGE 08| C 2 9 3 | 7 4 5 B | 1 A 8 6 |
STAGE 09| B 1 A 4 | 8 C 6 2 | 7 9 3 5 |
        +---------+---------+---------+
STAGE 10| 2 4 C 1 | 5 B 8 9 | 3 7 6 A |
STAGE 11| 6 8 5 7 | 3 A C 1 | 2 B 4 9 |
STAGE 12| A 3 B 9 | 6 2 7 4 | 8 5 1 C |
        +---------+---------+---------+

as data: 1C8596B742A3 492BC13A6857 376A4528C19B 8A46B71593C2 753C2896A4B1 9B12A34C5678 567819A3BC24 C293745B1A86 B1A48C627935 24C15B89376A 68573AC12B49 A3B96274851C
```

- A stage prints its symbol when it is solved, inverted if clean.
- Completed rows, columns and boxes of the map give 36 small milestones from the game's own rule: 12 levels, 12 "all levels at stage n", 12 boxes. They use the normal sweep. No badges are needed.
- **Say nothing about the map being a Sudoku.** Some players will notice. The certificate tells the rest.
- At 375 px width with 16 px margins one map cell is 28.6 px. Give each cell the full square as its target.
- Spoken label of a cell: "Level 4, stage 7, solved without help, 12 minutes 48 seconds".

### 9.2 Four acts in every level

| Stages | Act | Content |
|---|---|---|
| 1 to 3 | SHOW | The level's new technique, needed once, in a clear place. Lesson offered at stage 1. |
| 4 to 6 | BUILD | Needed once or twice, mixed with everything before. |
| 7 to 9 | TURN | Its mirror form (naked pair becomes hidden pair). Second lesson offered at stage 7. |
| 10 to 12 | PROVE | Both forms, no lesson. Stage 12 is the hardest board of the level and the gate to the next. |

### 9.3 Opening rules

- Level 1 is open. Inside an open level all 12 stages are playable in any order.
- **8 solved stages open the next level.** Four boards can be left for later, so one bad board never stops anyone. The shortest way to open level 12 is 88 solved stages.
- **The gate.** A closed level shows one board: stage 12 of the level before. Solve it without help and that level and all below it open. It also counts as that stage. No time limit, any number of tries.
- **Settings: `OPEN ALL LEVELS`.** No warning and no cost. There is nobody to cheat, and a player who lost their data needs it.
- Closed text: "Level 08 is closed. Solve 8 stages of level 07, or solve this one board without help."

### 9.4 Marks

Two states only: **solved** and **clean**. Clean = no hint and no check in this solve. Marks can rise and never fall.

**Play again gives a fresh copy.** Rename the digits, swap rows inside a band, columns inside a stack, whole bands and whole stacks, or turn the board by 180 degrees. The logic is identical, so the rating holds, but memory does not help. (90 degree turns only on 9x9: the boxes of the larger boards are not square.) So 144 boards give fair replays without end.

### 9.5 A fair record of time

- The clock starts when the board has printed. It stops when the tab is hidden, when a menu or a lesson opens, and on pause. The board is covered while it is stopped.
- It is **hidden during play by default** and shown on the result card. One setting shows it.
- The **first solve** is recorded once and never overwritten. Replays keep a separate best time.
- You are compared only with yourself, on the same level.
- The card shows three numbers that pull against each other, with no total and no judgement: **TIME, NOTES, CHANGES** (digits overwritten or erased). Fewer notes usually cost time; speed usually costs changes.

---

## 10. Closing a stage, a level, the campaign (PROPOSAL)

### 10.1 Result card, under the board

```
                       LEVEL 04 / STAGE 07
                              CLEAN

              TIME 12:48    NOTES 61    CHANGES 2

THIS BOARD                         YOUR TIMES, LEVEL 04
SINGLE    ################ 41      01 #######        6:41
POINTING  ###               6      02 #########      8:55
TRIPLE    ##                3      05 ###########   10:30
                                   07 ############# 12:48 <

               [ NEXT STAGE ]    [ BACK TO MAP ]
```

- Left: the steps the solver needed, counted at build time. It is data about the board, and it is true for everybody.
- Right: one bar per solved stage of this level. Twelve values need no bins.
- Two buttons of equal size. Nothing starts by itself. With help: `2 HINTS, 1 CHECK` in place of `CLEAN`.

### 10.2 A level

At the 12th solved stage:

1. The level's column of the map inverts from top to bottom while its 12 symbols sound, 120 ms apart. **Every level has its own tune**, 12 different tones, given by the map. Level 1 is `1 4 3 8 7 9 5 C B 2 6 A`.
2. The chord. The name of the level resolves out of noise.
3. The chapter of history belonging to the level opens in full, up to 120 words with its source. It can be read again from the map at any time. Before that, each solved stage has shown one sentence of it.
4. The next level's name, or, if all 144 are solved, the end.

Total about 3 s before the text. One key skips it.

### 10.3 The campaign

1. The map plays complete, two levels at a time: level 1 downwards with level 12 upwards, then 2 with 11, up to 6 with 7. Because opposite cells add up to 13, **each pair of symbols adds up to 13**. Six duets of 1.44 s = 8.64 s, then the chord.
2. The line: "The map was the 145th puzzle. It is solved too."
3. The certificate.

### 10.4 The certificate

One A4 page in portrait, black only, 80 columns of 14 px type: 672 px of the 680 px that remain between 15 mm margins (CHECKED).

```
+------------------------------------------------------------------------------+
|                                                                              |
|                                     AG_>                                     |
|                                 S U D O K U                                  |
|                                                                              |
|                     12 LEVELS / 144 STAGES / ALL SOLVED                      |
|                                                                              |
|                       ________________________________                       |
|                                     NAME                                     |
|                                                                              |
|                  [1][C][8][5]   [9][6] B [7]   [4][2][A][3]                  |
|                  [4][9][2][B]   [C][1][3][A]    6 [8][5][7]                  |
|                  [3][7][6] A    [4][5][2][8]   [C][1][9][B]                  |
|                                                                              |
|                  [8][A][4][6]   [B][7][1][5]   [9][3][C] 2                   |
|                  [7][5][3][C]   [2][8][9][6]   [A] 4 [B][1]                  |
|                  [9] B [1][2]   [A][3][4][C]   [5][6][7][8]                  |
|                                                                              |
|                  [5][6][7][8]    1 [9][A][3]   [B][C][2][4]                  |
|                  [C][2][9][3]   [7][4][5][B]    1 [A][8][6]                  |
|                  [B][1][A][4]   [8] C [6][2]   [7][9][3][5]                  |
|                                                                              |
|                  [2][4][C][1]   [5][B][8][9]   [3][7] 6 [A]                  |
|                  [6][8][5][7]   [3][A][C] 1    [2][B][4][9]                  |
|                  [A][3] B [9]   [6][2][7][4]   [8][5] 1 [C]                  |
|                                                                              |
|                   SOLVED 144      CLEAN 131      HINTS 21                    |
|              FIRST BOARD 2026-12-27      LAST BOARD 2027-03-14               |
|                                                                              |
|               THE MAP WAS THE 145TH PUZZLE. IT IS SOLVED TOO.                |
|                                                                              |
|                   4F7K 2M9Q 1TZ8 B3XN 6R0H WC5J 8D2V Y7PA                    |
|                   G1E4 S9KT 3QM6 ZB0F 7X5R NH2C J8VW 4DPY                    |
|                                                                              |
|            This sheet proves only that every board was finished.             |
|                                                                              |
+------------------------------------------------------------------------------+
```

- The name is typed by the player, stored only on the device, and may be left empty.
- `[7]` is clean, `7` is solved with help. Brackets survive any printer. Inverted cells may not: browsers may drop backgrounds in print, and `print-color-adjust: exact` is only a request (https://developer.mozilla.org/en-US/docs/Web/CSS/print-color-adjust).
- `@media print { body > *:not(.certificate) { display: none } }` and `@page { size: A4 portrait; margin: 15mm }` (https://developer.mozilla.org/en-US/docs/Web/CSS/@page).
- One level gives a smaller sheet with its column and its chapter text.

---

## 11. Daily puzzle and share text (PROPOSAL)

**Daily**

- One 9x9 board per calendar day, the same for everyone, chosen by the player's local date.
- Harder through the week: Monday level 1, Tuesday 2, up to Sunday level 7. Good Sudoku's dailies also rise through the week (https://apps.apple.com/us/app/good-sudoku-by-zach-gage/id1489118195).
- Ship the boards as data: two years = 731 x 81 = 59,211 characters before compression (CHECKED). Afterwards reuse them as fresh copies (9.4).
- **Every past day stays open, for ever, at no cost.** Nothing is lost by missing a day. This departs from Wordle on purpose: Wardle credits scarcity for part of its appeal (https://en.wikipedia.org/wiki/Wordle). One new board a day keeps the shared moment; an open archive removes the pressure.
- `DAYS PLAYED 23`. It only grows. No streak, no countdown to the next board, no reminder.

**Share text.** Plain text to the clipboard, or `navigator.share({ text })` from the click (https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share).

```
AG_> SUDOKU / DAILY 2026-12-27
SUN / LEVEL 7 / CLEAN / 12:48

4 7 2
1 3 8
9 5 6

the order my boxes closed
```

- The square shows when each box was finished, 1 = first. One digit belongs to one box, so two boxes never close together and the square always holds 1 to 9 once. It tells the story of the solve and gives away no digit.
- It has the form of the Lo Shu, the oldest number square: 4 9 2 / 3 5 7 / 8 1 6, every line 15 (https://en.wikipedia.org/wiki/Luoshu_Square). If a player's order ever is a magic square, add the line `THIS ORDER IS THE LO SHU`. 8 of 362,880 orders are (CHECKED), 1 in 45,360 if all were equally likely.
- Larger boards use the shape of their boxes: 10x10 gives 5 rows of 2, 12x12 gives 4 of 3, 15x15 gives 5 of 3, with symbols up to F.
- **Honest by construction.** Help is always written: `2 HINTS, 1 CHECK`. A replay says `AGAIN`. If the clock is switched off, no time appears. The text cannot be edited inside the game.
- **No link by default**, following Wardle. An `ADD LINK` switch next to the copy button, off.
- No emoji. A screen reader reads nine digits. A separate site exists only to turn Wordle's squares into words (https://wa11y.co/).

---

## 12. Teaching (PROPOSAL)

### 12.1 A lesson: four boards, at most 60 words, 60 to 90 seconds

| Step | The player | Rule |
|---|---|---|
| SEE | reads one sentence; the pattern is framed | Goes on only when the player presses a key |
| TRY | removes or places what follows; the pattern is still framed | A wrong tap answers with the reason, never with "wrong" |
| FIND | finds the pattern on a new board, no frame | WHERE is available |
| TWIST | sees a near miss and answers `IT WORKS` or `IT DOES NOT` | One sentence says why |

Example of a TWIST for X-Wing: "Row 6 has a third place for the 7. The pattern breaks."

Offer: a line above the stage, not a dialog: `NEW: X-WING    [ LESSON ]  [ PLAY ]`. Equal buttons, asked once. All lessons are always open in the index TECHNIQUES. No reward.

The index shows one honest figure per technique: "Boards that need it, solved clean: 4". The build knows which boards need which technique, so nothing has to be guessed about the player.

### 12.2 Hint stages

One press per stage. No timer and no automatic next step.

| Stage | Shows |
|---|---|
| 0, only if needed | "One digit on the board is already wrong." `[ SHOW IT ]` A hint on a wrong board would mislead. |
| 1 WHERE | Frames the unit or cells. |
| 2 WHAT | Frames the pattern, shows the notes involved, names the technique. |
| 3 THEREFORE | Marks what follows. The player does it, or presses `DO IT`. |

- Always choose the first technique of the campaign order that works on the **present** board with the player's own notes.
- Before the first hint of a stage, one line: "A hint or a check removes the clean mark from this stage." `[ HINT ]  [ NOT NOW ]`. Not repeated in the same stage.
- No waiting time, no limit, no price.

### 12.3 One table for lessons and hints

`{u}` row 4, column 7 or box 2. `{c}` a cell. `{d} {e} {g}` symbols. `{a} {b} {h}` numbers of lines. The order follows the usual one (https://www.sudokuwiki.org/Strategy_Families, https://hodoku.sourceforge.net/en/techniques.php) and must be matched with the report on techniques.

| Stage | Technique | WHERE | WHAT | THEREFORE |
|---|---|---|---|---|
| 01.01 | Hidden single | Look for {d} in {u}. | Only one cell can take it. | So {c} is {d}. |
| 01.07 | Naked single | Look at {c}. | Every other digit is ruled out here. | So {c} is {d}. |
| 02.01 | Pointing | Look for {d} in {box}. | Every place for it lies in {line}. | So {line} has no {d} outside this box. |
| 02.07 | Claiming | Look for {d} in {line}. | Every place for it lies in {box}. | So {box} has no {d} outside this line. |
| 03.01 | Naked pair | Look at {u}. | Two cells hold only {d} and {e}. | No other cell in {u} takes {d} or {e}. |
| 03.07 | Hidden pair | Look for {d} and {e} in {u}. | Both fit only in the same two cells. | Those two cells take nothing else. |
| 04.01 | Naked triple | Look at {u}. | Three cells have only {d}, {e}, {g} between them. | No other cell in {u} takes these three. |
| 04.07 | Hidden triple | Look for {d}, {e}, {g} in {u}. | All three fit only in the same three cells. | Those three cells take nothing else. |
| 05.01 | X-Wing, rows | Look for {d} in rows {a} and {b}. | In both it fits only in the same two columns. | No other cell in those columns takes {d}. |
| 05.07 | X-Wing, columns | Look for {d} in columns {a} and {b}. | In both it fits only in the same two rows. | No other cell in those rows takes {d}. |
| 06.01 | Skyscraper | Look for {d} in rows {a} and {b}. | Each has two places. One of each shares a column. | One free end is {d}. A cell that sees both is not. |
| 06.07 | Two-string kite | Look for {d} in row {a} and column {b}. | Each has two places. One of each shares a box. | One far end is {d}. A cell that sees both is not. |
| 07.01 | XY-Wing | Look at {c}: {d} or {e}. | It sees a cell with {d} {g} and a cell with {e} {g}. | One of those is {g}. A cell that sees both is not. |
| 07.07 | XYZ-Wing | Look at {c}: {d}, {e} or {g}. | It sees a cell with {d} {g} and a cell with {e} {g}. | One of the three is {g}. A cell that sees all is not. |
| 08.01 | Swordfish | Look for {d} in rows {a}, {b}, {h}. | In all three it fits only in the same three columns. | No other cell in those columns takes {d}. |
| 08.07 | Unique rectangle | Look at these four cells in two boxes. | Three hold only {d} and {e}. A fourth would allow two solutions. | So the fourth is neither {d} nor {e}. |
| 09.01 | X-Chain | Follow {d} along this chain. | If the first cell is not {d}, the last one is. | One end is {d}. A cell that sees both is not. |
| 09.07 | XY-Chain | Start at {c}. Every cell here holds two digits. | If {c} is not {d}, the last cell is {d}. | One end is {d}. A cell that sees both is not. |
| 10.01 | The wide box | Look at one box. | It is 2 rows high and 5 columns wide. | The symbols are 1 to A. |
| 11.01 | Twelve | Look at one box. | It is 3 rows high and 4 columns wide. | The symbols are 1 to C. |
| 11.07 | Naked quad | Look at {u}. | Four cells have only four symbols between them. | No other cell in {u} takes these four. |
| 12.01 | Fifteen | Look at one box. | It is 3 rows high and 5 columns wide. | The symbols are 1 to F. |

**On the large boards, size is the difficulty.** Cells: 100, 144, 225. Suggested ceiling: level 10 uses the techniques of levels 1 to 5, level 11 of 1 to 6 plus quads, level 12 of 1 to 7. Chains on 225 cells would mean notes too small to read and boards that last for hours.

---

## 13. The first 30 seconds (PROPOSAL)

No dialog, no tour, no language question (take the browser's language, with a switch in the header). The page opens on a real 9x9 board with **three gaps**: r2c8, r5c5, r8c2. They lie symmetrically around the centre, and in three different rows, columns and boxes.

| Step | Line above the board | The player |
|---|---|---|
| 1 | "This row needs one more digit." Row 2 framed, cell selected | enters a digit; the row sweeps |
| 2 | "So does this column." Column 5 framed | the column sweeps |
| 3 | "And this box." Box 7 framed | the finish sequence runs, silent |
| 4 | "Every row, every column and every box holds 1 to 9 once. That is the whole game." | `[ START ]` `[ HEAR THIS BOARD ]` |

- 30 words in all. In 20 seconds or so the player has used the pad, seen the three units, and seen a board end.
- From the first frame a second button stands under the board: `I KNOW SUDOKU`. It leads to the map.
- A wrong digit answers with the reason: "Not 4. This row already has a 4." It is the same clash as in the game.
- Notes, hint, undo and check are explained by one line each, the first time their button is pressed. Never in advance.

---

## 14. Exact texts in three languages

Chinese and Korean are my drafts. **Have a native speaker read them.** Suggested words: level = 卷 / 장 (a scroll, a chapter), stage = 题 / 번 (a problem), clean = 独立完成 / 자력.

| English | 简体中文 | 한국어 |
|---|---|---|
| This row needs one more digit. | 这一行还缺一个数字。 | 이 가로줄에 숫자 하나가 비어 있습니다. |
| So does this column. | 这一列也是。 | 이 세로줄도 그렇습니다. |
| And this box. | 这一宫也是。 | 이 상자도 그렇습니다. |
| Every row, every column and every box holds 1 to 9 once. | 每一行、每一列、每一宫，1 到 9 各出现一次。 | 모든 가로줄, 세로줄, 상자에 1부터 9까지 한 번씩 들어갑니다. |
| That is the whole game. | 规则只有这些。 | 규칙은 이것뿐입니다. |
| START | 开始 | 시작 |
| I KNOW SUDOKU | 我会玩数独 | 할 줄 압니다 |
| {d} is already in this row. | 这一行已经有 {d}。 | 이 가로줄에 이미 {d}{이/가} 있습니다. |
| The board is full, but some digits repeat. | 盘面已填满，但有数字重复。 | 판은 다 찼지만 겹치는 숫자가 있습니다. |
| One digit on the board is already wrong. | 盘面上已有一个数字填错。 | 이미 잘못 넣은 숫자가 하나 있습니다. |
| A hint or a check removes the clean mark from this stage. | 使用提示或检查后，本题不再计为"独立完成"。 | 힌트나 확인을 쓰면 이 문제에는 '자력' 표시가 붙지 않습니다. |
| HINT / NOT NOW | 提示 / 先不用 | 힌트 / 나중에 |
| WHERE / WHAT / THEREFORE | 看哪里 / 看什么 / 所以 | 어디를 / 무엇을 / 그러므로 |
| CLEAN | 独立完成 | 자력 |
| Level 05 is open. | 第五卷已开启。 | 5장이 열렸습니다. |
| Level 08 is closed. Solve 8 stages of level 07, or solve this one board without help. | 第八卷未开启。解完第七卷中的 8 题，或独立解出这一题。 | 8장은 닫혀 있습니다. 7장에서 8문제를 풀거나, 이 한 문제를 도움 없이 푸십시오. |
| HEAR THIS BOARD | 听这一盘 | 이 판 듣기 |
| Keep sound on? YES / NO | 保持声音开启？ 是 / 否 | 소리를 계속 켤까요? 예 / 아니요 |
| DAYS PLAYED 23 | 已玩 23 天 | 플레이한 날 23일 |
| the order my boxes closed | 九宫完成的顺序 | 상자를 완성한 순서 |
| The map was the 145th puzzle. It is solved too. | 这张地图是第 145 题。它也已解开。 | 지도는 145번째 문제였습니다. 그것도 풀렸습니다. |
| This sheet proves only that every board was finished. | 此纸只证明一件事：每一盘都已解完。 | 이 종이는 모든 판을 끝냈다는 것만 증명합니다. |
| Saved in this browser only. Keep this code to move it. | 进度只保存在这个浏览器中。保存此码即可转移。 | 진행 상황은 이 브라우저에만 저장됩니다. 옮기려면 이 코드를 보관하십시오. |

**Korean particles after a symbol.** They depend on how the symbol is read. 이, 을, 은 after 1, 3, 6, 7, 8. 가, 를, 는 after 2, 4, 5, 9 and A to F. Put this in one helper, or every hint will contain mistakes.

---

## 15. Honest retention

**What brings people back (PROPOSAL)**

1. They get better, and can see it: the technique index, the first times per level.
2. The map: a large thing slowly becoming complete.
3. The history: a sentence per stage, a chapter per level.
4. One new board each day, without debt.
5. Every stop is a good stop. Every input is saved at once, and the board reopens exactly as it was.
6. A board worth sending to one friend.

**What to leave out**

| Leave out | Why |
|---|---|
| Streaks, streak repair, daily rewards | A broken streak lowers engagement (https://academic.oup.com/jcr/article-abstract/49/6/1095/6623414). "Addictive design" is a listed deceptive pattern (https://www.deceptive.design/types). |
| Countdown to the next daily, limited events | Fake urgency, fake scarcity (same list). |
| Push messages, e-mail capture, rating requests, "share to continue" | Nagging, forced action (same list). |
| "Are you sure? You will lose your progress" and "No, I don't want to improve" | Confirmshaming (same list). It would also be false: everything is saved. |
| Hints or sound switched on in advance | Preselection (same list). |
| Lives, three mistakes and out, hint limits, time penalties | Mistakes are how the techniques are learned. |
| Global leaderboard, "you beat 87% of players" | An incentive to cheat (SpaceChem). Without a server the percentage would be invented. |
| Coins, points, stars, badges | A second game on top of the first. The map already counts. |
| Confetti, mascot, praise words | Extreme feedback reduced play time. "Amazing!" is a verdict, not a fact. |
| Background music | The board is the instrument. |
| Automatic start of the next stage | It removes the stopping point. |
| Noise effects on the board | Players must be able to trust every character there. |

---

## 16. Storage and acceptance tests

**Progress can vanish in Safari.** WebKit deletes all script-writable storage of a site, IndexedDB and localStorage included, after seven days of Safari use without interaction with the site. Web apps on the home screen have their own counter (https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/). A player who comes back after a holiday may find an empty map. So:

- Call `navigator.storage.persist()` after the first solved stage. The browser may refuse (https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist).
- **A save code.** 144 stages x 2 bits = 288 bits = 58 characters of base32. With 1 for the version, 2 for a checksum and 3 spare: **64 characters, 16 groups of 4**. Short enough to type from the printed certificate. Offer it on the map, and once as a quiet line after stages 1, 12 and 36.
- A full export (times, notes, dates) as a JSON file.

**Tests**

1. A digit appears in the frame after the key press, also during a sweep.
2. A row filled with all symbols but against the solution still sweeps. No event differs between right and wrong digits unless CHECK was pressed.
3. Entering ten digits in one second starts at most 3 sweeps.
4. With reduced motion no element moves; the game remains complete.
5. With sound off no `AudioContext` is created.
6. No `navigator.vibrate` call before the setting is on.
7. The noise set shares no character with `123456789ABCDEF`.
8. The map passes the game's own validator, and opposite cells add up to 13.
9. A fresh copy gets the same rating from the solver as its original.
10. A shared text after one hint contains `1 HINT`.
11. The save code restores all 144 states; one changed character is refused.
12. The certificate prints on one A4 page with "background graphics" switched off, and clean cells remain visible.
13. Five people who never played finish the first run without questions. Measure the time; the target is under 30 s.

**Order of work if time is short.** Must: sections 3 to 5, mistake policy, opening rules, marks, hint stages, first run, save code. Then: sound, map as Sudoku, result card, lessons, daily, share text. Last: noise, certificate, vibration.

---

## 17. Not verified

- WebSearch failed for the whole session (expired key). nytimes.com, theguardian.com, theverge.com and bbc.co.uk could not be fetched; Wardle's words come from Slate and Wikipedia. I did not find a transcript of his 2022 conference talk.
- The juiciness and streak studies were read as abstracts only.
- sudoku.coach has a teaching campaign that should be studied in a real browser; the page I got was empty before scripts ran.
- Whether `persist()` lifts Safari's seven-day rule today. The WebKit post is from 2020.
- That small speakers lose the tones near 220 Hz, and the gain formula. Test on a phone and tune by ear.
- How the vibration patterns feel on real phones.
- The times for lessons (60 to 90 s) and the first run (under 30 s) are estimates.
- The usual three-step order of hints in tutoring research (point, teach, answer): I found no page that confirms it. The hint stages here rest on the task and on my judgement.
- Chinese and Korean texts and the Korean particle rule are from my own knowledge, without a source.
- The levels in 12.3 are a suggestion. The report on techniques and the generator decide what can really be produced.

## 18. Sources

https://doi.org/10.1016/j.entcom.2020.100359 ·
https://selfdeterminationtheory.org/SDT/documents/2006_RyanRigbyPrzybylski_MandE.pdf ·
https://academic.oup.com/jcr/article-abstract/49/6/1095/6623414 ·
https://slate.com/culture/2022/01/wordle-game-creator-wardle-twitter-scores-strategy-stats.html ·
https://en.wikipedia.org/wiki/Wordle ·
https://www.gamedeveloper.com/design/postmortem-zachtronics-industries-i-spacechem-i- ·
https://www.gamedeveloper.com/design/the-structure-of-fun-learning-from-i-super-mario-3d-land-i-s-director ·
https://asherv.com/threes/threemails/ ·
https://www.playgoodsudoku.com/ ·
https://apps.apple.com/us/app/good-sudoku-by-zach-gage/id1489118195 ·
https://manpages.debian.org/testing/sgt-puzzles/sgt-solo.6.en.html ·
https://en.wikipedia.org/wiki/Mario%27s_Picross ·
https://en.wikipedia.org/wiki/Picross_S ·
https://www.nintendolife.com/reviews/switch-eshop/picross_s ·
https://en.wikipedia.org/wiki/The_Witness_(2016_video_game) ·
https://en.wikipedia.org/wiki/Monument_Valley_(video_game) ·
https://en.wikipedia.org/wiki/Worked-example_effect ·
https://en.wikipedia.org/wiki/Pentatonic_scale ·
https://en.wikipedia.org/wiki/Piano_key_frequencies ·
https://en.wikipedia.org/wiki/Consonance_and_dissonance ·
https://en.wikipedia.org/wiki/Luoshu_Square ·
https://www.nngroup.com/articles/response-times-3-important-limits/ ·
https://www.nngroup.com/articles/animation-duration/ ·
https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html ·
https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html ·
https://developer.android.com/develop/ui/views/haptics/haptics-principles ·
https://raw.githubusercontent.com/Fyrd/caniuse/main/features-json/vibration.json ·
https://developer.mozilla.org/en-US/docs/Web/API/Navigator/vibrate ·
https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share ·
https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices ·
https://developer.mozilla.org/en-US/docs/Web/API/AudioParam/exponentialRampToValueAtTime ·
https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist ·
https://developer.mozilla.org/en-US/docs/Web/CSS/@page ·
https://developer.mozilla.org/en-US/docs/Web/CSS/print-color-adjust ·
https://developer.chrome.com/blog/autoplay ·
https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/ ·
https://raw.githubusercontent.com/carbon-design-system/carbon/main/packages/motion/src/tokens.ts ·
https://www.deceptive.design/types ·
https://wa11y.co/ ·
https://www.sudokuwiki.org/Strategy_Families ·
https://hodoku.sourceforge.net/en/techniques.php
