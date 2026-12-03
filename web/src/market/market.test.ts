import { describe, expect, it } from 'vitest';
import { FISH } from '../data';
import { emptyProgress, type Progress } from '../progress/schema';
import { sortFish } from '../state/filters';
import { buildIndex } from '../state/search';
import snapshot from './fixtures/market-2026-12-03.json';
import {
  DEFAULT_MARKET_FILTERS, marketFacets, marketRows, parseMarket, serializeMarket, todayOf, type MarketData, type MarketFilters,
} from './market';
import { isTradePct, tradeOf, tradePrice } from './trade';

const data: MarketData = {
  seenAt: 0, checkedAt: 0,
  prices: Object.fromEntries((snapshot.rows as number[][]).map(([id, price, change, shiny]) => [String(id), [price, shiny, change]])),
};
const index = buildIndex(FISH);
const DAY = '12-03';
const progress = (fish: Progress['fish'] = {}): Progress => ({ ...emptyProgress(), fish });
const all: MarketFilters = { ...DEFAULT_MARKET_FILTERS, catchable: false };
const rows = (f: Partial<MarketFilters> = {}, p = progress(), d: MarketData | null = data, pct: number | null = 90) =>
  marketRows(FISH, d, { ...all, ...f }, p, 'cs', index, pct, DAY);
const byNet = (id: number) => FISH.find(f => f.netId === id)!;

describe('todayOf', () => {
  it('finds a fish by its fishao.net id', () => {
    expect(todayOf(byNet(528), data)).toEqual({ price: 38949, shiny: 116847 });
    expect(todayOf(byNet(14), data)).toBeNull();      // Piranha is not in the snapshot
    expect(todayOf(byNet(528), null)).toBeNull();
  });
});

describe('marketRows', () => {
  it('lists every fish in the Ryby order (stars, × rarer, name), whatever the price', () => {
    const r = rows();
    expect(r).toHaveLength(FISH.length);
    expect(r.map(x => x.fish.id)).toEqual(sortFish(FISH, 'rarity', 'cs').map(x => x.id));
  });

  it('searches by name like the Ryby tab, Czech or English, no diacritics', () => {
    const gar = byNet(528);
    expect(rows({ q: 'albino alligator' }).map(x => x.fish.id)).toContain(gar.id);
    expect(rows({ q: gar.names.cs.normalize('NFD').replace(/[̀-ͯ]/g, '') }).map(x => x.fish.id)).toContain(gar.id);
  });

  it('shows today’s price and the shiny one, and every fish even without the API', () => {
    expect(rows().find(x => x.fish.netId === 528)!.today).toEqual({ price: 38949, shiny: 116847 });
    expect(rows().filter(x => x.today).every(x => Math.abs(x.today!.shiny - 3 * x.today!.price) <= 2)).toBe(true);
    const off = rows({}, progress(), null);
    expect(off).toHaveLength(FISH.length);
    expect(off.every(x => x.today === null)).toBe(true);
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
    const ids = (p: Progress) => new Set(marketRows(FISH, data, DEFAULT_MARKET_FILTERS, p, 'cs', index, 90, DAY).map(x => x.fish.id));
    expect(ids(progress()).has(yard.id)).toBe(false);
    expect(ids(progress({ [yard.id]: { caught: false, caughtGlowing: false, bred: true } })).has(yard.id)).toBe(true);
  });

  it('keeps only fish whose price today is at least the trading price, with "Jen v plusu"', () => {
    const plus = rows({ plus: true });
    expect(plus.length).toBeGreaterThan(0);
    expect(plus.length).toBeLessThan(rows().filter(x => x.today).length);
    expect(plus.every(x => x.today && x.today.price >= tradeOf(x.fish, 90)!.price)).toBe(true);
    // a lower share lets more fish in; with the trading price off the filter does nothing
    expect(rows({ plus: true }, progress(), data, 50).length).toBeGreaterThan(plus.length);
    expect(rows({ plus: true }, progress(), data, null)).toHaveLength(FISH.length);
  });

  it('counts fish per location under the search and the market filters', () => {
    const club = FISH.find(f => f.netId === 732)!;       // Deepsea Lizardfish, a club fish
    const q = club.names.en;
    expect(marketFacets(FISH, data, { ...DEFAULT_MARKET_FILTERS, q }, progress(), index, 90, DAY).areas.get('club')).toBeUndefined();
    const unlocked = progress({ [club.id]: { caught: false, caughtGlowing: false, unlocked: true } });
    expect(marketFacets(FISH, data, { ...DEFAULT_MARKET_FILTERS, q }, unlocked, index, 90, DAY).areas.get('club')?.total).toBe(1);
  });
});

describe('a "Kam dnes na ryby" tile picked (place + bait)', () => {
  const ids = (f: Partial<MarketFilters>, day = DAY) =>
    marketRows(FISH, data, { ...all, ...f }, progress(), 'cs', index, 90, day).map(x => x.fish.id).sort();

  it('shows only the fish the tile counts: on that bait, in season', () => {
    // Aquayama on vegetal = Catla, Giant Gourami and Hoeven's Slender Carp, never Tench (dough, insects)
    const aqua = ids({ place: 'aquayama', bait: 'Vegetal' });
    expect(aqua).toHaveLength(3);
    expect(aqua).not.toContain(FISH.find(f => f.names.en === 'Tench')!.id);
    expect(marketRows(FISH, data, { ...all, place: 'aquayama', bait: 'Vegetal' }, progress(), 'cs', index, 90, DAY)
      .every(r => r.fish.bait.includes('Vegetal'))).toBe(true);
    // Puffer Fish (pier, dough) only in its summer season
    const puffer = FISH.find(f => f.names.en === 'Puffer Fish')!.id;
    expect(ids({ place: 'pinheira-beach:Pier', bait: 'Dough' })).not.toContain(puffer);
    expect(ids({ place: 'pinheira-beach:Pier', bait: 'Dough' }, '07-15')).toContain(puffer);
  });

  it('a boat includes the open water of the harbour, as the tile counts it', () => {
    const boat = ids({ place: 'seagull-harbor:Boat', bait: 'Dough' });
    expect(boat).toEqual(ids({ place: 'seagull-harbor', bait: 'Dough' }));
    expect(boat.length).toBeGreaterThan(0);
  });

  it('the location index counts like the tiles', () => {
    const f = { ...all, place: 'aquayama', bait: 'Vegetal' as const };
    const fc = marketFacets(FISH, data, f, progress(), index, 90, DAY);
    expect(fc.areas.get('aquayama')?.total).toBe(3);
    expect(fc.spots.get('seagull-harbor:Boat')?.total).toBe(1);   // Ballan Wrasse
  });
});

describe('URL and trade price', () => {
  it('round-trips the filters, defaults stay out of the URL', () => {
    expect(serializeMarket(DEFAULT_MARKET_FILTERS)).toEqual({ marea: null, mq: null, mown: null, mplus: null, mbait: null });
    const f: MarketFilters = { place: 'laketown:Trout Farm', q: 'kapr', catchable: false, plus: true, bait: 'Vegetal' };
    const q = serializeMarket(f);
    const back = parseMarket(new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][]));
    expect(back).toEqual(f);
    expect(parseMarket(new URLSearchParams('marea=laketown,club&mmin=-5&mmax=abc&msort=change')))
      .toEqual(DEFAULT_MARKET_FILTERS);
  });

  it('takes the share of the price', () => {
    expect(tradePrice(118, 90)).toBe(106);
    expect(tradePrice(355, 90)).toBe(320);
    expect(tradePrice(38949, 100)).toBe(38949);
    expect([90, 1, 200].every(isTradePct)).toBe(true);
    expect([0, 201, 90.5, '90', null].some(isTradePct)).toBe(false);
  });
});
