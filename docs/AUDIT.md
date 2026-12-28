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
| **G1 Centre** | What stands in a control stands in its middle: at most 0.75 px sideways, 1 px in height (words with tails 2.5). Digits alone 1.25 sideways, because a 1 is not symmetrical. Large numbers on the axis: 0.75. | `tools/audit.mjs`: two pictures at four pixels per point, with and without the contents |
| **G2 Whole** | A drawn thing stays one whole thing at rest and in every frame of its movement: no knob in two colours, no split square, no word cut by anything but the edge of the travelling block | films at 25, 50 and 75 percent of every movement, looked at one by one |
| **G3 Twins** | Alike things have the same size: fields of one choice, both knobs, both twins, buttons of one row | measured, difference 0 |
| **G4 Space** | Every distance and padding stands on the scale of this file. An exception is written beside the code with its reason | `tools/audit.mjs`, 0 off the scale |
| **G5 Edges** | On one page at most four vertical lines carry the left and right edges of words and controls, besides the axis; groups under each other share them | `tools/audit.mjs`; six lines from 768 px on; the top marks do not count |
| **G6 Type** | At most six styles of type on a page, all from the roles of tokens.css | same |
| **G7 Target** | 44 px for every control outside a grid of cells | same |

`node tools/audit.mjs [address]` checks G1 and G3 to G7 on thirteen pages, six sizes and three languages, with every sheet, and with the pause and the finished board of a phone held upright. It ends with 1 when there is a fault. The page of the days is looked at on three days, today and a first and a second of a month (`/daily@2027-01-01`), because on some days other controls stand there, and other numbers. What may stand outside a gate is written in `tools/audit-exceptions.json` with gate, selector and reason; a reason is a sentence that a designer would accept, not "looks fine". A measure that is a share of the ring (its hub, its number) is such a reason; a forgotten 10 px is not.

**Pictures for a report show things at rest** or as a film that says so, never a loose frame.
