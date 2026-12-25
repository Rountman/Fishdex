import { describe, expect, it } from 'vitest';
import { FISH } from '../data';
import { unlockArea } from '../data/types';
import { emptyProgress, type Progress } from '../progress/schema';
import { inAreas, parseAreaList, serializeAreaList } from './areaList';
import { canCatch } from './catchable';

const progress = (fish: Progress['fish']): Progress => ({ ...emptyProgress(), fish });
const yard = FISH.find(f => f.areas.includes('backyard'))!;
const club = FISH.find(f => f.areas.includes('club'))!;
const open = FISH.find(f => !f.areas.includes('backyard') && !f.areas.includes('club'))!;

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
