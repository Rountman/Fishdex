// Trh › "Můj inventář": what the player holds in the game (from the bridge) and what the game pays for it today.
// Colour as everywhere in Trh: the game's price against the trading price (green = selling on the market pays).
// Words: the price against the fish's normal value (the market moves it between 80 and 130 % every day).
import type { Fish } from '../data/types';
import type { Inventory } from '../game/bridge';
import { MARKET_HIGH, SHINY } from './estimate';
import { tradeOf } from './trade';

/** The normal value of a fish is 1.5× its base price; `Fish.price.max` is 1.95× (see estimate.ts). */
const NORMAL = 1.5;

export type Mood = 'high' | 'normal' | 'low';

export type InvRow = {
  fish: Fish;
  glowing: boolean;
  count: number;
  /** What the game pays per piece today; null when the log did not say. */
  worth: number | null;
  /** count × worth (0 without a price). */
  total: number;
  /** Today's price in % of the fish's normal value; null without a price or an estimate. */
  pct: number | null;
  mood: Mood | null;
  /** The trading price for this piece (glowing = 3×); null with the trading price off or no estimate. */
  trade: number | null;
  /** Selling on the market pays (price ≥ trading price); null when there is nothing to compare. */
  good: boolean | null;
};

/** What the game pays for a fish on an ordinary day, from our estimate. */
export const normalValue = (f: Pick<Fish, 'price'>, glowing: boolean) =>
  f.price ? (f.price.max / MARKET_HIGH) * NORMAL * (glowing ? SHINY : 1) : null;

export const moodOf = (pct: number): Mood => (pct >= 110 ? 'high' : pct <= 90 ? 'low' : 'normal');

/**
 * The inventory as rows, the biggest sum first. Fish we do not have in the data are left out.
 * `tradePct` null = the trading price is off: no colour.
 */
export function inventoryRows(inv: Inventory | null, fishByNet: ReadonlyMap<number, Fish>, tradePct: number | null): InvRow[] {
  if (!inv) return [];
  const rows: InvRow[] = [];
  for (const it of inv.items) {
    const fish = fishByNet.get(it.netId);
    if (!fish) continue;
    const normal = normalValue(fish, it.glowing);
    const pct = it.worth !== null && normal ? Math.round((it.worth / normal) * 100) : null;
    const tp = tradePct === null ? null : tradeOf(fish, tradePct);
    const trade = tp ? (it.glowing ? tp.shiny : tp.price) : null;
    rows.push({
      fish, glowing: it.glowing, count: it.count, worth: it.worth, total: it.count * (it.worth ?? 0),
      pct, mood: pct === null ? null : moodOf(pct), trade,
      good: trade === null || it.worth === null ? null : it.worth >= trade,
    });
  }
  return rows.sort((a, b) => b.total - a.total || b.count - a.count || a.fish.id.localeCompare(b.fish.id));
}

/** The colour of the price: green = selling on the market pays, red = below the trading price, none = nothing to compare. */
export const sellOf = (r: Pick<InvRow, 'good'>) => (r.good === null ? undefined : r.good ? 'good' : 'bad');

export type InvSummary = { kinds: number; count: number; total: number; goodKinds: number; goodTotal: number; compared: boolean };

export function inventorySummary(rows: readonly InvRow[]): InvSummary {
  const good = rows.filter(r => r.good);
  return {
    kinds: rows.length,
    count: rows.reduce((s, r) => s + r.count, 0),
    total: rows.reduce((s, r) => s + r.total, 0),
    goodKinds: good.length,
    goodTotal: good.reduce((s, r) => s + r.total, 0),
    compared: rows.some(r => r.good !== null),
  };
}

/** Per fish id: the normal and the glowing piece held (for the cards and the fish detail). */
export type Held = { plain: InvRow | null; glow: InvRow | null };

export function heldByFish(rows: readonly InvRow[]): Map<string, Held> {
  const out = new Map<string, Held>();
  for (const r of rows) {
    const h = out.get(r.fish.id) ?? { plain: null, glow: null };
    if (r.glowing) h.glow = r; else h.plain = r;
    out.set(r.fish.id, h);
  }
  return out;
}
