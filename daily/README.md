# The boards of the days

One file for each day, `YYYY/YYYY-MM-DD.json`, with twelve boards: one for each rung, from the easiest to the hardest. `docs/DAILY.md` has the rules, `src/data/days.ts` says what each rung asks for, and `src/data/README.md` explains the fields of a board. There are no solutions here, and none may be added: the files go to the browser.

`tools/daily.ts` makes a file from its date and from the days around it, whose figures must not come back, so the same day gives the same file on every machine. That is why `made` holds the number of the recipe and no date. Do not write or repair a file by hand.

```
node tools/daily.ts status                 which days are in stock
node tools/daily.ts ensure --ahead 14      makes the days that are missing; call it again while it ends with 2
node tools/daily.ts check                  proves every file
node tools/daily.ts show 2027-01-10        draws the twelve boards
node tools/daily.ts replace 2027-01-10 5   another board for rung 5
```

The build writes what the server judges with, so nothing else has to be made after `ensure` or `replace`.

**A day that has begun never changes.** It begins at midnight in the time zone UTC+14, that is at 10:00 UTC on the day before. From then on players hold games and results of its boards. A day that has begun without a file stays without one: it is played with the boards of an earlier day, and `sourceOf` in `src/data/days.ts` says which.

`refused.json` lists the boards that somebody has put aside after a look at the picture, with `replace` or before the first release by hand. They never come back, and on their day no board has their figure.
