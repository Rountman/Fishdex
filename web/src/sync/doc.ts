// "Synchronizovat": what is kept on the server and how two versions of it are put together. Pure logic.
//
// Every mark (caught, glowing, bred, unlocked, one fossil piece, one piece of furniture) is a yes/no, so with the last
// version both sides agreed on (`base`) there is never a conflict to ask about: whoever differs from it made the change,
// and when both do, they made the same one. Without a base (the first sync of a browser) the two are added up and
// nothing gets unchecked.
import { FOSSIL_PIECES } from '../data/types';
import { hasAny, migrate, SCHEMA_VERSION, type FishProgress, type FurnitureProgress, type Progress } from '../progress/schema';
import { TIMERS, type TimerState } from '../timers/timers';

/** The journal and the timers, without the settings (language, theme, zone stay with the device). */
export type SyncDoc = { fish: Progress['fish']; furniture: Progress['furniture']; timers: TimerState };
export const EMPTY_DOC: SyncDoc = { fish: {}, furniture: {}, timers: {} };

export const docOf = (p: Progress, timers: TimerState): SyncDoc => ({ fish: p.fish, furniture: p.furniture, timers });

/** What goes to PUT /me/save (worker/src/save.ts checks the same shape). */
export const toWire = (d: SyncDoc) => ({ version: SCHEMA_VERSION, ...d });

/** The server's (or this browser's remembered) document, upgraded to today's schema. `future` = saved by a newer web. */
export function parseDoc(raw: unknown): { ok: true; doc: SyncDoc } | { ok: false; reason: 'invalid' | 'future' } {
  const res = migrate(raw);
  if (!res.ok) return { ok: false, reason: res.reason };
  const saved = (raw as { timers?: unknown }).timers;
  const timers: TimerState = {};
  for (const { id } of TIMERS) {
    const at = (saved as Record<string, unknown> | undefined)?.[id];
    if (typeof at === 'number' && Number.isFinite(at) && at > 0) timers[id] = at;
  }
  return { ok: true, doc: { fish: res.progress.fish, furniture: res.progress.furniture, timers } };
}

const NO_FISH: FishProgress = { caught: false, caughtGlowing: false };
const NO_ITEM: FurnitureProgress = { owned: false };
const MARKS = ['caught', 'caughtGlowing', 'bred', 'unlocked'] as const;
const keys = (...docs: Record<string, unknown>[]) => new Set(docs.flatMap(d => Object.keys(d)));

const sameFish = (a: FishProgress = NO_FISH, b: FishProgress = NO_FISH) => a === b
  || (MARKS.every(k => !!a[k] === !!b[k]) && a.caughtAt === b.caughtAt && (a.fossils ?? []).join() === (b.fossils ?? []).join());
const sameItem = (a: FurnitureProgress = NO_ITEM, b: FurnitureProgress = NO_ITEM) => a === b || (a.owned === b.owned && a.ownedAt === b.ownedAt);

export const sameDoc = (a: SyncDoc, b: SyncDoc): boolean =>
  (a.fish === b.fish || [...keys(a.fish, b.fish)].every(id => sameFish(a.fish[id], b.fish[id])))
  && (a.furniture === b.furniture || [...keys(a.furniture, b.furniture)].every(id => sameItem(a.furniture[id], b.furniture[id])))
  && TIMERS.every(({ id }) => a.timers[id] === b.timers[id]);

/** The side that moved away from the base; `both` settles it when both did. */
const pick = <T>(base: T, mine: T, theirs: T, both: (a: T, b: T) => T): T =>
  (mine === base ? theirs : theirs === base ? mine : both(mine, theirs));
const flag = (base = false, mine = false, theirs = false) => pick(base, mine, theirs, a => a);
/** Dates of the first catch: the earlier one. */
const earlier = (a?: string, b?: string) => (!a ? b : !b ? a : Date.parse(a) <= Date.parse(b) ? a : b);
/** Timers: the last time the reward was collected. */
const later = (a?: number, b?: number) => (a === undefined ? b : b === undefined ? a : Math.max(a, b));

function mergeFish(base = NO_FISH, mine = NO_FISH, theirs = NO_FISH): FishProgress {
  const out: FishProgress = { caught: flag(base.caught, mine.caught, theirs.caught), caughtGlowing: flag(base.caughtGlowing, mine.caughtGlowing, theirs.caughtGlowing) };
  if (flag(base.bred, mine.bred, theirs.bred)) out.bred = true;
  if (flag(base.unlocked, mine.unlocked, theirs.unlocked)) out.unlocked = true;
  const fossils = FOSSIL_PIECES.filter(p => flag(base.fossils?.includes(p), mine.fossils?.includes(p), theirs.fossils?.includes(p)));
  if (fossils.length) out.fossils = fossils;
  const at = out.caught ? pick(base.caughtAt, mine.caughtAt, theirs.caughtAt, earlier) : undefined;
  if (at) out.caughtAt = at;
  return out;
}

function mergeItem(base = NO_ITEM, mine = NO_ITEM, theirs = NO_ITEM): FurnitureProgress {
  if (!flag(base.owned, mine.owned, theirs.owned)) return NO_ITEM;
  const at = pick(base.ownedAt, mine.ownedAt, theirs.ownedAt, earlier);
  return at ? { owned: true, ownedAt: at } : { owned: true };
}

/** Three-way merge. `base` = the last version both sides had, EMPTY_DOC when there is none. */
export function merge3(base: SyncDoc, mine: SyncDoc, theirs: SyncDoc): SyncDoc {
  const out: SyncDoc = { fish: {}, furniture: {}, timers: mergeTimers(base.timers, mine.timers, theirs.timers) };
  for (const id of keys(mine.fish, theirs.fish)) {
    const s = mergeFish(base.fish[id], mine.fish[id], theirs.fish[id]);
    if (hasAny(s)) out.fish[id] = s;
  }
  for (const id of keys(mine.furniture, theirs.furniture)) {
    const s = mergeItem(base.furniture[id], mine.furniture[id], theirs.furniture[id]);
    if (s.owned) out.furniture[id] = s;
  }
  return out;
}

export function mergeTimers(base: TimerState, mine: TimerState, theirs: TimerState): TimerState {
  const out: TimerState = {};
  for (const { id } of TIMERS) {
    const at = pick(base[id], mine[id], theirs[id], later);
    if (at !== undefined) out[id] = at;
  }
  return out;
}

/** The server's changes put into this browser's journal; the very same object when there is nothing new. */
export function mergeProgress(p: Progress, base: SyncDoc, theirs: SyncDoc, now = new Date()): Progress {
  const mine: SyncDoc = { ...docOf(p, {}) };
  const { fish, furniture } = merge3({ ...base, timers: {} }, mine, { ...theirs, timers: {} });
  return sameDoc(mine, { fish, furniture, timers: {} }) ? p : { ...p, updatedAt: now.toISOString(), fish, furniture };
}

/** What the "save found on the server" box says about a journal. */
export function docCounts(d: SyncDoc) {
  const fish = Object.values(d.fish);
  const n = (k: typeof MARKS[number]) => fish.filter(s => s[k]).length;
  return {
    caught: n('caught'), glowing: n('caughtGlowing'), bred: n('bred'), unlocked: n('unlocked'),
    fossils: fish.reduce((sum, s) => sum + (s.fossils?.length ?? 0), 0), owned: Object.keys(d.furniture).length,
  };
}
export type DocCounts = ReturnType<typeof docCounts>;
