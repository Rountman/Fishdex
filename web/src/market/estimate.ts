// Our own Fish Market price estimate, from the official wiki data (fishao.net), no other source.
//
//   base = STAR_BASE[stars] × (1 + level / 40) / factor
//   the market moves the price between 1.2 × base and 1.95 × base (shiny = 3 × price)
//
// The fish's normal value is 1.5 × base; the market price is 0.8–1.3 × that each day (the game's
// announcement, December 2026). Until then it was 0.6–1.5 × normal = 0.9–2.25 × base; the average
// (1.05 × normal = 1.575 × base) did not change.
//
// `level` = the lowest unlock level of the fish's locations (no level lock = 0), `factor` = the
// wiki's "× rarer" as a fraction (0.02 = 50× rarer). Derived 2026-12-03 from three sources:
// - fishao-tracker.cz: its estimate is round(0.9 × base)–round(2.25 × base) WITHOUT the factor
//   (fits 595 of 615 fish), so it is up to 50× too low for rare fish; it keeps the old range;
// - fishao.net/wiki/market: on 2026-12-03 today's and yesterday's prices of 100 fish lay exactly
//   between 0.900 and 2.250 × base; on 2026-12-14 those of all 615 fish lie between 1.20 and 1.95
//   × base, except four whose base we get wrong (src/market/estimate.test.ts keeps that snapshot);
// - fishaowiki (archive, ~2014) "Max Price": an older economy, does not fit, not used.
// Lucky Raft opens at level 100 but prices like level 0 (all of its fish in the snapshots).

/** Base price of a 1★ … 5★ fish at a level 0 location, fishbucks. */
export const STAR_BASE = { 1: 3, 2: 9, 3: 24, 4: 72, 5: 240 } as const;
/** The market's daily price, as a multiple of the base: 0.8 and 1.3 × the normal value (1.5 × base). */
export const MARKET_LOW = 1.2;
export const MARKET_HIGH = 1.95;
export const SHINY = 3;
/** Official location ids whose unlock level does not count for the price. */
const LEVEL_FREE = new Set([12]);

export type NetLocation = { id: number; lock: { level?: number } | null };
export type PricedFish = { rating: number; factor: number; locs: number[] };

/** Unlock level that counts for the price, per official location id. */
export function priceLevels(locations: readonly NetLocation[]): Map<number, number> {
  return new Map(locations.map(l => [l.id, LEVEL_FREE.has(l.id) ? 0 : l.lock?.level ?? 0]));
}

/** Unrounded base price in fishbucks, or null when stars, factor or locations are unusable. */
export function basePrice(f: PricedFish, levels: ReadonlyMap<number, number>): number | null {
  const star = STAR_BASE[f.rating as keyof typeof STAR_BASE];
  if (!star || !(f.factor > 0 && f.factor <= 1) || !f.locs.length) return null;
  const level = Math.min(...f.locs.map(id => levels.get(id) ?? 0));
  return (star * (1 + level / 40)) / f.factor;
}

/** The range the market moves in, rounded to whole fishbucks. */
export const marketRange = (base: number) => ({ min: Math.round(base * MARKET_LOW), max: Math.round(base * MARKET_HIGH) });
