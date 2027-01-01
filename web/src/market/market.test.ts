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
/** 2026-12-03 12:00 UTC, the day of the price snapshot. */
const AT = Date.UTC(2026, 11, 3, 12);
const progress = (fish: Progress['fish'] = {}): Progress => ({ ...emptyProgress(), fish });
const all: MarketFilters = { ...DEFAULT_MARKET_FILTERS, catchable: false };
const rows = (f: Partial<MarketFilters> = {}, p = progress(), d: MarketData | null = data, pct: number | null = 90) =>
  marketRows(FISH, d, { ...all, ...f }, p, 'cs', index, pct, AT);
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
    const ids = (p: Progress) => new Set(marketRows(FISH, data, DEFAULT_MARKET_FILTERS, p, 'cs', index, 90, AT).map(x => x.fish.id));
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
    expect(marketFacets(FISH, data, { ...DEFAULT_MARKET_FILTERS, q }, progress(), index, 90, AT).areas.get('club')).toBeUndefined();
    const unlocked = progress({ [club.id]: { caught: false, caughtGlowing: false, unlocked: true } });
    expect(marketFacets(FISH, data, { ...DEFAULT_MARKET_FILTERS, q }, unlocked, index, 90, AT).areas.get('club')?.total).toBe(1);
  });
});

describe('"Jen co teď bere"', () => {
  const paddle = FISH.find(f => f.names.cs === 'Veslonos čínský')!;   // 14:00–15:00 UTC, season May–December
  const shown = (at: number, now = true) => rows({ now }, progress(), data, 90, at).some(r => r.fish.id === paddle.id);
  const rows = (f: Partial<MarketFilters>, p: Progress, d: MarketData, pct: number, at: number) =>
    marketRows(FISH, d, { ...all, ...f }, p, 'cs', index, pct, at);

  it('keeps only fish inside their hour and season, in game time (UTC)', () => {
    expect(shown(Date.UTC(2026, 11, 3, 14, 30))).toBe(true);
    expect(shown(Date.UTC(2026, 11, 3, 12))).toBe(false);
    expect(shown(Date.UTC(2026, 2, 3, 14, 30))).toBe(false);     // March: out of season
    expect(shown(Date.UTC(2026, 11, 3, 12), false)).toBe(true);   // off: the whole price list
  });

  it('the location index counts the same', () => {
    const f = { ...all, place: 'aquayama', now: true };
    const at = Date.UTC(2026, 11, 3, 12);
    expect(marketFacets(FISH, data, f, progress(), index, 90, at).areas.get('aquayama')?.total)
      .toBe(rows({ place: 'aquayama', now: true }, progress(), data, 90, at).length);
  });
});

describe('a "Kam dnes na ryby" tile picked (place + bait)', () => {
  const ids = (f: Partial<MarketFilters>, at = AT) =>
    marketRows(FISH, data, { ...all, ...f }, progress(), 'cs', index, 90, at).map(x => x.fish.id).sort();

  it('shows only the fish the tile counts: on that bait, in season', () => {
    // Aquayama on vegetal = Catla, Giant Gourami and Hoeven's Slender Carp, never Tench (dough, insects)
    const aqua = ids({ place: 'aquayama', bait: 'Vegetal' });
    expect(aqua).toHaveLength(3);
    expect(aqua).not.toContain(FISH.find(f => f.names.en === 'Tench')!.id);
    expect(marketRows(FISH, data, { ...all, place: 'aquayama', bait: 'Vegetal' }, progress(), 'cs', index, 90, AT)
      .every(r => r.fish.bait.includes('Vegetal'))).toBe(true);
    // Puffer Fish (pier, dough) only in its summer season
    const puffer = FISH.find(f => f.names.en === 'Puffer Fish')!.id;
    expect(ids({ place: 'pinheira-beach:Pier', bait: 'Dough' })).not.toContain(puffer);
    expect(ids({ place: 'pinheira-beach:Pier', bait: 'Dough' }, Date.UTC(2026, 6, 15, 12))).toContain(puffer);
  });

  it('a boat includes the open water of the harbour, as the tile counts it', () => {
    const boat = ids({ place: 'seagull-harbor:Boat', bait: 'Dough' });
    expect(boat).toEqual(ids({ place: 'seagull-harbor', bait: 'Dough' }));
    expect(boat.length).toBeGreaterThan(0);
  });

  it('the location index counts like the tiles', () => {
    const f = { ...all, place: 'aquayama', bait: 'Vegetal' as const };
    const fc = marketFacets(FISH, data, f, progress(), index, 90, AT);
    expect(fc.areas.get('aquayama')?.total).toBe(3);
    expect(fc.spots.get('seagull-harbor:Boat')?.total).toBe(1);   // Ballan Wrasse
  });
});

describe('URL and trade price', () => {
  it('round-trips the filters, defaults stay out of the URL', () => {
    expect(serializeMarket(DEFAULT_MARKET_FILTERS)).toEqual({ marea: null, mq: null, mown: null, mplus: null, mnow: null, mbait: null, minv: null });
    const f: MarketFilters = { place: 'laketown:Trout Farm', q: 'kapr', catchable: false, plus: true, now: true, bait: 'Vegetal', inv: true };
    const q = serializeMarket(f);
    const back = parseMarket(new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][]));
    expect(back).toEqual(f);
    expect(parseMarket(new URLSearchParams('marea=laketown,club&mmin=-5&mmax=abc&msort=change')))
      .toEqual(DEFAULT_MARKET_FILTERS);
  });

  it('keeps only fish in the inventory, and only while there is one', () => {
    const held = new Set(['common-carp', 'bluegill']);
    const ids = (h: Set<string> | null, inv = true) =>
      marketRows(FISH, data, { ...all, inv }, progress(), 'cs', index, 90, AT, h).map(x => x.fish.id).sort();
    expect(ids(held)).toEqual(['bluegill', 'common-carp']);
    expect(ids(held, false)).toHaveLength(FISH.length);
    expect(ids(null)).toHaveLength(FISH.length);
    expect(marketFacets(FISH, data, { ...all, inv: true }, progress(), index, 90, AT, held).all.total).toBe(2);
    // a club fish I hold but cannot catch (locked) can still be sold
    const locked = FISH.find(f => f.areas.length === 1 && f.areas[0] === 'club')!;
    const own = (inv: boolean, have: ReadonlySet<string> | null) =>
      marketRows(FISH, data, { ...all, catchable: true, inv }, progress(), 'cs', index, 90, AT, have).some(r => r.fish.id === locked.id);
    expect([own(true, new Set([locked.id])), own(false, new Set([locked.id])), own(true, null)]).toEqual([true, false, false]);
  });

  it('takes the share of the price', () => {
    expect(tradePrice(118, 90)).toBe(106);
    expect(tradePrice(355, 90)).toBe(320);
    expect(tradePrice(38949, 100)).toBe(38949);
    expect([90, 1, 200].every(isTradePct)).toBe(true);
    expect([0, 201, 90.5, '90', null].some(isTradePct)).toBe(false);
  });
});
