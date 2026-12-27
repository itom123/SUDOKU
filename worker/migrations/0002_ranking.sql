-- The ranking: every run that counted, and for each player what these runs come to. All times are ms since 1970.

-- Whether the others see a player, and under which name. Most players have no row here: they are shown with their display name.
CREATE TABLE faces (
  player_id TEXT PRIMARY KEY REFERENCES players (id) ON DELETE CASCADE,
  shown     INTEGER NOT NULL,
  name      TEXT                         -- null: the display name
) STRICT, WITHOUT ROWID;

CREATE TABLE runs (
  id          TEXT PRIMARY KEY,          -- made by the browser, so that a run which is sent twice counts once
  player_id   TEXT NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  stage       TEXT NOT NULL,
  place       INTEGER NOT NULL,          -- the board as a number: 1 to 144 in the campaign; of a day 1000 for each day from the first one on, and the rung on top
  nth         INTEGER NOT NULL,          -- the player's first run on this board, the second, and so on
  at          INTEGER NOT NULL,          -- when it arrived, by our own clock
  elapsed     INTEGER NOT NULL,
  slips       INTEGER NOT NULL,
  clean       INTEGER NOT NULL,          -- no slip and no hint
  mode        INTEGER NOT NULL,          -- 0 strict, 1 classic, 2 guided
  tempo       REAL NOT NULL,             -- par / time, par for the part that hints have not filled
  effort      REAL NOT NULL,             -- the board: its work, the tier of its hardest technique, the length of a row, the cells to fill. For the
  tier        INTEGER NOT NULL,          -- skill of the player, and for the calibration of par (tools/daily.ts measure), so that neither needs the files
  size        INTEGER NOT NULL,          -- of the boards
  empty       INTEGER NOT NULL,
  score       INTEGER NOT NULL,
  parts       TEXT NOT NULL,             -- the factors of the score, as JSON
  mark        TEXT NOT NULL,             -- the place in three digits and the sign that stands there on the tape
  trace       TEXT,                      -- boards of a day: the course of the run as JSON, without cells and digits; null when the day was over
  best        INTEGER NOT NULL,          -- what was answered: whether it was the best on its board (of a day: the first of all, in time), and the rank before and after
  rank_before INTEGER,
  rank_after  INTEGER,
  rank_of     INTEGER                    -- no rank was answered: 0 because the player was not shown, null because the day was over
) STRICT;
CREATE INDEX runs_of_player ON runs (player_id, place, nth);
-- The sums read only the runs that can count: of all time those that were the best of their board when they came, of a week its
-- own; and the skill reads the last ones. So a run costs the same after years, and also when somebody sends one board again and again.
CREATE INDEX runs_best ON runs (player_id, place) WHERE best = 1;
CREATE INDEX runs_by_time ON runs (player_id, at);

-- One row for each player and ranking: "all", "w-" with the Monday of a week, "d-" with a day, whichever of its boards was played. It
-- is worked out anew from the runs with every run, in the same transaction. A player who is not shown has no rows here, and so is in
-- no ranking at all.
CREATE TABLE standings (
  player_id TEXT NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  span      TEXT NOT NULL,
  score     INTEGER NOT NULL,
  slips     INTEGER NOT NULL,
  elapsed   INTEGER NOT NULL,
  reached   INTEGER NOT NULL,            -- when the last of the runs that count arrived
  boards    INTEGER NOT NULL,
  clean     INTEGER NOT NULL,
  tempo     REAL NOT NULL,
  modes     TEXT NOT NULL,               -- the runs of each mode, as JSON
  marks     TEXT NOT NULL,               -- the marks of all runs that count, one after the other
  trace     TEXT,
  rung      INTEGER,                     -- of a day: which of its boards
  PRIMARY KEY (player_id, span)
) STRICT, WITHOUT ROWID;

-- The order of a ranking: the higher score, then fewer slips, then less time, then who was there first. The index, this view
-- and the list of rows in worker/src/ranking.ts all follow it.
CREATE INDEX standings_in_order ON standings (span, score DESC, slips, elapsed, reached, player_id);
CREATE VIEW ranks AS
  SELECT mine.player_id, mine.span,
    (SELECT count(*) FROM standings WHERE span = mine.span) AS total,
    (SELECT 1 + count(*) FROM standings other WHERE other.span = mine.span AND other.score >= mine.score
      AND (other.score > mine.score OR (other.slips, other.elapsed, other.reached, other.player_id) < (mine.slips, mine.elapsed, mine.reached, mine.player_id))) AS rank
  FROM standings mine;
