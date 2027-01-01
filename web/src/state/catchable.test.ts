import { describe, expect, it } from 'vitest';
import { FISH, FURNITURE } from '../data';
import { unlockArea } from '../data/types';
import { emptyProgress, type Progress } from '../progress/schema';
import { inAreas, parseAreaList, serializeAreaList } from './areaList';
import { canCatch, lockedFish, lockKey, setComplete } from './catchable';

const progress = (fish: Progress['fish']): Progress => ({ ...emptyProgress(), fish });
const yard = FISH.find(f => f.areas.includes('backyard'))!;
const club = FISH.find(f => f.areas.includes('club'))!;
const open = FISH.find(f => !f.areas.includes('backyard') && !f.areas.includes('club') && !f.unlock)!;

describe('canCatch', () => {
  it('lets anyone catch fish outside the backyard and the club', () => {
    expect(canCatch(open, progress({}))).toBe(true);
  });
  it('needs a backyard fish bred behind the house', () => {
    expect(canCatch(yard, progress({}))).toBe(false);
    expect(canCatch(yard, progress({ [yard.id]: { caught: true, caughtGlowing: true } }))).toBe(false);
    expect(canCatch(yard, progress({ [yard.id]: { caught: false, caughtGlowing: false, bred: true } }))).toBe(true);
  });
  it('needs a club fish unlocked', () => {
    expect(canCatch(club, progress({}))).toBe(false);
    expect(canCatch(club, progress({ [club.id]: { caught: false, caughtGlowing: false, unlocked: true } }))).toBe(true);
  });
  it('needs a Lucky Raft fish unlocked, unless it bites elsewhere too', () => {
    const raft = FISH.find(f => f.areas.length === 1 && f.areas[0] === 'lucky-raft')!;
    expect(canCatch(raft, progress({}))).toBe(false);
    expect(canCatch(raft, progress({ [raft.id]: { caught: false, caughtGlowing: false, unlocked: true } }))).toBe(true);
    const barracuda = FISH.find(f => f.areas.includes('lucky-raft') && f.areas.length > 1)!;
    expect(canCatch(barracuda, progress({}))).toBe(true);
  });
  it('needs only Jahni\'s fruit fish unlocked on Palm Island', () => {
    const fruit = FISH.find(f => f.areas.includes('palm-island') && f.unlock?.some(u => u.kind === 'fruits'))!;
    const free = FISH.find(f => f.areas.includes('palm-island') && !f.unlock?.some(u => u.kind === 'fruits'))!;
    expect(canCatch(fruit, progress({}))).toBe(false);
    expect(canCatch(fruit, progress({ [fruit.id]: { caught: false, caughtGlowing: false, unlocked: true } }))).toBe(true);
    expect(canCatch(free, progress({}))).toBe(true);
    expect(unlockArea(fruit)).toBe('palm-island');
    expect(unlockArea(free)).toBeNull();
  });
  it('needs all five fossils for a Lost Valley 2 fossil fish', () => {
    const fossil = FISH.find(f => f.unlock?.some(u => u.kind === 'fossils'))!;
    expect(fossil.areas).toEqual(['lost-valley-2']);
    expect(canCatch(fossil, progress({}))).toBe(false);
    expect(canCatch(fossil, progress({ [fossil.id]: { caught: true, caughtGlowing: false, fossils: ['A', 'B', 'C', 'D'] } }))).toBe(false);
    expect(canCatch(fossil, progress({ [fossil.id]: { caught: false, caughtGlowing: false, fossils: ['A', 'B', 'C', 'D', 'E'] } }))).toBe(true);
  });
  it('needs the whole furniture set for a factory fish', () => {
    const factory = FISH.find(f => f.unlock?.some(u => u.kind === 'set'))!;
    const set = factory.unlock!.find(u => u.kind === 'set')!;
    const items = FURNITURE.filter(i => set.kind === 'set' && i.collection === set.set);
    expect(items.length).toBeGreaterThan(0);
    const owned = (ids: string[]) => ({ ...emptyProgress(), furniture: Object.fromEntries(ids.map(id => [id, { owned: true }])) });
    expect(canCatch(factory, owned(items.slice(1).map(i => i.id)))).toBe(false);
    expect(canCatch(factory, owned(items.map(i => i.id)))).toBe(true);
    expect(setComplete(set.kind === 'set' ? set.set : '', owned([]))).toBe(false);
    expect(setComplete('no-such-set', owned([]))).toBe(false);
  });
});

describe('lockedFish', () => {
  it('lists fish × area, so a fish open elsewhere is locked only where it has the lock', () => {
    const barracuda = FISH.find(f => f.areas.includes('lucky-raft') && f.areas.length > 1)!;
    const elsewhere = barracuda.areas.find(a => a !== 'lucky-raft')!;
    const locked = lockedFish(FISH, progress({}));
    expect(locked).toContain(lockKey('lucky-raft', barracuda.id));
    expect(locked).not.toContain(lockKey(elsewhere, barracuda.id));
    expect(lockedFish(FISH, progress({ [barracuda.id]: { caught: false, caughtGlowing: false, unlocked: true } })))
      .not.toContain(lockKey('lucky-raft', barracuda.id));
  });
  it('catching a fish does not move any lock', () => {
    expect(lockedFish(FISH, progress({ [yard.id]: { caught: true, caughtGlowing: true } }))).toEqual(lockedFish(FISH, progress({})));
  });
});

describe('area list in the URL', () => {
  const areas = [{ id: 'laketown' }, { id: 'rio-tropical' }, { id: 'club' }];
  it('keeps known ids in data order, once', () => {
    expect(parseAreaList('club,laketown,nowhere,club', areas)).toEqual(['laketown', 'club']);
    expect(parseAreaList('rio-tropical', areas)).toEqual(['rio-tropical']);
    expect(parseAreaList(null, areas)).toEqual([]);
    expect(parseAreaList(' , ', areas)).toEqual([]);
  });
  it('round-trips and drops an empty selection', () => {
    expect(serializeAreaList(['laketown', 'club'])).toBe('laketown,club');
    expect(serializeAreaList([])).toBeNull();
  });
  it('matches any selected area, everything when none', () => {
    expect(inAreas(['laketown', 'marshville'], [])).toBe(true);
    expect(inAreas(['laketown', 'marshville'], ['club', 'marshville'])).toBe(true);
    expect(inAreas(['laketown'], ['club'])).toBe(false);
  });
});
