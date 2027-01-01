import { describe, expect, it } from 'vitest';
import { FISH } from '../data';
import type { Inventory } from '../game/bridge';
import { heldByFish, inventoryRows, inventorySummary, moodOf, normalValue } from './inventory';
import { tradeOf } from './trade';

const BY_NET = new Map(FISH.map(f => [f.netId, f]));
const fish = (id: string) => FISH.find(f => f.id === id)!;
const carp = fish('common-carp');
const inv = (items: Inventory['items']): Inventory => ({ at: 1, items });

describe('normalValue', () => {
  it('is 1.5× the base price (the top of our estimate is 1.95×), glowing 3×', () => {
    const n = normalValue(carp, false)!;
    expect(n).toBeCloseTo((carp.price!.max / 1.95) * 1.5);
    expect(normalValue(carp, true)).toBeCloseTo(n * 3);
    expect(normalValue({ price: undefined }, false)).toBeNull();
  });
});

describe('moodOf', () => {
  it('says dear from 110 %, cheap up to 90 %', () => {
    expect([89, 90, 91, 109, 110, 130].map(moodOf)).toEqual(['low', 'low', 'normal', 'normal', 'high', 'high']);
  });
});

describe('inventoryRows', () => {
  const trade = tradeOf(carp, 90)!;

  it('joins by fishao.net id, the biggest sum first, unknown fish left out', () => {
    const rows = inventoryRows(inv([
      { netId: carp.netId, glowing: false, count: 2, worth: 10 },
      { netId: carp.netId, glowing: true, count: 1, worth: 100 },
      { netId: 999999, glowing: false, count: 5, worth: 1000 },
    ]), BY_NET, 90);
    expect(rows.map(r => [r.fish.id, r.glowing, r.total])).toEqual([['common-carp', true, 100], ['common-carp', false, 20]]);
  });

  it('colours by the trading price (glowing 3×) and words by the normal value', () => {
    const [r] = inventoryRows(inv([{ netId: carp.netId, glowing: false, count: 1, worth: trade.price }]), BY_NET, 90);
    expect(r.good).toBe(true);
    expect(r.trade).toBe(trade.price);
    expect(r.pct).toBe(Math.round((trade.price / normalValue(carp, false)!) * 100));
    const [g] = inventoryRows(inv([{ netId: carp.netId, glowing: true, count: 1, worth: trade.shiny - 1 }]), BY_NET, 90);
    expect(g.trade).toBe(trade.shiny);
    expect(g.good).toBe(false);
  });

  it('has no colour with the trading price off, and nothing to say without a price', () => {
    const [off] = inventoryRows(inv([{ netId: carp.netId, glowing: false, count: 3, worth: 15 }]), BY_NET, null);
    expect([off.good, off.trade, off.total]).toEqual([null, null, 45]);
    const [none] = inventoryRows(inv([{ netId: carp.netId, glowing: false, count: 3, worth: null }]), BY_NET, 90);
    expect([none.good, none.pct, none.mood, none.total]).toEqual([null, null, null, 0]);
  });

  it('takes the price from the log or from the market, whichever is newer', () => {
    const DAY = 86_400_000;
    const held: Inventory = { at: 10 * DAY, items: [{ netId: carp.netId, glowing: false, count: 2, worth: 10 }, { netId: carp.netId, glowing: true, count: 1, worth: 30 }] };
    const market = (checkedAt: number) => ({ seenAt: checkedAt, checkedAt, prices: { [carp.netId]: [14, 42, 0] as [number, number, number] } });
    const see = (m: ReturnType<typeof market> | null, now = 12 * DAY) => inventoryRows(held, BY_NET, 90, m, now).map(r => [r.glowing, r.worth, r.total, r.src, r.today]);
    expect(see(market(12 * DAY))).toEqual([[true, 42, 42, 'market', true], [false, 14, 28, 'market', true]]);
    // prices sent before the log ended are older than what the game itself said
    expect(see(market(9 * DAY))).toEqual([[true, 30, 30, 'log', false], [false, 10, 20, 'log', false]]);
    expect(see(null, 10 * DAY)[0]).toEqual([true, 30, 30, 'log', true]);
    // a fish the market does not list keeps the log's price
    expect(inventoryRows(held, BY_NET, 90, { ...market(12 * DAY), prices: {} }, 12 * DAY)[0].src).toBe('log');
  });

  it('is empty without an inventory', () => {
    expect(inventoryRows(null, BY_NET, 90)).toEqual([]);
  });
});

describe('inventorySummary / heldByFish', () => {
  it('adds up the pieces, the sum and what pays to sell', () => {
    const rows = inventoryRows(inv([
      { netId: carp.netId, glowing: false, count: 2, worth: 1 },
      { netId: carp.netId, glowing: true, count: 1, worth: 100000 },
    ]), BY_NET, 90);
    expect(inventorySummary(rows)).toEqual({ kinds: 2, count: 3, total: 100002, goodKinds: 1, goodTotal: 100000, compared: true, fromLog: 2 });
    const held = heldByFish(rows).get('common-carp')!;
    expect([held.plain?.count, held.glow?.count]).toEqual([2, 1]);
  });
});
