// Most do hry: the last inventory and catch from the bridge, kept so Trh can still show them while the bridge
// is not running ("stav z 11:03"). Outside the progress export: the game holds the truth, this is only a copy.
import { browserStorage } from '../progress/storage';
import { toInventory, type Inventory } from './bridge';

export const INVENTORY_KEY = 'fishdex:inventory:v1';

/** The fish caught last, as the game logged it (worth = today's price per piece). */
export type LastCatch = { netId: number; glowing: boolean; worth: number | null; at: number };

export type GameSnapshot = { inventory: Inventory | null; last: LastCatch | null };

const toLast = (v: unknown): LastCatch | null => {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (!Number.isInteger(o.netId) || (o.netId as number) <= 0 || typeof o.at !== 'number') return null;
  return { netId: o.netId as number, glowing: o.glowing === true, worth: typeof o.worth === 'number' ? o.worth : null, at: o.at };
};

export function parseSnapshot(raw: string | null | undefined): GameSnapshot {
  if (!raw) return { inventory: null, last: null };
  try {
    const v = JSON.parse(raw) as { version?: unknown; inventory?: unknown; last?: unknown };
    if (v.version !== 1) return { inventory: null, last: null };
    return { inventory: toInventory(v.inventory), last: toLast(v.last) };
  } catch {
    return { inventory: null, last: null };
  }
}

export function loadSnapshot(): GameSnapshot {
  try {
    return parseSnapshot(browserStorage()?.getItem(INVENTORY_KEY));
  } catch {
    return { inventory: null, last: null };
  }
}

export function saveSnapshot(s: GameSnapshot) {
  try {
    browserStorage()?.setItem(INVENTORY_KEY, JSON.stringify({ version: 1, ...s }));
  } catch { /* shown from memory until the page closes */ }
}
