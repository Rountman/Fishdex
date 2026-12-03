// Trh tab: today's Fish Market prices (fishao.net, uploaded by the admin) as cards, with the same
// location index and name search as the Ryby tab.
import { AREAS } from '../data';
import type { Area, Fish } from '../data/types';
import type { Lang } from '../i18n/strings';
import { fishName } from '../i18n/format';
import type { Progress } from '../progress/schema';
import { canCatch } from '../state/catchable';
import { applyFilters, EMPTY_FILTERS, facets, locationPatch, type Facets, type Filters } from '../state/filters';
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
  /** Today's price in fishbucks, null = no bound. Fish without a price today never match a bound. */
  min: number | null;
  max: number | null;
  /** "Jen co můžu chytit", on by default. */
  catchable: boolean;
};
export const DEFAULT_MARKET_FILTERS: MarketFilters = { place: '', q: '', min: null, max: null, catchable: true };

/** price = most expensive first, cheap = cheapest first; fish without a price today always last. */
export const SORTS = ['price', 'cheap', 'name'] as const;
export type MarketSort = typeof SORTS[number];

export const PRICE_LIMIT = 10_000_000;
const fb = (v: string | null) => {
  if (!v || !/^\d{1,8}$/.test(v)) return null;
  const n = Number(v);
  return n <= PRICE_LIMIT ? n : null;
};
const validPlace = (v: string | null, areas: readonly Area[]) =>
  v && areas.some(a => a.id === v || a.spots.some(s => `${a.id}:${s}` === v)) ? v : '';

export function parseMarket(p: URLSearchParams, areas: readonly Area[] = AREAS): { filters: MarketFilters; sort: MarketSort } {
  const sort = p.get('msort');
  return {
    filters: {
      place: validPlace(p.get('marea'), areas), q: (p.get('mq') ?? '').slice(0, 100),
      min: fb(p.get('mmin')), max: fb(p.get('mmax')), catchable: p.get('mown') !== '0',
    },
    sort: (SORTS as readonly string[]).includes(sort ?? '') ? sort as MarketSort : 'price',
  };
}

export const serializeMarket = (f: MarketFilters, sort: MarketSort) => ({
  marea: f.place || null,
  mq: f.q || null,
  mmin: f.min === null ? null : String(f.min),
  mmax: f.max === null ? null : String(f.max),
  mown: f.catchable ? null : '0',
  msort: sort === 'price' ? null : sort,
});

export type Row = { fish: Fish; today: Today | null };

/** The Ryby filters doing the location and the name search. */
const asFilters = (f: MarketFilters): Filters => ({ ...EMPTY_FILTERS, ...locationPatch(f.place), q: f.q });

/** "Jen co můžu chytit" and the price bounds, the market's own filters. */
function keep(r: Row, f: MarketFilters, progress: Progress): boolean {
  if (f.catchable && !canCatch(r.fish, progress)) return false;
  if (f.min === null && f.max === null) return true;
  if (!r.today) return false;
  return (f.min === null || r.today.price >= f.min) && (f.max === null || r.today.price <= f.max);
}

export function marketRows(
  fish: readonly Fish[], data: MarketData | null, f: MarketFilters, progress: Progress, sort: MarketSort, lang: Lang, index: SearchIndex,
): Row[] {
  const rows = applyFilters(fish, asFilters(f), progress, index)
    .map(x => ({ fish: x, today: todayOf(x, data) }))
    .filter(r => keep(r, f, progress));
  const byName = (a: Row, b: Row) => fishName(a.fish, lang).localeCompare(fishName(b.fish, lang), lang);
  if (sort === 'name') return rows.sort(byName);
  const dir = sort === 'cheap' ? 1 : -1;
  return rows.sort((a, b) => {
    if (!a.today || !b.today) return Number(!!b.today) - Number(!!a.today) || byName(a, b);
    return dir * (a.today.price - b.today.price) || byName(a, b);
  });
}

/** Counts for the location index: fish per area / spot under the search and the market's own filters. */
export function marketFacets(fish: readonly Fish[], data: MarketData | null, f: MarketFilters, progress: Progress, index: SearchIndex): Facets {
  const pool = fish.filter(x => keep({ fish: x, today: todayOf(x, data) }, f, progress));
  return facets(pool, asFilters(f), progress, index);
}
