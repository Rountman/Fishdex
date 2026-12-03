import { describe, expect, it } from 'vitest';
import { FISH } from '../data';
import { emptyProgress, type Progress } from '../progress/schema';
import { buildIndex } from '../state/search';
import snapshot from './fixtures/market-2026-12-03.json';
import {
  DEFAULT_MARKET_FILTERS, marketFacets, marketRows, parseMarket, serializeMarket, todayOf, type MarketData, type MarketFilters,
} from './market';
import { isTradePct, tradePrice } from './trade';

const data: MarketData = {
  seenAt: 0, checkedAt: 0,
  prices: Object.fromEntries((snapshot.rows as number[][]).map(([id, price, change, shiny]) => [String(id), [price, shiny, change]])),
};
const index = buildIndex(FISH);
const progress = (fish: Progress['fish'] = {}): Progress => ({ ...emptyProgress(), fish });
const all: MarketFilters = { ...DEFAULT_MARKET_FILTERS, catchable: false };
const rows = (f: Partial<MarketFilters> = {}, sort: 'price' | 'cheap' | 'name' = 'price', p = progress(), d: MarketData | null = data) =>
  marketRows(FISH, d, { ...all, ...f }, p, sort, 'cs', index);
const byNet = (id: number) => FISH.find(f => f.netId === id)!;

describe('todayOf', () => {
  it('finds a fish by its fishao.net id', () => {
    expect(todayOf(byNet(528), data)).toEqual({ price: 38949, shiny: 116847 });
    expect(todayOf(byNet(14), data)).toBeNull();      // Piranha is not in the snapshot
    expect(todayOf(byNet(528), null)).toBeNull();
  });
});

describe('marketRows', () => {
  it('lists every fish, priced ones first, most expensive on top', () => {
    const r = rows();
    expect(r).toHaveLength(FISH.length);
    expect(r[0].fish.netId).toBe(528);
    expect(r.slice(0, 100).every(x => x.today)).toBe(true);
    expect(r[100].today).toBeNull();
  });

  it('sorts cheapest first and by name, fish without a price stay last', () => {
    const cheap = rows({}, 'cheap');
    expect(cheap[0].today!.price).toBe(Math.min(...Object.values(data.prices).map(p => p[0])));
    expect(cheap[100].today).toBeNull();
    const names = rows({}, 'name').map(x => x.fish.names.cs);
    expect(names.slice(0, 5)).toEqual([...names].sort((a, b) => a.localeCompare(b, 'cs')).slice(0, 5));
  });

  it('searches by name like the Ryby tab, Czech or English, no diacritics', () => {
    const gar = byNet(528);
    expect(rows({ q: 'albino alligator' }).map(x => x.fish.id)).toContain(gar.id);
    expect(rows({ q: gar.names.cs.normalize('NFD').replace(/[̀-ͯ]/g, '') }).map(x => x.fish.id)).toContain(gar.id);
  });

  it('filters by today’s price; a bound hides fish without a price today', () => {
    expect(rows({ min: 20000, max: 40000 }).map(x => x.fish.netId).sort()).toEqual([528, 732]);
    expect(rows({ max: 10 }).every(x => x.today && x.today.price <= 10)).toBe(true);
    expect(rows({ min: 1 }, 'price', progress(), null)).toEqual([]);
  });

  it('takes one area or one spot, as in the Ryby tab', () => {
    const lake = rows({ place: 'laketown' });
    expect(lake.length).toBeGreaterThan(0);
    expect(lake.every(x => x.fish.areas.includes('laketown') && !x.fish.spots.laketown?.length)).toBe(true);
    const farm = rows({ place: 'laketown:Trout Farm' });
    expect(farm.length).toBeGreaterThan(0);
    expect(farm.every(x => x.fish.spots.laketown?.includes('Trout Farm'))).toBe(true);
  });

  it('hides backyard, club and Lucky Raft fish I cannot catch, by default', () => {
    const yard = FISH.find(f => f.areas.includes('backyard'))!;
    const ids = (p: Progress) => new Set(marketRows(FISH, data, DEFAULT_MARKET_FILTERS, p, 'price', 'cs', index).map(x => x.fish.id));
    expect(ids(progress()).has(yard.id)).toBe(false);
    expect(ids(progress({ [yard.id]: { caught: false, caughtGlowing: false, bred: true } })).has(yard.id)).toBe(true);
  });

  it('counts fish per location under the search and the market filters', () => {
    const f = marketFacets(FISH, data, { ...DEFAULT_MARKET_FILTERS, min: 20000 }, progress(), index);
    expect(f.all.total).toBe(1);                         // only Albino Alligator Gar: the other one is a club fish
    expect(f.areas.get('marshville')?.total).toBe(1);
    expect(f.areas.get('club')).toBeUndefined();          // Deepsea Lizardfish is a club fish, not unlocked
  });
});

describe('URL and trade price', () => {
  it('round-trips the filters, defaults stay out of the URL', () => {
    expect(serializeMarket(DEFAULT_MARKET_FILTERS, 'price')).toEqual({ marea: null, mq: null, mmin: null, mmax: null, mown: null, msort: null });
    const f: MarketFilters = { place: 'laketown:Trout Farm', q: 'kapr', min: 100, max: 5000, catchable: false };
    const q = serializeMarket(f, 'cheap');
    const back = parseMarket(new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][]));
    expect(back).toEqual({ filters: f, sort: 'cheap' });
    expect(parseMarket(new URLSearchParams('marea=laketown,club&mmin=-5&mmax=abc&msort=change')))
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
