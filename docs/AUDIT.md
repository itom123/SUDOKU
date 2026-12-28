# The design audit

Every page is held against the spacing of Atlassian (https://atlassian.design/foundations/spacing) and the layout of Ant Design (https://ant.design/docs/spec/layout), first by a script, then by a designer's eye.

## What is measured (from the two pages, not from memory)

**Atlassian, spacing.** Base 8. Allowed spaces: 0, 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80. Our tokens (`--ag-space-*`) leave out 6 and 20 and add 96 and 160. Small 0 to 8 inside compact things; medium 12 to 24 inside larger things and between the parts of one thing; large 32 to 80 between the parts of a page. **Similarity:** alike things have one spacing. **Proximity:** what belongs to one act or thought stands close, the rest visibly further (at least one step of the scale, better two). **Order:** scale and white space rank the parts; not everything is equally important. **Rhythm:** even spaces for lists, varied ones for focus. **Optical adjustment:** small corrections by steps of the scale where weight asks for it, each with its reason.

**Ant, layout.** Board 1440. Widths to hold: 1920, 1440, 1366, 1280. Unit 8, even numbers. 24 columns, fixed gutter, fluid columns; blocks are named by the column where they begin and end. In a layout from top to bottom the side margins have a least value, and only then the middle shrinks. One set of common scales, multiples of 8 with a dynamic rhythm. And: "simply applying a permutation" is not the same as "really well designed".

## How

1. A script reads every page at 320, 360, 390, 430, 768, 1024, 1280, 1366, 1440 and 1920, and notes for every visible box: distance to its neighbours, padding, left and right edge, size of type, line height. It lists every distance that is not on the scale, every edge that belongs to no column or axis, every type size that is not one of ours, every pair of alike things with unlike distances. Drawn things (ring, board, figures, tapes) are measured by their outer box.
2. A designer looks at each screen for ten seconds and says what is seen first, second and third, and whether that is what the player needs. Then: is there one axis; are twins twins; does the space say what belongs together; what can go.
3. Faults are cured in the system (tokens, shared parts), not one by one on a page.
4. Before and after stand side by side in `docs/design/audit/`.

## Hard gates

A page that breaks one of these is not finished, whatever else is good about it. Each gate is a script that ends with 1, and all of them run in the browser tests.

| Gate | Rule | How it is measured |
|---|---|---|
| **G1 Centre** | What stands in a control stands in its middle: at most 0.75 px sideways, 1 px in height (words with tails 2.5). Digits alone 1.25 sideways, because a 1 is not symmetrical. Large numbers on the axis: 0.75. A control that the window cuts off, as the hub of a phone, is measured by the part that is seen, sideways. And in every control something is seen. A line that is centred elsewhere, as a question with its answers, stands in the middle by what is seen of it: room that only a finger needs does not count. 0.75 as well | `tools/audit.mjs`: two pictures at four pixels per point, with and without the contents. A long page is looked at to its end. Outside of controls: the boxes of words and signs |
| **G2 Whole** | A drawn thing stays one whole thing at rest and in every frame of its movement: no knob in two colours, no split square, no word cut by anything but the edge of the travelling block | films at 25, 50 and 75 percent of every movement, looked at one by one |
| **G3 Twins** | Alike things have the same size: fields of one choice, both knobs, both twins, buttons of one row. The small words at both sides of a large number have one middle with each other and with it, however many lines each of them has, and are equally far from the axis | measured, difference 0 |
| **G4 Space** | Every distance and padding stands on the scale of this file. An exception is written beside the code with its reason | `tools/audit.mjs`, 0 off the scale |
| **G5 Edges** | On one page at most four vertical lines carry the left and right edges of words and controls, besides the axis; groups under each other share them | `tools/audit.mjs`; six lines from 768 px on; the top marks do not count |
| **G6 Type** | At most six styles of type on a page, all from the roles of tokens.css. The words of a drawing count as well. Outside of drawings every word has one of the two weights, 400 or 600. No word is under 11 px | same |
| **G7 Target** | 44 px for every control outside a grid of cells | same |
| **G8 Line** | Words side by side stand on one line. A large one and a small one may have one middle instead. Two words that are not one writing never run together | `tools/audit.mjs`: words in one strip of the page that miss a line by 0.3 to 2.5 px, or stand closer than a quarter of their size |
| **G9 Cover** | What lies over something covers it whole or not at all: the edge of a notice, of a paper or of an ink field runs through no word, no sign and no board. A word on ink stands within its field, 4 px from both sides, also in a circle. Its room cuts no word off, unless it ends in points. The words of a drawing stand closer to it than to a field that is not theirs | `tools/audit.mjs`: what lies on nine points of each word |

`node tools/audit.mjs [address]` checks G1 and G3 to G9 and ends with 1 when there is a fault. It opens

- **every page** at rest, at six sizes. The page of the days is looked at on three days, today and a first and a second of a month (`/daily@2027-01-01`), because on some days other controls stand there, and other numbers;
- **every sheet**, at the same sizes, and the pause and the finished board as a finger finds them on a phone held upright, at 320 x 568 and 390 x 844;
- **every state** that a page has only after an act, or for somebody who has come far (`tools/audit-states.mjs`): a board under way, the pause, a question, the notes open, the three steps of a hint, a found mistake, a notice, a large board, the finished screen, a closed board, a full ranking of all time and of today, a player's card and the comparison, a day under way, the archive of the days, and the dial, the level and the record of a player with 74 boards. They are opened at the two sizes of the drawings, 390 x 844 and 1440 x 900.

All of it is looked at in three languages, and once more on black paper, in English at 390 x 844. On GitHub each language has a job of its own, which should stay under five minutes; the last line of the output says how long it took. `--pages`, `--sheets`, `--states`, `--sizes`, `--langs` and `--gates` choose a part of it, as in `--pages none --states hint`. `--pictures folder` keeps a picture of everything that was opened, for the eye of the designer.

What may stand outside a gate is written in `tools/audit-exceptions.json` with gate, selector and reason; a reason is a sentence that a designer would accept, not "looks fine". A measure that is a share of the ring (its hub, its number) is such a reason; a forgotten 10 px is not. An exception can be narrower than its gate: `height` frees a control from the height of G1 alone, and `small` a word from the least size of G6 alone.

**What shows only after an act gets a way in `tools/audit-states.mjs`. A new measure gets a test in `e2e/audit.spec.ts`, which shows it the fault that it is there for.**

**Pictures for a report show things at rest** or as a film that says so, never a loose frame.
