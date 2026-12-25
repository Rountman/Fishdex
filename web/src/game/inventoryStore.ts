// Most do hry: the last inventory and catch from the bridge, kept so Trh can still show them while the bridge
// is not running ("stav z 11:03"). Outside the progress export: the game holds the truth, this is only a copy.
import { browserStorage } from '../progress/storage';
import { toInventory, type Inventory } from './bridge';

export const INVENTORY_KEY = 'fishdex:inventory:v1';

/** The fish caught last, as the game logged it (worth = today's price per piece). */
export type LastCatch = { netId: number; glowing: boolean; worth: number | null; at: number };

/**
 * Album, pond and Lucky Raft fish (fishao.net ids) already written into the journal: only what the game adds later is
 * written again. `raft` = Lucky Raft fish unlocked.
 */
export type Applied = { caught: number[]; glowing: number[]; pond: number[]; raft: number[] };
export const NO_APPLIED: Applied = { caught: [], glowing: [], pond: [], raft: [] };

export type GameSnapshot = { inventory: Inventory | null; last: LastCatch | null; applied: Applied };
const EMPTY: GameSnapshot = { inventory: null, last: null, applied: NO_APPLIED };

const ints = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is number => Number.isInteger(x) && x > 0) : []);
const toApplied = (v: unknown): Applied => {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return { caught: ints(o.caught), glowing: ints(o.glowing), pond: ints(o.pond), raft: ints(o.raft) };
};

const toLast = (v: unknown): LastCatch | null => {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (!Number.isInteger(o.netId) || (o.netId as number) <= 0 || typeof o.at !== 'number') return null;
  return { netId: o.netId as number, glowing: o.glowing === true, worth: typeof o.worth === 'number' ? o.worth : null, at: o.at };
};

export function parseSnapshot(raw: string | null | undefined): GameSnapshot {
  if (!raw) return EMPTY;
  try {
    const v = JSON.parse(raw) as { version?: unknown; inventory?: unknown; last?: unknown; applied?: unknown };
    if (v.version !== 1) return EMPTY;
    return { inventory: toInventory(v.inventory), last: toLast(v.last), applied: toApplied(v.applied) };
  } catch {
    return EMPTY;
  }
}

export function loadSnapshot(): GameSnapshot {
  try {
    return parseSnapshot(browserStorage()?.getItem(INVENTORY_KEY));
  } catch {
    return EMPTY;
  }
}

/** What the game's album, pond and Lucky Raft add to what was already written (fishao.net ids). */
export function newFromGame(
  applied: Applied, album: { caught: number[]; glowing: number[] } | null, pond: number[] | null, raft: number[] | null = null,
): Applied {
  const fresh = (have: number[], now: number[] | null | undefined) => {
    const seen = new Set(have);
    return (now ?? []).filter(id => !seen.has(id));
  };
  return {
    caught: fresh(applied.caught, album?.caught), glowing: fresh(applied.glowing, album?.glowing),
    pond: fresh(applied.pond, pond), raft: fresh(applied.raft, raft),
  };
}

export const withApplied = (applied: Applied, add: Applied): Applied => ({
  caught: [...applied.caught, ...add.caught], glowing: [...applied.glowing, ...add.glowing], pond: [...applied.pond, ...add.pond],
  raft: [...applied.raft, ...add.raft],
});

export function saveSnapshot(s: GameSnapshot) {
  try {
    browserStorage()?.setItem(INVENTORY_KEY, JSON.stringify({ version: 1, ...s }));
  } catch { /* shown from memory until the page closes */ }
}
