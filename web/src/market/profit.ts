// "Kam dnes na ryby": what one cast earns at each location with each of the four shop baits, at
// today's Fish Market prices. The model of the user's spreadsheet, worked out 2026-12-03:
//
//   chance of a fish = STAR_WEIGHT[stars] × factor / max(1, Σ factors of the fish with the same stars in that
//                      water on that bait, itself included)                  (fishao.net/wiki, "Catch chance")
//   value of a cast  = SPOT_QUALITY × Σ chance × today's price
//   cost of a cast   = bait price per piece + CAST_COST
//   profit           = value − cost,   yield ("výnosnost" on the site) = profit / cost
//
// - STAR_WEIGHT = the chance that a fish of those stars bites at all; fish with the same stars share it (by
//   "× rarer"), a star level nobody has there is lost. From the "Catch chance" of the official wiki (2026-12-25, six
//   fish, see bait/odds.test.ts). Its numbers have two digits, which leaves 4★ 1.67–1.69 % and 5★ 0.0953–0.0961 %.
//   The user's table and our first version had the weights of fishao-tracker.cz: 4★ 1.7 %, 5★ only 0.048 %.
// - The table's 7 pairs of rows with the very same number come out the same here too (whatever the prices), and
//   which water × bait has any fish matches all 160 cells. Its numbers themselves differ: it used other prices
//   ("average", not today's fishao.net price: e.g. Golden Cave Catfish 631 FB against 4 227 FB) and counts fish
//   out of season too. We count only fish in season that day (user decision); `day: null` = the whole year.
// - Bait prices from the user (2026-12-03): vegetal 79 FB / 40, lures 150 FB / 25, insects 150 FB / 20,
//   dough free. The table adds 5.25 FB to every cast on top of the bait (CAST_COST, meaning unknown): its costs
//   per cast are exactly 5.25 / 7.225 / 11.25 / 12.75.
// - Rods and time of day are not counted (as in the table).
// - Waters like the tracker and the table: a pier, boat, raft or enclosure adds its own fish to the open water of
//   its area; farm, pyramid, factory, ponds and zones are their own waters (their fish only).
import { locksIn, type Area, type Fish } from '../data/types';
import type { Bait, Spot } from '../i18n/dictionaries';
import type { Progress } from '../progress/schema';
import { collectionDone } from '../state/catchable';
import { inSeasonOn } from '../current/current';
import type { MarketData } from './market';

export const PROFIT_BAITS = ['Dough', 'Vegetal', 'Lures', 'Insects'] as const satisfies readonly Bait[];
export type ProfitBait = typeof PROFIT_BAITS[number];

/** Price of one piece of bait in fishbucks (shop pack price / pieces). */
export const BAIT_PRICE: Record<ProfitBait, number> = { Dough: 0, Vegetal: 79 / 40, Lures: 150 / 25, Insects: 150 / 20 };
/** Added to every cast by the user's table (its meaning is not known), fishbucks. */
export const CAST_COST = 5.25;
/** "Spot quality" of the table: 85 % of the full value. */
export const SPOT_QUALITY = 0.85;
/** Chance per cast that a fish of these stars bites, shared by the fish with the same stars (fishao.net/wiki). */
export const STAR_WEIGHT = { 1: 0.58, 2: 0.24, 3: 0.067, 4: 0.0168, 5: 0.00096 } as const;
/** Spots that are part of their area's open water: their fish come on top of the area's. */
const OPEN_SPOTS: ReadonlySet<Spot> = new Set<Spot>(['Pier', 'Boat', 'Raft', 'Enclosure']);

export const castCost = (b: ProfitBait) => BAIT_PRICE[b] + CAST_COST;

export type Water = { area: string; spot: Spot | null };
export type Profit = Water & {
  bait: ProfitBait;
  /** Fish that bite there on that bait that day. */
  fish: number;
  /** Fishbucks per cast. */
  value: number;
  cost: number;
  profit: number;
  /** profit / cost, 1 = +100 %. */
  yield: number;
};

/**
 * A fish can be caught in this area: a backyard needs it bred, the club, Lucky Raft and Jahni's Palm Island fish unlocked,
 * fossil and Furniture Factory fish their collection complete.
 */
const canCatchIn = (f: Fish, area: Area, progress: Progress) => {
  const s = progress.fish[f.id];
  return collectionDone(f, progress) && (area.kind === 'backyard' ? !!s?.bred : locksIn(f, area.id) ? !!s?.unlocked : true);
};

/** The fish of one water: open water = fish of the area without a spot there. */
export function waterFish(fish: readonly Fish[], area: Area, spot: Spot | null): Fish[] {
  const inArea = fish.filter(f => f.areas.includes(area.id));
  const open = inArea.filter(f => !f.spots[area.id]?.length);
  if (spot === null) return area.open ? open : [];
  const own = inArea.filter(f => f.spots[area.id]?.includes(spot));
  return area.open && OPEN_SPOTS.has(spot) ? [...open, ...own] : own;
}

/** Chance per cast of each fish in `biting` (one water, one bait). */
export function chances(biting: readonly Fish[]): number[] {
  const factor = (f: Fish) => 1 / (f.rarer ?? 1);
  const share: Record<number, number> = {};
  for (const f of biting) share[f.rarity] = (share[f.rarity] ?? 0) + factor(f);
  return biting.map(f => (STAR_WEIGHT[f.rarity] * factor(f)) / Math.max(1, share[f.rarity]));
}

/** The fish of the season (`day` "MM-DD" UTC, null = all year) the player can catch in `area` (`catchable`). */
const seasonPool = (fish: readonly Fish[], day: string | null) => (day === null ? fish : fish.filter(f => inSeasonOn(f.season, day)));
const areaPool = (fish: readonly Fish[], area: Area, progress: Progress, catchable: boolean) =>
  catchable ? fish.filter(f => canCatchIn(f, area, progress)) : fish;

/**
 * One value per water and bait with at least one fish, best yield first. `day` = "MM-DD" (UTC): only fish in
 * season then, null = all year. `catchable` = "Jen co můžu chytit".
 */
export function profits(
  fish: readonly Fish[], areas: readonly Area[], data: MarketData, day: string | null, progress: Progress, catchable: boolean,
): Profit[] {
  const out: Profit[] = [];
  const inSeason = seasonPool(fish, day);
  for (const area of areas) {
    const pool = areaPool(inSeason, area, progress, catchable);
    for (const spot of [null, ...area.spots]) {
      const water = waterFish(pool, area, spot);
      for (const bait of PROFIT_BAITS) {
        const biting = water.filter(f => f.bait.includes(bait));
        if (!biting.length) continue;
        const c = chances(biting);
        const value = SPOT_QUALITY * biting.reduce((s, f, i) => s + c[i] * (data.prices[String(f.netId)]?.[0] ?? 0), 0);
        const cost = castCost(bait);
        out.push({ area: area.id, spot, bait, fish: biting.length, value, cost, profit: value - cost, yield: (value - cost) / cost });
      }
    }
  }
  return out.sort((a, b) => b.yield - a.yield || b.profit - a.profit);
}

/**
 * The fish a tile counts: biting on `bait` in the water `place` ('area' or 'area:Spot', as the Trh location
 * filter), in season on `day`. An area without open water (Palm Island, Club) = every fish of its spots once;
 * '' = every water.
 */
export function bitingIn(
  fish: readonly Fish[], areas: readonly Area[], place: string, bait: ProfitBait, day: string | null, progress: Progress, catchable: boolean,
): Fish[] {
  const [areaId, spot] = place.split(':') as [string, Spot | undefined];
  const pool = seasonPool(fish, day).filter(f => f.bait.includes(bait));
  const out = new Set<Fish>();
  for (const area of areas) {
    if (areaId && area.id !== areaId) continue;
    const mine = areaPool(pool, area, progress, catchable);
    const spots = spot ? [spot] : areaId && area.open ? [null] : [null, ...area.spots];
    for (const s of spots) for (const f of waterFish(mine, area, s)) out.add(f);
  }
  return [...out];
}

/** The Trh location filter value of a water ('area' or 'area:Spot'). */
export const placeOf = (w: Water) => (w.spot ? `${w.area}:${w.spot}` : w.area);
