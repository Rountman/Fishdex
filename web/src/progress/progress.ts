// Pure operations on a progress document. Every function returns a new object.
import { FOSSIL_PIECES, type FossilPiece } from '../data/types';
import { cleanFossils, hasAny, migrate, type FishProgress, type FurnitureProgress, type Progress, type ProgressField } from './schema';

const NONE: FishProgress = { caught: false, caughtGlowing: false };
const NOT_OWNED: FurnitureProgress = { owned: false };

export const fishState = (p: Progress, id: string): FishProgress => p.fish[id] ?? NONE;
export const itemState = (p: Progress, id: string): FurnitureProgress => p.furniture[id] ?? NOT_OWNED;

function withFish(p: Progress, id: string, next: FishProgress, now: Date): Progress {
  const fish = { ...p.fish };
  if (hasAny(next)) fish[id] = next;
  else delete fish[id];
  return { ...p, updatedAt: now.toISOString(), fish };
}

/** Flips one state of one fish. `caughtAt` records the first catch and goes away when uncaught. */
export function toggle(p: Progress, id: string, field: ProgressField, now = new Date()): Progress {
  const cur = fishState(p, id);
  const next: FishProgress = { ...cur, [field]: !cur[field] };
  if (field === 'caught') {
    if (next.caught) next.caughtAt = cur.caughtAt ?? now.toISOString();
    else delete next.caughtAt;
  }
  if (field === 'bred' && !next.bred) delete next.bred;
  if (field === 'unlocked' && !next.unlocked) delete next.unlocked;
  return withFish(p, id, next, now);
}

/** Marks one fossil piece of one fish as found / not found. */
export function toggleFossil(p: Progress, id: string, piece: FossilPiece, now = new Date()): Progress {
  const cur = fishState(p, id);
  const have = new Set(cur.fossils ?? []);
  if (have.has(piece)) have.delete(piece);
  else have.add(piece);
  const next: FishProgress = { ...cur };
  const fossils = cleanFossils([...have]);
  if (fossils.length) next.fossils = fossils;
  else delete next.fossils;
  return withFish(p, id, next, now);
}

/** All five pieces found = the fish is unlocked. */
export const fossilsComplete = (s: FishProgress | undefined) => s?.fossils?.length === FOSSIL_PIECES.length;

/** Restores one fish to an earlier state (undo). */
export const restore = (p: Progress, id: string, prev: FishProgress, now = new Date()): Progress =>
  withFish(p, id, { ...prev }, now);

/**
 * Chovatelé "use the register": `bred` becomes exactly `ids` among `scope` (the backyard fish).
 * Caught / glowing stay as they are.
 */
export function setBred(p: Progress, ids: Iterable<string>, scope: Iterable<string>, now = new Date()): Progress {
  const want = new Set(ids);
  const fish = { ...p.fish };
  for (const id of scope) {
    const cur = fish[id] ?? NONE;
    if (!!cur.bred === want.has(id)) continue;
    const next: FishProgress = { ...cur };
    if (want.has(id)) next.bred = true;
    else delete next.bred;
    if (hasAny(next)) fish[id] = next;
    else delete fish[id];
  }
  return { ...p, updatedAt: now.toISOString(), fish };
}

/** Chovatelé "take from the register": checks the listed catches, never unchecks anything. */
export function addCatches(p: Progress, caught: Iterable<string>, glowing: Iterable<string>, now = new Date()): Progress {
  const fish = { ...p.fish };
  for (const id of caught) if (!fish[id]?.caught) fish[id] = { ...(fish[id] ?? NONE), caught: true, caughtAt: now.toISOString() };
  for (const id of glowing) if (!fish[id]?.caughtGlowing) fish[id] = { ...(fish[id] ?? NONE), caughtGlowing: true };
  return { ...p, updatedAt: now.toISOString(), fish };
}

/** A catch reported by the game bridge: `glowing` checks the glowing state, otherwise "caught". */
export type GameCatch = { id: string; glowing: boolean; at: number };

/**
 * Most do hry: checks what the game reports, never unchecks anything. `caughtAt` = when the game caught it.
 * Returns `p` itself when nothing changes.
 */
export function addGameCatches(p: Progress, catches: Iterable<GameCatch>, now = new Date()): Progress {
  let fish: Progress['fish'] | null = null;
  for (const c of catches) {
    const cur = (fish ?? p.fish)[c.id] ?? NONE;
    if (c.glowing ? cur.caughtGlowing : cur.caught) continue;
    fish ??= { ...p.fish };
    const at = new Date(Number.isFinite(c.at) && c.at > 0 ? c.at : now.getTime()).toISOString();
    fish[c.id] = c.glowing ? { ...cur, caughtGlowing: true } : { ...cur, caught: true, caughtAt: cur.caughtAt ?? at };
  }
  return fish ? { ...p, updatedAt: now.toISOString(), fish } : p;
}

/**
 * What the game's album, backyard pond and Lucky Raft say (fish ids); `bred` only for backyard fish and `unlocked` only for
 * fish with an "Odemčeno" state (the caller knows which).
 */
export type GameSyncIds = { caught: readonly string[]; glowing: readonly string[]; bred: readonly string[]; unlocked?: readonly string[] };

/** Most do hry: checks the album and the pond, never unchecks anything. Returns `p` itself when nothing changes. */
export function addGameSync(p: Progress, sync: GameSyncIds, now = new Date()): Progress {
  let fish: Progress['fish'] | null = null;
  const set = (id: string, field: 'caught' | 'caughtGlowing' | 'bred' | 'unlocked') => {
    const cur = (fish ?? p.fish)[id] ?? NONE;
    if (cur[field]) return;
    fish ??= { ...p.fish };
    fish[id] = { ...cur, [field]: true };
  };
  for (const id of sync.caught) set(id, 'caught');
  for (const id of sync.glowing) set(id, 'caughtGlowing');
  for (const id of sync.bred) set(id, 'bred');
  for (const id of sync.unlocked ?? []) set(id, 'unlocked');
  return fish ? { ...p, updatedAt: now.toISOString(), fish } : p;
}

function withItem(p: Progress, id: string, next: FurnitureProgress, now: Date): Progress {
  const furniture = { ...p.furniture };
  if (next.owned) furniture[id] = next;
  else delete furniture[id];
  return { ...p, updatedAt: now.toISOString(), furniture };
}

/** Flips "owned" of one furniture item; `ownedAt` keeps the first time. */
export function toggleOwned(p: Progress, id: string, now = new Date()): Progress {
  const cur = itemState(p, id);
  return withItem(p, id, cur.owned ? NOT_OWNED : { owned: true, ownedAt: cur.ownedAt ?? now.toISOString() }, now);
}

/** Restores one furniture item to an earlier state (undo). */
export const restoreItem = (p: Progress, id: string, prev: FurnitureProgress, now = new Date()): Progress =>
  withItem(p, id, { ...prev }, now);

const earliest = (a?: string, b?: string) => (!a ? b : !b ? a : Date.parse(a) <= Date.parse(b) ? a : b);

/** Import "Sloučit": keeps everything already checked and adds what the file has. Never unchecks. */
export function merge(current: Progress, incoming: Progress, now = new Date()): Progress {
  const fish: Record<string, FishProgress> = { ...current.fish };
  for (const [id, s] of Object.entries(incoming.fish)) {
    const c = current.fish[id] ?? NONE;
    const m: FishProgress = { caught: c.caught || s.caught, caughtGlowing: c.caughtGlowing || s.caughtGlowing };
    if (c.bred || s.bred) m.bred = true;
    if (c.unlocked || s.unlocked) m.unlocked = true;
    const fossils = cleanFossils([...(c.fossils ?? []), ...(s.fossils ?? [])]);
    if (fossils.length) m.fossils = fossils;
    if (m.caught) {
      const at = earliest(c.caught ? c.caughtAt : undefined, s.caught ? s.caughtAt : undefined);
      if (at) m.caughtAt = at;
    }
    fish[id] = m;
  }
  const furniture: Record<string, FurnitureProgress> = { ...current.furniture };
  for (const [id, s] of Object.entries(incoming.furniture)) {
    const at = earliest(current.furniture[id]?.ownedAt, s.ownedAt);
    furniture[id] = at ? { owned: true, ownedAt: at } : { owned: true };
  }
  return { ...current, updatedAt: now.toISOString(), fish, furniture };
}

/** Import "Nahradit": the file becomes the progress. */
export const replace = (incoming: Progress, now = new Date()): Progress =>
  ({ ...incoming, updatedAt: now.toISOString(), fish: { ...incoming.fish }, furniture: { ...incoming.furniture } });

export type ImportPreview = {
  progress: Progress;
  count: number;
  caught: number;
  caughtGlowing: number;
  bred: number;
  /** Ids the current data does not know; they are kept but not shown. */
  unknown: number;
  /** Owned furniture items, and how many of them the data does not know. */
  owned: number;
  unknownItems: number;
  savedAt: Date | null;
};

export type ImportResult = { ok: true; preview: ImportPreview } | { ok: false; reason: 'json' | 'invalid' | 'future' };

/** Reads a backup file's text and prepares the preview shown before Sloučit / Nahradit. */
export function readImport(text: string, knownIds: ReadonlySet<string>, knownItems: ReadonlySet<string> = new Set()): ImportResult {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, reason: 'json' }; }
  const res = migrate(raw);
  if (!res.ok) return { ok: false, reason: res.reason };
  const entries = Object.entries(res.progress.fish);
  const n = (k: keyof FishProgress) => entries.filter(([, s]) => s[k] === true).length;
  const saved = Date.parse(res.progress.updatedAt);
  return {
    ok: true,
    preview: {
      progress: res.progress,
      count: entries.length,
      caught: n('caught'),
      caughtGlowing: n('caughtGlowing'),
      bred: n('bred'),
      unknown: entries.filter(([id]) => !knownIds.has(id)).length,
      owned: Object.keys(res.progress.furniture).length,
      unknownItems: Object.keys(res.progress.furniture).filter(id => !knownItems.has(id)).length,
      savedAt: saved > 0 ? new Date(saved) : null,
    },
  };
}

export const exportJson = (p: Progress) => JSON.stringify(p, null, 2) + '\n';

/** fishdex-progress-YYYY-MM-DD.json in the user's local date. */
export function exportFileName(now = new Date()) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `fishdex-progress-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

export type Totals = { caught: number; caughtGlowing: number; bred: number; unlocked: number };

/** Counts only fish present in the data (unknown ids stay stored but are not counted). */
export function totals(p: Progress, ids: Iterable<string>): Totals {
  const t: Totals = { caught: 0, caughtGlowing: 0, bred: 0, unlocked: 0 };
  for (const id of ids) {
    const s = p.fish[id];
    if (!s) continue;
    if (s.caught) t.caught++;
    if (s.caughtGlowing) t.caughtGlowing++;
    if (s.bred) t.bred++;
    if (s.unlocked) t.unlocked++;
  }
  return t;
}

/** Owned furniture items present in the data. */
export function ownedCount(p: Progress, ids: Iterable<string>): number {
  let n = 0;
  for (const id of ids) if (p.furniture[id]?.owned) n++;
  return n;
}
