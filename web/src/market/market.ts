// Trh tab: today's Fish Market prices (fishao.net, uploaded by the admin) as cards, with the same
// location index and name search as the Ryby tab.
import { AREAS } from '../data';
import type { Area, Fish } from '../data/types';
import type { Lang } from '../i18n/strings';
import type { Progress } from '../progress/schema';
import { bitesNow, mmdd } from '../current/current';
import { canCatch } from '../state/catchable';
import { bitingIn, PROFIT_BAITS, type ProfitBait } from './profit';
import { tradeOf } from './trade';
import { applyFilters, EMPTY_FILTERS, facets, locationPatch, sortFish, tally, type Facets, type Filters } from '../state/filters';
import type { SearchIndex } from '../state/search';

/** What GET /market returns: prices by fishao.net id, [price, shiny, % since yesterday]. */
export type MarketData = { seenAt: number; checkedAt: number; prices: Record<string, [number, number, number]> };
export type Today = { price: number; shiny: number };

export const todayOf = (f: Fish, data: MarketData | null): Today | null => {
  const p = data?.prices[String(f.netId)];
  return p ? { price: p[0], shiny: p[1] } : null;
};

export type MarketFilters = {
  /** '' = everywhere, an area id or '<area>:<Spot>', as in the Ryby tab. */
  place: string;
  /** Fish name, Czech or English (the Ryby search). */
  q: string;
  /** "Jen co můžu chytit", on by default. */
  catchable: boolean;
  /** "Jen v plusu": only fish whose price today is at least the trading price (needs the trading price on). */
  plus: boolean;
  /** "Jen co teď bere": only fish inside their hour and season right now (game time = UTC). */
  now: boolean;
  /**
   * Set by a "Kam dnes na ryby" tile: only the fish that tile counts, i.e. biting on this bait at `place` and in
   * season today ('' = off). A pier, boat, raft or enclosure then includes the open water of its area.
   */
  bait: ProfitBait | '';
  /** "Jen co mám v inventáři": only fish the game's log says I hold (ignored while there is no inventory). */
  inv: boolean;
};
export const DEFAULT_MARKET_FILTERS: MarketFilters = { place: '', q: '', catchable: true, plus: false, now: false, bait: '', inv: false };

const validPlace = (v: string | null, areas: readonly Area[]) =>
  v && areas.some(a => a.id === v || a.spots.some(s => `${a.id}:${s}` === v)) ? v : '';

export const parseMarket = (p: URLSearchParams, areas: readonly Area[] = AREAS): MarketFilters => ({
  place: validPlace(p.get('marea'), areas), q: (p.get('mq') ?? '').slice(0, 100), catchable: p.get('mown') !== '0',
  plus: p.get('mplus') === '1',
  now: p.get('mnow') === '1',
  bait: (PROFIT_BAITS as readonly string[]).includes(p.get('mbait') ?? '') ? p.get('mbait') as ProfitBait : '',
  inv: p.get('minv') === '1',
});

export const serializeMarket = (f: MarketFilters) => ({
  marea: f.place || null,
  mq: f.q || null,
  mown: f.catchable ? null : '0',
  mplus: f.plus ? '1' : null,
  mnow: f.now ? '1' : null,
  mbait: f.bait || null,
  minv: f.inv ? '1' : null,
});

export type Row = { fish: Fish; today: Today | null };

/** The Ryby filters doing the location and the name search. */
const asFilters = (f: MarketFilters): Filters => ({ ...EMPTY_FILTERS, ...locationPatch(f.place), q: f.q });

/** Today's price is at least the trading price: selling on the market pays (green on the card). */
export const inPlus = (r: Row, tradePct: number) => {
  const tp = tradeOf(r.fish, tradePct);
  return !!r.today && !!tp && r.today.price >= tp.price;
};

/**
 * The market's own filters: "Jen co můžu chytit", "Jen co teď bere" (at `at`), "Jen v plusu" (only while the trading
 * price is on) and "Jen co mám v inventáři" (only with an inventory from the game, `held` = fish ids). A fish I hold can be
 * sold whether I can catch it now or not, so the inventory switches "Jen co můžu chytit" off.
 */
const keep = (r: Row, f: MarketFilters, progress: Progress, tradePct: number | null, at: number, held: ReadonlySet<string> | null) =>
  (!f.catchable || (f.inv && !!held) || canCatch(r.fish, progress)) && (!f.now || bitesNow(r.fish, at)) && (!f.plus || tradePct === null || inPlus(r, tradePct))
  && (!f.inv || !held || held.has(r.fish.id));

/** With a tile's bait: the ids of the fish that tile counts (in season on the UTC day of `at`), otherwise null. */
const tileIds = (fish: readonly Fish[], f: MarketFilters, progress: Progress, at: number, areas: readonly Area[]) =>
  f.bait ? new Set(bitingIn(fish, areas, f.place, f.bait, mmdd(at), progress, f.catchable).map(x => x.id)) : null;

export function marketRows(
  fish: readonly Fish[], data: MarketData | null, f: MarketFilters, progress: Progress, lang: Lang, index: SearchIndex,
  tradePct: number | null, at: number, held: ReadonlySet<string> | null = null, areas: readonly Area[] = AREAS,
): Row[] {
  const ids = tileIds(fish, f, progress, at, areas);
  // with a tile's bait the tile decides the water (open water + its spot), the search still applies
  const base = ids ? applyFilters(fish, { ...EMPTY_FILTERS, q: f.q }, progress, index).filter(x => ids.has(x.id))
    : applyFilters(fish, asFilters(f), progress, index);
  // the Ryby order (stars, "× rarer", name), whatever the price
  return sortFish(base, 'rarity', lang)
    .map(x => ({ fish: x, today: todayOf(x, data) }))
    .filter(r => keep(r, f, progress, tradePct, at, held));
}

/** Counts for the location index: fish per area / spot under the search and the market's own filters. */
export function marketFacets(fish: readonly Fish[], data: MarketData | null, f: MarketFilters, progress: Progress, index: SearchIndex,
  tradePct: number | null, at: number, held: ReadonlySet<string> | null = null, areas: readonly Area[] = AREAS,
): Facets {
  const pool = fish.filter(x => keep({ fish: x, today: todayOf(x, data) }, f, progress, tradePct, at, held));
  const out = facets(pool, asFilters(f), progress, index);
  if (!f.bait) return out;
  // with a tile's bait every location counts like its tile would
  const found = applyFilters(pool, { ...EMPTY_FILTERS, q: f.q }, progress, index);
  const count = (place: string) => bitingIn(found, areas, place, f.bait as ProfitBait, mmdd(at), progress, f.catchable).length;
  const total = (n: number) => ({ ...tally(), total: n });
  return {
    ...out,
    all: total(count('')),
    areas: new Map(areas.map(a => [a.id, total(count(a.id))])),
    spots: new Map(areas.flatMap(a => a.spots.map(sp => [`${a.id}:${sp}`, total(count(`${a.id}:${sp}`))] as const))),
  };
}
