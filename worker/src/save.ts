// "Synchronizovat": the private copy of a player's journal. The server only keeps it: merging two devices is up to the
// web app (web/src/sync/), which is why a write must say which version it has seen.
//
// The ids are not checked against the data: the journal keeps fish the data no longer knows, and so does its copy.
import type { Db } from './app';

/** Schema of the journal (SCHEMA_VERSION in web/src/progress/schema.ts). A new one has to be allowed here too. */
export const SAVE_VERSION = 3;
/** Every fish and every piece of furniture with all marks and dates is about 80 kB. */
export const MAX_SAVE = 512 * 1024;
const MAX_ENTRIES = 5000;

export type SavedFish = { caught: boolean; caughtGlowing: boolean; bred?: true; unlocked?: true; fossils?: string[]; caughtAt?: string };
export type SaveDoc = {
  version: typeof SAVE_VERSION;
  fish: Record<string, SavedFish>;
  furniture: Record<string, { owned: true; ownedAt?: string }>;
  /** Timer id → epoch ms of the last collection. */
  timers: Record<string, number>;
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const ID = /^[a-z0-9][\w-]{0,99}$/i;
const PIECES = ['A', 'B', 'C', 'D', 'E'];
const isDate = (v: unknown): v is string => typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));

/**
 * The document rebuilt from known fields only, so nothing else can be parked here; entries without any mark are
 * dropped, as in the journal. null = not a journal at all, or of another version.
 */
export function cleanSave(raw: unknown): SaveDoc | null {
  if (!isRecord(raw) || raw.version !== SAVE_VERSION || !isRecord(raw.fish) || !isRecord(raw.furniture) || !isRecord(raw.timers)) return null;
  const out: SaveDoc = { version: SAVE_VERSION, fish: {}, furniture: {}, timers: {} };
  const lists = [raw.fish, raw.furniture, raw.timers].map(o => Object.entries(o));
  if (lists.some(l => l.length > MAX_ENTRIES)) return null;
  const [fish, furniture, timers] = lists.map(l => l.filter(([id]) => ID.test(id)));
  for (const [id, v] of fish) {
    if (!isRecord(v)) continue;
    const s: SavedFish = { caught: v.caught === true, caughtGlowing: v.caughtGlowing === true };
    if (v.bred === true) s.bred = true;
    if (v.unlocked === true) s.unlocked = true;
    const have = v.fossils;
    const fossils = Array.isArray(have) ? PIECES.filter(p => have.includes(p)) : [];
    if (fossils.length) s.fossils = fossils;
    if (s.caught && isDate(v.caughtAt)) s.caughtAt = v.caughtAt;
    if (s.caught || s.caughtGlowing || s.bred || s.unlocked || s.fossils) out.fish[id] = s;
  }
  for (const [id, v] of furniture) {
    if (isRecord(v) && v.owned === true) out.furniture[id] = isDate(v.ownedAt) ? { owned: true, ownedAt: v.ownedAt } : { owned: true };
  }
  for (const [id, v] of timers) if (typeof v === 'number' && Number.isFinite(v) && v > 0) out.timers[id] = v;
  return out;
}

export type SaveRow = { doc: string; updated_at: number };

export const readSave = (db: Db, user: string) =>
  db.prepare('SELECT doc, updated_at FROM saves WHERE discord_id = ?').bind(user).first<SaveRow>();

/**
 * Writes over version `base` (null = there is none yet) and returns the new version; null = somebody was faster.
 * The condition is part of the statement, so two devices can never both win.
 */
export async function writeSave(db: Db, user: string, base: number | null, doc: SaveDoc, now: number): Promise<number | null> {
  const at = base === null ? now : Math.max(now, base + 1);
  const { meta } = await (base === null
    ? db.prepare('INSERT INTO saves (discord_id, doc, updated_at) VALUES (?, ?, ?) ON CONFLICT (discord_id) DO NOTHING').bind(user, JSON.stringify(doc), at)
    : db.prepare('UPDATE saves SET doc = ?, updated_at = ? WHERE discord_id = ? AND updated_at = ?').bind(JSON.stringify(doc), at, user, base)
  ).run();
  return meta.changes ? at : null;
}

export const deleteSave = (db: Db, user: string) => db.prepare('DELETE FROM saves WHERE discord_id = ?').bind(user).run();
