import { describe, expect, it } from 'vitest';
import { AREAS, FISH } from '../data';
import { emptyProgress, type Progress } from '../progress/schema';
import snapshot from './fixtures/market-2026-12-03.json';
import {
  areaCounts, DEFAULT_MARKET_FILTERS, isTradePct, marketRows, parseMarket, serializeMarket, todayOf, tradePrice,
  type MarketData, type MarketFilters,
} from './market';

const data: MarketData = {
  seenAt: 0, checkedAt: 0,
  prices: Object.fromEntries((snapshot.rows as number[][]).map(([id, price, change, shiny]) => [String(id), [price, shiny, change]])),
};
const progress = (fish: Progress['fish'] = {}): Progress => ({ ...emptyProgress(), fish });
const all: MarketFilters = { ...DEFAULT_MARKET_FILTERS, catchable: false };
const byNet = (id: number) => FISH.find(f => f.netId === id)!;

describe('todayOf', () => {
  it('finds a fish by its fishao.net id', () => {
    expect(todayOf(byNet(528), data)).toEqual({ price: 38949, shiny: 116847, change: 95 });
    expect(todayOf(byNet(14), data)).toBeNull();      // Piranha is not in the snapshot
    expect(todayOf(byNet(528), null)).toBeNull();
  });
});

describe('marketRows', () => {
  it('lists every fish, priced ones first, most expensive on top', () => {
    const rows = marketRows(FISH, data, all, progress(), 'price', 'cs');
    expect(rows).toHaveLength(FISH.length);
    expect(rows[0].fish.netId).toBe(528);
    expect(rows.slice(0, 100).every(r => r.today)).toBe(true);
    expect(rows[100].today).toBeNull();
    // the rest by the estimated top price
    expect(rows[100].fish.price!.max).toBeGreaterThanOrEqual(rows[101].fish.price!.max);
  });

  it('sorts by change and by name', () => {
    expect(marketRows(FISH, data, all, progress(), 'change', 'cs')[0].fish.netId).toBe(415); // +134 %
    const names = marketRows(FISH, data, all, progress(), 'name', 'en').map(r => r.fish.names.en);
    expect(names.slice(0, 3)).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en')).slice(0, 3));
  });

  it('filters by price: today when known, the estimated range otherwise', () => {
    const rows = marketRows(FISH, data, { ...all, min: 20000, max: 40000 }, progress(), 'price', 'cs');
    expect(rows.filter(r => r.today).map(r => r.fish.netId).sort()).toEqual([528, 732]);
    for (const r of rows.filter(x => !x.today)) {
      expect(r.fish.price!.max).toBeGreaterThanOrEqual(20000);
      expect(r.fish.price!.min).toBeLessThanOrEqual(40000);
    }
    // without the API everything uses the estimate
    expect(marketRows(FISH, null, { ...all, min: 1_000_000 }, progress(), 'price', 'cs')).toEqual([]);
  });

  it('keeps fish from any picked area', () => {
    const rows = marketRows(FISH, data, { ...all, areas: ['laketown', 'marshville'] }, progress(), 'price', 'cs');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every(r => r.fish.areas.includes('laketown') || r.fish.areas.includes('marshville'))).toBe(true);
  });

  it('hides backyard and club fish I cannot catch, by default', () => {
    const yard = FISH.find(f => f.areas.includes('backyard'))!;
    const ids = (p: Progress) => new Set(marketRows(FISH, data, DEFAULT_MARKET_FILTERS, p, 'price', 'cs').map(r => r.fish.id));
    expect(ids(progress()).has(yard.id)).toBe(false);
    expect([...ids(progress())].some(id => FISH.find(f => f.id === id)!.areas.includes('club'))).toBe(false);
    expect(ids(progress({ [yard.id]: { caught: false, caughtGlowing: false, bred: true } })).has(yard.id)).toBe(true);
  });

  it('counts fish per area under the other filters', () => {
    const counts = areaCounts(FISH, data, { ...DEFAULT_MARKET_FILTERS, areas: ['laketown'] }, progress());
    expect(counts.get('backyard') ?? 0).toBe(0);
    expect(counts.get('marshville')).toBe(AREAS.find(a => a.id === 'marshville')!.count);
  });
});

describe('URL and trade price', () => {
  it('round-trips the filters, defaults stay out of the URL', () => {
    expect(serializeMarket(DEFAULT_MARKET_FILTERS, 'price')).toEqual({ marea: null, mmin: null, mmax: null, mown: null, msort: null });
    const q = serializeMarket({ areas: ['laketown', 'club'], min: 100, max: 5000, catchable: false }, 'change');
    const back = parseMarket(new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][]), AREAS);
    expect(back).toEqual({ filters: { areas: ['laketown', 'club'], min: 100, max: 5000, catchable: false }, sort: 'change' });
    expect(parseMarket(new URLSearchParams('mmin=-5&mmax=abc&msort=x'), AREAS))
      .toEqual({ filters: DEFAULT_MARKET_FILTERS, sort: 'price' });
  });

  it('takes the share of the price', () => {
    expect(tradePrice(118, 90)).toBe(106);
    expect(tradePrice(355, 90)).toBe(320);
    expect(tradePrice(38949, 100)).toBe(38949);
    expect([90, 1, 200].every(isTradePct)).toBe(true);
    expect([0, 201, 90.5, '90', null].some(isTradePct)).toBe(false);
  });
});
