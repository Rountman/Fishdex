import { describe, expect, it } from 'vitest';
import { FISH, FRUIT_REWARDS, FURNITURE } from '../data';
import { emptyProgress, type Progress } from '../progress/schema';
import {
  DEFAULT_GUIDES, fossilCounts, fossilFish, fossilState, fruitCounts, fruitFish, fruitRows, guidesTotals, parseGuides,
  piecesFound, serializeGuides, setFish,
} from './guides';

const progress = (fish: Progress['fish'] = {}, furniture: Progress['furniture'] = {}): Progress => ({ ...emptyProgress(), fish, furniture });
const ALL = ['A', 'B', 'C', 'D', 'E'] as const;

describe('Guides URL', () => {
  it('reads known values and falls back to the defaults', () => {
    expect(parseGuides(new URLSearchParams(''))).toEqual(DEFAULT_GUIDES);
    expect(parseGuides(new URLSearchParams('gsec=fossils&gfos=started'))).toEqual({ ...DEFAULT_GUIDES, sec: 'fossils', fossil: 'started' });
    expect(parseGuides(new URLSearchParams('gfruit=Kiwi&ghide=1'))).toEqual({ ...DEFAULT_GUIDES, fruit: 'Kiwi', hide: true });
    expect(parseGuides(new URLSearchParams('gsec=nope&gfruit=Apple&gfos=x'))).toEqual(DEFAULT_GUIDES);
  });
  it('writes only what differs from the defaults, only on the tab and for its section', () => {
    const g = { sec: 'fossils', fruit: 'Kiwi', hide: true, fossil: 'done' } as const;
    expect(serializeGuides(g, true)).toEqual({ gsec: 'fossils', gfruit: null, ghide: null, gfos: 'done' });
    expect(serializeGuides({ ...g, sec: 'fruits' }, true)).toEqual({ gsec: null, gfruit: 'Kiwi', ghide: '1', gfos: null });
    expect(serializeGuides(g, false)).toEqual({ gsec: null, gfruit: null, ghide: null, gfos: null });
  });
});

describe('fruit combos', () => {
  const rows = fruitFish(FISH);
  it('has Jahni\'s 18 fish (fishao.net) and 5 other rewards (fishaofunwiki)', () => {
    expect(rows).toHaveLength(18);
    expect(rows.every(r => r.fruits.length === 3 && r.fish.areas.includes('palm-island'))).toBe(true);
    expect(FRUIT_REWARDS).toHaveLength(5);
    // no combo is both a fish and another reward
    const fishKeys = new Set(rows.map(r => r.fruits.join()));
    expect(FRUIT_REWARDS.some(r => fishKeys.has(r.fruits.join()))).toBe(false);
  });
  it('filters by fruit and hides unlocked fish', () => {
    const kiwi = fruitRows(rows, FRUIT_REWARDS, { ...DEFAULT_GUIDES, fruit: 'Kiwi' }, progress(), 'cs');
    expect(kiwi.fish.length).toBeGreaterThan(0);
    expect(kiwi.fish.every(r => r.fruits.includes('Kiwi'))).toBe(true);
    expect(kiwi.other.map(r => r.title)).toEqual(['500 Fishbucks']);
    const first = rows[0].fish.id;
    const hidden = fruitRows(rows, FRUIT_REWARDS, { ...DEFAULT_GUIDES, hide: true }, progress({ [first]: { caught: false, caughtGlowing: false, unlocked: true } }), 'cs');
    expect(hidden.fish.some(r => r.fish.id === first)).toBe(false);
    expect(hidden.fish).toHaveLength(17);
  });
  it('sorts strongest first, like the journal', () => {
    const { fish } = fruitRows(rows, FRUIT_REWARDS, DEFAULT_GUIDES, progress(), 'cs');
    for (let i = 1; i < fish.length; i++) expect(fish[i - 1].fish.rarity).toBeGreaterThanOrEqual(fish[i].fish.rarity);
  });
  it('counts fish rows per fruit, with the hide switch', () => {
    const all = fruitCounts(rows, DEFAULT_GUIDES, progress());
    expect([...all.values()].reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(18);
    const allUnlocked = progress(Object.fromEntries(rows.map(r => [r.fish.id, { caught: false, caughtGlowing: false, unlocked: true }])));
    expect(fruitCounts(rows, { ...DEFAULT_GUIDES, hide: true }, allUnlocked).size).toBe(0);
  });
});

describe('fossils', () => {
  const list = fossilFish(FISH);
  it('has the 45 Lost Valley 2 fish', () => {
    expect(list).toHaveLength(45);
    expect(list.every(f => f.areas.length === 1 && f.areas[0] === 'lost-valley-2')).toBe(true);
  });
  it('tells none / started / done and counts pieces', () => {
    const [a, b] = list;
    const p = progress({ [a.id]: { caught: false, caughtGlowing: false, fossils: [...ALL] }, [b.id]: { caught: true, caughtGlowing: false, fossils: ['B'] } });
    expect(fossilState(a, p)).toBe('done');
    expect(fossilState(b, p)).toBe('started');
    expect(fossilState(list[2], p)).toBe('none');
    expect(fossilCounts(list, p)).toEqual({ all: 45, none: 43, started: 1, done: 1 });
    expect(piecesFound(list, p)).toBe(6);
  });
});

describe('factory sets', () => {
  it('pairs the 5 factory fish with their furniture set and counts owned pieces', () => {
    const rows = setFish(FISH, FURNITURE, progress(), 'cs');
    expect(rows).toHaveLength(5);
    expect(rows.every(r => r.items.length > 0 && r.owned === 0 && !r.done)).toBe(true);
    const r = rows[0];
    const owned = Object.fromEntries(r.items.map(i => [i.id, { owned: true }]));
    const full = setFish(FISH, FURNITURE, progress({}, owned), 'cs').find(x => x.fish.id === r.fish.id)!;
    expect(full.done).toBe(true);
    expect(full.owned).toBe(r.items.length);
  });
});

describe('totals for the index', () => {
  it('counts unlocked fruit fish, complete fossil sets and complete furniture sets', () => {
    expect(guidesTotals(FISH, FURNITURE, progress())).toEqual({
      fruits: { done: 0, total: 18 }, fossils: { done: 0, total: 45 }, sets: { done: 0, total: 5 }, tournaments: { done: 0, total: 77 },
    });
    const fossil = fossilFish(FISH)[0];
    const fruit = fruitFish(FISH)[0].fish;
    const t = guidesTotals(FISH, FURNITURE, progress({
      [fossil.id]: { caught: false, caughtGlowing: false, fossils: [...ALL] },
      [fruit.id]: { caught: false, caughtGlowing: false, unlocked: true },
    }));
    expect(t.fruits.done).toBe(1);
    expect(t.fossils.done).toBe(1);
  });
});
