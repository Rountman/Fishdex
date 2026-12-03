// Trh tab: today's Fish Market prices (fishao.net via our API) next to our own estimate.
import type { Area, Fish } from '../data/types';
import type { Lang } from '../i18n/strings';
import { fishName } from '../i18n/format';
import type { Progress } from '../progress/schema';
import { inAreas, parseAreaList, serializeAreaList } from '../state/areaList';
import { canCatch } from '../state/catchable';
import { SHINY } from './estimate';

/** What GET /market returns: prices by fishao.net id, [price, shiny, % since yesterday]. */
export type MarketData = { seenAt: number; checkedAt: number; prices: Record<string, [number, number, number]> };
export type Today = { price: number; shiny: number; change: number };

export const todayOf = (f: Fish, data: MarketData | null): Today | null => {
  const p = data?.prices[String(f.netId)];
  return p ? { price: p[0], shiny: p[1], change: p[2] } : null;
};

export type MarketFilters = {
  areas: string[];
  /** Fishbucks, null = no bound. Today's price when known, otherwise the estimated range. */
  min: number | null;
  max: number | null;
  /** "Jen co můžu chytit", on by default. */
  catchable: boolean;
};
export const DEFAULT_MARKET_FILTERS: MarketFilters = { areas: [], min: null, max: null, catchable: true };

export const SORTS = ['price', 'change', 'name'] as const;
export type MarketSort = typeof SORTS[number];

export const PRICE_LIMIT = 10_000_000;
const fb = (v: string | null) => {
  if (!v || !/^\d{1,8}$/.test(v)) return null;
  const n = Number(v);
  return n <= PRICE_LIMIT ? n : null;
};

export function parseMarket(p: URLSearchParams, areas: readonly Area[]): { filters: MarketFilters; sort: MarketSort } {
  const sort = p.get('msort');
  return {
    filters: { areas: parseAreaList(p.get('marea'), areas), min: fb(p.get('mmin')), max: fb(p.get('mmax')), catchable: p.get('mown') !== '0' },
    sort: (SORTS as readonly string[]).includes(sort ?? '') ? sort as MarketSort : 'price',
  };
}

export const serializeMarket = (f: MarketFilters, sort: MarketSort) => ({
  marea: serializeAreaList(f.areas),
  mmin: f.min === null ? null : String(f.min),
  mmax: f.max === null ? null : String(f.max),
  mown: f.catchable ? null : '0',
  msort: sort === 'price' ? null : sort,
});

export type Row = { fish: Fish; today: Today | null };

/** Price used for the price filter and sorting: today's, otherwise the estimated range. */
const range = (r: Row): [number, number] | null =>
  r.today ? [r.today.price, r.today.price] : r.fish.price ? [r.fish.price.min, r.fish.price.max] : null;

function passes(r: Row, f: MarketFilters, progress: Progress, skipAreas = false): boolean {
  if (!skipAreas && !inAreas(r.fish.areas, f.areas)) return false;
  if (f.catchable && !canCatch(r.fish, progress)) return false;
  if (f.min !== null || f.max !== null) {
    const span = range(r);
    if (!span) return false;
    if (f.min !== null && span[1] < f.min) return false;
    if (f.max !== null && span[0] > f.max) return false;
  }
  return true;
}

export function marketRows(fish: readonly Fish[], data: MarketData | null, f: MarketFilters, progress: Progress, sort: MarketSort, lang: Lang): Row[] {
  const rows = fish.map(x => ({ fish: x, today: todayOf(x, data) })).filter(r => passes(r, f, progress));
  const name = (r: Row) => fishName(r.fish, lang);
  const byName = (a: Row, b: Row) => name(a).localeCompare(name(b), lang);
  // fish with today's price first; the rest by their estimated top price
  const known = (a: Row, b: Row) => Number(!!b.today) - Number(!!a.today);
  const price = (r: Row) => r.today?.price ?? r.fish.price?.max ?? -1;
  const change = (r: Row) => r.today?.change ?? 0;
  const cmp = sort === 'name' ? byName
    : sort === 'change' ? (a: Row, b: Row) => known(a, b) || change(b) - change(a) || byName(a, b)
      : (a: Row, b: Row) => known(a, b) || price(b) - price(a) || byName(a, b);
  return rows.sort(cmp);
}

/** Fish per area under the other filters (price, "Jen co můžu chytit"), for the area picker. */
export function areaCounts(fish: readonly Fish[], data: MarketData | null, f: MarketFilters, progress: Progress): Map<string, number> {
  const out = new Map<string, number>();
  for (const x of fish) {
    if (!passes({ fish: x, today: todayOf(x, data) }, f, progress, true)) continue;
    for (const a of x.areas) out.set(a, (out.get(a) ?? 0) + 1);
  }
  return out;
}

/** Trading between players: this share of the market price, whole fishbucks. */
export const tradePrice = (fishbucks: number, pct: number) => Math.round((fishbucks * pct) / 100);
/** Estimated shiny range from the estimated price range. */
export const shinyRange = (p: { min: number; max: number }) => ({ min: p.min * SHINY, max: p.max * SHINY });

export const TRADE_DEFAULT = 90;
export const TRADE_MIN = 1;
export const TRADE_MAX = 200;
export const isTradePct = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= TRADE_MIN && (n as number) <= TRADE_MAX;
