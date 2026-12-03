// Trh tab: today's Fish Market prices (fishao.net, uploaded by the admin) as cards, with the same
// location index and name search as the Ryby tab.
import { AREAS } from '../data';
import type { Area, Fish } from '../data/types';
import type { Lang } from '../i18n/strings';
import type { Progress } from '../progress/schema';
import { canCatch } from '../state/catchable';
import { applyFilters, EMPTY_FILTERS, facets, locationPatch, sortFish, type Facets, type Filters } from '../state/filters';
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
};
export const DEFAULT_MARKET_FILTERS: MarketFilters = { place: '', q: '', catchable: true };

const validPlace = (v: string | null, areas: readonly Area[]) =>
  v && areas.some(a => a.id === v || a.spots.some(s => `${a.id}:${s}` === v)) ? v : '';

export const parseMarket = (p: URLSearchParams, areas: readonly Area[] = AREAS): MarketFilters => ({
  place: validPlace(p.get('marea'), areas), q: (p.get('mq') ?? '').slice(0, 100), catchable: p.get('mown') !== '0',
});

export const serializeMarket = (f: MarketFilters) => ({
  marea: f.place || null,
  mq: f.q || null,
  mown: f.catchable ? null : '0',
});

export type Row = { fish: Fish; today: Today | null };

/** The Ryby filters doing the location and the name search. */
const asFilters = (f: MarketFilters): Filters => ({ ...EMPTY_FILTERS, ...locationPatch(f.place), q: f.q });

/** "Jen co můžu chytit", the market's own filter. */
const keep = (r: Row, f: MarketFilters, progress: Progress) => !f.catchable || canCatch(r.fish, progress);

export function marketRows(
  fish: readonly Fish[], data: MarketData | null, f: MarketFilters, progress: Progress, lang: Lang, index: SearchIndex,
): Row[] {
  // the Ryby order (stars, "× rarer", name), whatever the price
  return sortFish(applyFilters(fish, asFilters(f), progress, index), 'rarity', lang)
    .map(x => ({ fish: x, today: todayOf(x, data) }))
    .filter(r => keep(r, f, progress));
}

/** Counts for the location index: fish per area / spot under the search and the market's own filters. */
export function marketFacets(fish: readonly Fish[], data: MarketData | null, f: MarketFilters, progress: Progress, index: SearchIndex): Facets {
  const pool = fish.filter(x => keep({ fish: x, today: todayOf(x, data) }, f, progress));
  return facets(pool, asFilters(f), progress, index);
}
