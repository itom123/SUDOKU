-- Players, their sessions, finished boards and boards in progress. All times are ms since 1970.

CREATE TABLE players (
  id           TEXT PRIMARY KEY,         -- our own, and a new one when an erased player comes back
  library_id   TEXT NOT NULL UNIQUE,     -- the account at the library
  username     TEXT NOT NULL,
  display_name TEXT NOT NULL,
  cursor       INTEGER NOT NULL DEFAULT 0,  -- up by one with every request that changes something
  settings     TEXT,
  settings_at  INTEGER NOT NULL DEFAULT 0,
  settings_rev INTEGER NOT NULL DEFAULT 0,
  offer_day    INTEGER NOT NULL DEFAULT 0,  -- the last of his days on which he was told which rung fits him, counted from 1970. It stays for the whole of that day,
  offer_from   INTEGER NOT NULL DEFAULT 0,  -- and it stands since this one, because he has not played in between
  offer_rung   INTEGER NOT NULL DEFAULT 1,  -- the rung
  offer_was    INTEGER NOT NULL DEFAULT 1   -- the rung of the last day on which he had played before that
) STRICT, WITHOUT ROWID;

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,           -- SHA-256, the token itself is only in the player's cookie
  player_id  TEXT NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  opened_at  INTEGER NOT NULL,
  renewed_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX sessions_of_player ON sessions (player_id);
CREATE INDEX sessions_by_expiry ON sessions (expires_at);

-- In both tables `rev` is the cursor value of the request that last changed the row.
CREATE TABLE records (
  player_id TEXT NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  stage     TEXT NOT NULL,
  first     INTEGER NOT NULL,
  best      INTEGER NOT NULL,
  clean     INTEGER NOT NULL,
  plays     INTEGER NOT NULL,
  hints     INTEGER,                     -- the fewest with which it was ever finished; null when nobody knows
  rev       INTEGER NOT NULL,
  PRIMARY KEY (player_id, stage)
) STRICT, WITHOUT ROWID;
CREATE INDEX records_by_rev ON records (player_id, rev);

CREATE TABLE games (
  player_id TEXT NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  stage     TEXT NOT NULL,
  state     TEXT,                        -- null: finished or cleared
  elapsed   INTEGER NOT NULL,
  at        INTEGER NOT NULL,
  rev       INTEGER NOT NULL,
  PRIMARY KEY (player_id, stage)
) STRICT;
CREATE INDEX games_by_rev ON games (player_id, rev);
