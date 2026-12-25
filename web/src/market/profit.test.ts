import { describe, expect, it } from 'vitest';
import { AREAS, FISH } from '../data';
import type { Area, Fish } from '../data/types';
import type { Spot } from '../i18n/dictionaries';
import { emptyProgress, type Progress } from '../progress/schema';
import api from './fixtures/market-api-2026-12-03.json';
import table from './fixtures/profit-table-2026-12-03.json';
import type { MarketData } from './market';
import { castCost, chances, placeOf, PROFIT_BAITS, profits, SPOT_QUALITY, STAR_WEIGHT, waterFish, type Profit } from './profit';

/** GET /market of 2026-12-03, the day of the user's table. */
const today = api as unknown as MarketData;
const flat = (price: number): MarketData => ({
  seenAt: 0, checkedAt: 0, prices: Object.fromEntries(FISH.map(f => [String(f.netId), [price, price * 3, 0]])),
});
const progress = (fish: Progress['fish'] = {}): Progress => ({ ...emptyProgress(), fish });
const all = (day: string | null = '12-03', p = progress(), catchable = false, data = flat(100)) => profits(FISH, AREAS, data, day, p, catchable);
const find = (list: Profit[], place: string, bait: Profit['bait']) => list.find(x => placeOf(x) === place && x.bait === bait);
const rows = table.rows as [string, ...(number | null)[]][];

describe('castCost', () => {
  it('is the bait price per piece plus 5.25 FB, the costs per cast of the user’s table', () => {
    expect(castCost('Dough')).toBeCloseTo(5.25, 9);
    expect(castCost('Vegetal')).toBeCloseTo(7.225, 9);
    expect(castCost('Lures')).toBeCloseTo(11.25, 9);
    expect(castCost('Insects')).toBeCloseTo(12.75, 9);
  });
});

describe('chances', () => {
  const base = FISH[0];
  const fish = (id: string, rarity: Fish['rarity'], rarer?: number): Fish => ({ ...base, id, rarity, rarer });
  it('fish with the same stars share their weight by "× rarer"; other stars do not matter', () => {
    const c = chances([fish('a', 1), fish('b', 3), fish('c', 3), fish('d', 3, 2)]);
    expect(c[0]).toBe(STAR_WEIGHT[1]);
    expect(c[1]).toBeCloseTo(STAR_WEIGHT[3] / 2.5, 12);
    expect(c[3]).toBeCloseTo(STAR_WEIGHT[3] * 0.5 / 2.5, 12);
  });
  it('a lone rare fish keeps only its part (max(1, …))', () => {
    expect(chances([fish('a', 5, 10)])[0]).toBeCloseTo(STAR_WEIGHT[5] / 10, 12);
  });
});

describe('profits', () => {
  it('value = spot quality × Σ chance × today’s price', () => {
    const area: Area = { id: 'x', name: 'X', kind: 'area', spots: [], count: 2, open: true };
    const a: Fish = { ...FISH[0], id: 'a', netId: 1, areas: ['x'], spots: {}, season: 'always', rarity: 1, rarer: undefined, bait: ['Dough'] };
    const b: Fish = { ...a, id: 'b', netId: 2, rarity: 5, rarer: 2 };
    const data: MarketData = { seenAt: 0, checkedAt: 0, prices: { 1: [10, 30, 0], 2: [4000, 12000, 0] } };
    const [r] = profits([a, b], [area], data, '12-03', progress(), false);
    const value = SPOT_QUALITY * (STAR_WEIGHT[1] * 10 + (STAR_WEIGHT[5] / 2) * 4000);
    expect(r).toMatchObject({ area: 'x', spot: null, bait: 'Dough', fish: 2, cost: 5.25 });
    expect(r.value).toBeCloseTo(value, 9);
    expect(r.yield).toBeCloseTo((value - 5.25) / 5.25, 9);
  });

  it('has a value exactly where the user’s table has one, and "-" where it has none', () => {
    const list = all(null);
    for (const [place, ...ys] of rows)
      PROFIT_BAITS.forEach((bait, i) => expect([place, bait, !!find(list, place, bait)]).toEqual([place, bait, ys[i] !== null]));
  });

  it('every pair of rows with the same number in the table comes out the same, whatever the prices', () => {
    const cells = rows.flatMap(([place, ...ys]) => PROFIT_BAITS.map((bait, i) => ({ place, bait, y: ys[i] })).filter(c => c.y !== null));
    const ties = cells.flatMap((a, i) => cells.slice(i + 1).filter(b => b.y === a.y).map(b => [a, b]));
    expect(ties).toHaveLength(7);
    for (const data of [today, flat(100)]) {
      const list = all(null, progress(), false, data);
      for (const [a, b] of ties) expect(find(list, a.place, a.bait)!.value).toBe(find(list, b.place, b.bait)!.value);
    }
  });

  it('matches the table where its prices agree with today’s, e.g. the Furniture Factory', () => {
    // the table has the star weights of fishao-tracker.cz, we have those of the official wiki
    const weight = { ...STAR_WEIGHT, 4: 0.017, 5: 0.00048 };
    const pct = (place: string, bait: Profit['bait']) => {
      const [id, spot] = place.split(':') as [string, Spot | undefined];
      const biting = waterFish(FISH, AREAS.find(a => a.id === id)!, spot ?? null).filter(f => f.bait.includes(bait));
      const c = chances(biting);
      const value = SPOT_QUALITY * biting.reduce((s, f, i) => s + c[i] / STAR_WEIGHT[f.rarity] * weight[f.rarity] * (today.prices[String(f.netId)]?.[0] ?? 0), 0);
      return (value / castCost(bait) - 1) * 100;
    };
    expect(pct('mystic-desert:Furniture Factory', 'Insects')).toBeCloseTo(-98.69, 1);
    expect(pct('mystic-desert:Furniture Factory', 'Dough')).toBeCloseTo(-96.99, 0);
    expect(pct('lucky-raft', 'Lures')).toBeCloseTo(-84.30, 0);
  });

  it('a boat, pier, raft or enclosure adds its fish to the open water of the area', () => {
    const list = all();
    expect(find(list, 'seagull-harbor', 'Vegetal')).toBeUndefined();
    expect(find(list, 'seagull-harbor:Boat', 'Vegetal')?.fish).toBe(1);   // Ballan Wrasse
    expect(find(list, 'mystic-desert:Furniture Factory', 'Dough')?.fish).toBe(2);
    expect(find(list, 'palm-island', 'Dough')).toBeUndefined();          // no open water
  });

  it('counts only fish in season that UTC day, null = all year', () => {
    // Puffer Fish (pier, dough) is in season 07-01 … 08-31: off in December the pier equals the beach
    const dec = all('12-03'), jul = all('07-15');
    expect(find(dec, 'pinheira-beach:Pier', 'Dough')!.value).toBe(find(dec, 'pinheira-beach', 'Dough')!.value);
    expect(find(jul, 'pinheira-beach:Pier', 'Dough')!.fish).toBe(find(jul, 'pinheira-beach', 'Dough')!.fish + 1);
    expect(find(all(null), 'pinheira-beach:Pier', 'Dough')!.fish).toBe(find(jul, 'pinheira-beach:Pier', 'Dough')!.fish);
  });

  it('"Jen co můžu chytit": the backyard needs bred fish, the club and Lucky Raft unlocked ones', () => {
    expect(find(all('12-03', progress(), true), 'backyard', 'Dough')).toBeUndefined();
    expect(find(all('12-03', progress(), true), 'lucky-raft', 'Lures')).toBeUndefined();
    expect(find(all('12-03', progress({ 'common-bleak': { caught: false, caughtGlowing: false, bred: true } }), true), 'backyard', 'Dough')?.fish).toBe(1);
    expect(find(all('12-03', progress(), true), 'aquayama', 'Dough')).toEqual(find(all(), 'aquayama', 'Dough'));
  });

  it('sorts by yield, best first', () => {
    const y = all().map(x => x.yield);
    expect(y).toEqual([...y].sort((a, b) => b - a));
  });
});
