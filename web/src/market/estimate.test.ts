import { describe, expect, it } from 'vitest';
// the official wiki data the estimate is built from (data/ is the source of truth)
import netJson from '../../../data/fishao_net.json';
import old from './fixtures/market-2026-12-03.json';
import api from './fixtures/market-api-2026-12-14.json';
import { AREA_MULTIPLIER, basePrice, MARKET_HIGH, MARKET_LOW, marketRange, priceMultipliers, SHINY, type NetLocation, type PricedFish } from './estimate';

const net = netJson as unknown as { fish: (PricedFish & { id: number; name: string })[]; locations: NetLocation[] };
// the snapshots are from before 2026-12-21, when every area still paid 1 + level / 40
const levels = priceMultipliers(net.locations, {});
const today = priceMultipliers(net.locations);
const byId = new Map(net.fish.map(f => [f.id, f]));

/**
 * Fish whose base we get wrong (they are off the range on every day, old range too): Flying Fish
 * (the wiki: "sells at the normal two star price", not at its level 60 area's) and the three fish of
 * location 112 (priced as level 0, sell for about twice that). Not a market change.
 */
const KNOWN_OFF = new Set([184, 1000, 1001, 1002]);

/** [id, price, % since yesterday, shiny] -> price today and yesterday against our base. */
const toRows = (rows: [number, number, number, number][]) => rows.map(([id, price, change, shiny]) => {
  const f = byId.get(id);
  if (!f) throw new Error(`fishao.net fish ${id} missing in data/fishao_net.json`);
  const base = basePrice(f, levels)!;
  return { f, base, price, shiny, yesterday: price / (1 + change / 100) };
});

// all 615 fish of the wiki's market, 2026-12-14 (GET /market of our API)
const all = toRows(Object.entries((api as unknown as { prices: Record<string, [number, number, number]> }).prices)
  .map(([id, [price, shiny, change]]) => [Number(id), price, change, shiny]));
const rows = all.filter(r => !KNOWN_OFF.has(r.f.id));

/** Whole fishbucks and a whole-percent change: allow their rounding. */
const slack = (base: number) => 0.5 / base + 0.01;

describe('own price estimate against fishao.net market prices (2026-12-14)', () => {
  it('prices every fish on fishao.net', () => {
    for (const f of net.fish) expect(basePrice(f, levels), f.name).toBeGreaterThan(0);
    for (const f of net.fish) expect(basePrice(f, today), f.name).toBeGreaterThan(0);
  });

  it("puts today's and yesterday's price of every fish inside 1.2–1.95 × base", () => {
    expect(all).toHaveLength(615);
    for (const r of rows) {
      const s = slack(r.base);
      expect(r.price / r.base, r.f.name).toBeGreaterThanOrEqual(MARKET_LOW - s);
      expect(r.price / r.base, r.f.name).toBeLessThanOrEqual(MARKET_HIGH + s);
      expect(r.yesterday / r.base, r.f.name).toBeGreaterThanOrEqual(MARKET_LOW - s);
      expect(r.yesterday / r.base, r.f.name).toBeLessThanOrEqual(MARKET_HIGH + s);
    }
  });

  it('lists exactly the fish whose base is wrong', () => {
    const off = all.filter(r => r.price / r.base < MARKET_LOW - slack(r.base) || r.price / r.base > MARKET_HIGH + slack(r.base));
    expect(off.map(r => r.f.id).sort((a, b) => a - b)).toEqual([...KNOWN_OFF]);
  });

  it('has tight bounds: the snapshot reaches both ends', () => {
    const big = rows.filter(r => r.base >= 50);
    expect(Math.max(...big.map(r => r.price / r.base))).toBeGreaterThan(MARKET_HIGH - 0.03);
    expect(Math.min(...big.map(r => r.price / r.base))).toBeLessThan(MARKET_LOW + 0.03);
  });

  it('is 0.8–1.3 × the normal value (1.5 × base), on average as before', () => {
    expect(MARKET_LOW / 1.5).toBeCloseTo(0.8);
    expect(MARKET_HIGH / 1.5).toBeCloseTo(1.3);
    expect((MARKET_LOW + MARKET_HIGH) / 2).toBeCloseTo((0.9 + 2.25) / 2);
    const big = rows.filter(r => r.base >= 50);
    const mean = big.reduce((s, r) => s + r.price / r.base, 0) / big.length;
    expect(Math.abs(mean - 1.575)).toBeLessThan(0.05);
  });

  it('needs the × rarer factor (the tracker leaves it out)', () => {
    const lizard = rows.find(r => r.f.id === 732)!; // Deepsea Lizardfish, 50× rarer
    expect(lizard.f.factor).toBe(0.02);
    const range = marketRange(lizard.base);
    expect(lizard.price).toBeGreaterThanOrEqual(range.min);
    expect(lizard.price).toBeLessThanOrEqual(range.max);
    expect(marketRange(lizard.base * lizard.f.factor).max).toBeLessThan(lizard.price / 40);
  });

  it('prices Lucky Raft like a level 0 location', () => {
    const raft = rows.filter(r => r.f.locs.includes(12));
    expect(raft.length).toBeGreaterThanOrEqual(4);
    for (const r of raft) expect(r.price / r.base, r.f.name).toBeGreaterThanOrEqual(MARKET_LOW - 0.05);
  });

  it('shiny is 3 × the price', () => {
    for (const r of all) expect(Math.abs(r.shiny - SHINY * r.price), r.f.name).toBeLessThanOrEqual(2);
  });
});

describe('area multipliers since 2026-12-21', () => {
  it('lowers Thombani Town to 2.7× and Marshville to 3.7×, nothing else', () => {
    const name = new Map(net.locations.map(l => [l.id, (l as NetLocation & { name: string }).name]));
    expect(Object.keys(AREA_MULTIPLIER).map(id => name.get(Number(id)))).toEqual(['Thombani Town', 'Marshville']);
    expect(levels.get(9)).toBe(3);
    expect(levels.get(10)).toBe(4);
    expect(today.get(9)).toBe(2.7);
    expect(today.get(10)).toBe(3.7);
    for (const [id, m] of levels) if (!(id in AREA_MULTIPLIER)) expect(today.get(id), name.get(id)).toBe(m);
  });

  it('lowers the price of fish from those areas by 10 and 7.5 %', () => {
    const thombani = net.fish.filter(f => f.locs.length === 1 && f.locs[0] === 9);
    const marsh = net.fish.filter(f => f.locs.length === 1 && f.locs[0] === 10);
    expect(thombani.length).toBeGreaterThan(5);
    expect(marsh.length).toBeGreaterThan(5);
    for (const f of thombani) expect(basePrice(f, today)! / basePrice(f, levels)!, f.name).toBeCloseTo(0.9);
    for (const f of marsh) expect(basePrice(f, today)! / basePrice(f, levels)!, f.name).toBeCloseTo(0.925);
  });
});

describe('the market before December 2026 (fishao.net, 2026-12-03)', () => {
  it('moved the price between 0.9 and 2.25 × base (0.6–1.5 × the normal value)', () => {
    const big = toRows(old.rows as [number, number, number, number][]).filter(r => r.base >= 50);
    expect(Math.max(...big.map(r => r.price / r.base))).toBeGreaterThan(2.25 - 0.03);
    expect(Math.min(...big.map(r => r.yesterday / r.base))).toBeLessThan(0.9 + 0.03);
    // well outside today's range: the change is real, not noise
    expect(Math.max(...big.map(r => r.price / r.base))).toBeGreaterThan(MARKET_HIGH + 0.2);
  });
});
