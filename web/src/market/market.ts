// Trh tab: today's Fish Market prices (fishao.net, uploaded by the admin) as cards, with the same
// location index and name search as the Ryby tab.
import { AREAS } from '../data';
import type { Area, Fish } from '../data/types';
import type { Lang } from '../i18n/strings';
import type { Progress } from '../progress/schema';
import { canCatch } from '../state/catchable';
import { tradeOf } from './trade';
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
  /** "Jen v plusu": only fish whose price today is at least the trading price (needs the trading price on). */
  plus: boolean;
};
export const DEFAULT_MARKET_FILTERS: MarketFilters = { place: '', q: '', catchable: true, plus: false };

const validPlace = (v: string | null, areas: readonly Area[]) =>
  v && areas.some(a => a.id === v || a.spots.some(s => `${a.id}:${s}` === v)) ? v : '';

export const parseMarket = (p: URLSearchParams, areas: readonly Area[] = AREAS): MarketFilters => ({
  place: validPlace(p.get('marea'), areas), q: (p.get('mq') ?? '').slice(0, 100), catchable: p.get('mown') !== '0',
  plus: p.get('mplus') === '1',
});

export const serializeMarket = (f: MarketFilters) => ({
  marea: f.place || null,
  mq: f.q || null,
  mown: f.catchable ? null : '0',
  mplus: f.plus ? '1' : null,
});

export type Row = { fish: Fish; today: Today | null };

/** The Ryby filters doing the location and the name search. */
const asFilters = (f: MarketFilters): Filters => ({ ...EMPTY_FILTERS, ...locationPatch(f.place), q: f.q });

/** Today's price is at least the trading price: selling on the market pays (green on the card). */
export const inPlus = (r: Row, tradePct: number) => {
  const tp = tradeOf(r.fish, tradePct);
  return !!r.today && !!tp && r.today.price >= tp.price;
};

/** The market's own filters: "Jen co můžu chytit" and "Jen v plusu" (only while the trading price is on). */
const keep = (r: Row, f: MarketFilters, progress: Progress, tradePct: number | null) =>
  (!f.catchable || canCatch(r.fish, progress)) && (!f.plus || tradePct === null || inPlus(r, tradePct));

export function marketRows(
  fish: readonly Fish[], data: MarketData | null, f: MarketFilters, progress: Progress, lang: Lang, index: SearchIndex,
  tradePct: number | null,
): Row[] {
  // the Ryby order (stars, "× rarer", name), whatever the price
  return sortFish(applyFilters(fish, asFilters(f), progress, index), 'rarity', lang)
    .map(x => ({ fish: x, today: todayOf(x, data) }))
    .filter(r => keep(r, f, progress, tradePct));
}

/** Counts for the location index: fish per area / spot under the search and the market's own filters. */
export function marketFacets(fish: readonly Fish[], data: MarketData | null, f: MarketFilters, progress: Progress, index: SearchIndex,
  tradePct: number | null,
): Facets {
  const pool = fish.filter(x => keep({ fish: x, today: todayOf(x, data) }, f, progress, tradePct));
  return facets(pool, asFilters(f), progress, index);
}
