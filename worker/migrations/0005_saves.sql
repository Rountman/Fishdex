-- "Synchronizovat": the player's whole journal and timers, private (never part of the register or of any answer to
-- somebody else). One row per user, only after they click the button; deleted from the web with one click.
-- updated_at (epoch ms) is also the version: a write has to name the version it was based on (src/save.ts).
CREATE TABLE saves (
  discord_id TEXT PRIMARY KEY REFERENCES users (discord_id),
  doc        TEXT NOT NULL,                 -- JSON, shape in src/save.ts
  updated_at INTEGER NOT NULL
);
