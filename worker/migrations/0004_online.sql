-- Players online on fishao.net (GET /online), one row per hour (cron), kept for good: ~9 000 small rows a year.
-- A failed hour is a row too, with players NULL and the reason, so a gap in the statistics explains itself.
CREATE TABLE online (
  at      INTEGER PRIMARY KEY,              -- the hour the cron ran for, epoch milliseconds
  players INTEGER,
  error   TEXT,
  CHECK ((players IS NULL) <> (error IS NULL))
);
