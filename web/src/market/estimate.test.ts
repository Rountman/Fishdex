import { describe, expect, it } from 'vitest';
// the official wiki data the estimate is built from (data/ is the source of truth)
import netJson from '../../../data/fishao_net.json';
import snapshot from './fixtures/market-2026-12-03.json';
import { basePrice, MARKET_HIGH, MARKET_LOW, marketRange, priceLevels, SHINY, type NetLocation, type PricedFish } from './estimate';

const net = netJson as unknown as { fish: (PricedFish & { id: number; name: string })[]; locations: NetLocation[] };
const levels = priceLevels(net.locations);
const byId = new Map(net.fish.map(f => [f.id, f]));
const rows = (snapshot.rows as [number, number, number, number][]).map(([id, price, change, shiny]) => {
  const f = byId.get(id);
  if (!f) throw new Error(`fishao.net fish ${id} missing in data/fishao_net.json`);
  const base = basePrice(f, levels)!;
  return { f, base, price, shiny, yesterday: price / (1 + change / 100) };
});

describe('own price estimate against fishao.net market prices (2026-12-03)', () => {
  it('prices every fish on fishao.net', () => {
    for (const f of net.fish) expect(basePrice(f, levels), f.name).toBeGreaterThan(0);
  });

  it("puts today's and yesterday's price of all 100 fish inside 0.9–2.25 × base", () => {
    for (const r of rows) {
      // whole fishbucks and a whole-percent change: allow their rounding
      const slack = 0.5 / r.base + 0.01;
      expect(r.price / r.base, r.f.name).toBeGreaterThanOrEqual(MARKET_LOW - slack);
      expect(r.price / r.base, r.f.name).toBeLessThanOrEqual(MARKET_HIGH + slack);
      expect(r.yesterday / r.base, r.f.name).toBeGreaterThanOrEqual(MARKET_LOW - slack);
      expect(r.yesterday / r.base, r.f.name).toBeLessThanOrEqual(MARKET_HIGH + slack);
    }
  });

  it('has tight bounds: the snapshot reaches both ends', () => {
    const big = rows.filter(r => r.base >= 50);
    expect(Math.max(...big.map(r => r.price / r.base))).toBeGreaterThan(MARKET_HIGH - 0.03);
    expect(Math.min(...big.map(r => r.yesterday / r.base))).toBeLessThan(MARKET_LOW + 0.03);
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
    for (const r of raft) expect(r.yesterday / r.base, r.f.name).toBeGreaterThanOrEqual(MARKET_LOW - 0.05);
  });

  it('shiny is 3 × the price', () => {
    for (const r of rows) expect(Math.abs(r.shiny - SHINY * r.price), r.f.name).toBeLessThanOrEqual(2);
  });
});
