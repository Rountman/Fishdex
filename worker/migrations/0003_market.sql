-- Fish Market prices from fishao.net/wiki/market (cron, hourly). One row per distinct set of prices:
-- seen_at = first fetch with these prices, checked_at = last fetch that still returned them.
-- prices = {"<fishao.net id>": [price, shiny, change %], ...}. Rows older than 90 days are deleted.
CREATE TABLE market (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seen_at INTEGER NOT NULL,
  checked_at INTEGER NOT NULL,
  prices TEXT NOT NULL
);
CREATE INDEX market_seen ON market (seen_at);
