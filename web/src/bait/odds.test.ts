import { describe, expect, it } from 'vitest';
import { AREAS, FISH } from '../data';
import type { Area, Fish, Zone } from '../data/types';
import { fmtChance } from '../i18n/format';
import { STAR_WEIGHT } from '../market/profit';
import { emptyProgress, type Progress } from '../progress/schema';
import { lockedFish, lockKey } from '../state/catchable';
import type { Bait, Spot } from '../i18n/dictionaries';
import { baitOdds, bestBait, rowZones, type PlaceOdds } from './odds';

const odds = baitOdds(FISH, AREAS);
const at = (area = '', spot = '', zone: Zone | null = null) => ({ area, spot, zone });

const area = (id: string, over: Partial<Area> = {}): Area => ({ id, name: id, kind: 'area', spots: [], count: 0, open: true, ...over });
const fish = (id: string, over: Partial<Fish> = {}): Fish =>
  ({ ...FISH[0], id, areas: ['x'], spots: {}, zones: undefined, season: 'always', rarity: 3, rarer: undefined, bait: ['Fish', 'Insects'], ...over });

describe('baitOdds', () => {
  it('the bait fewer fish of the same stars take is better, other stars do not matter', () => {
    const o = baitOdds([fish('a'), fish('b', { bait: ['Fish'] }), fish('c', { rarity: 1, bait: ['Insects'] })], [area('x')]).get('a')!;
    expect(o.places).toHaveLength(1);
    expect(o.places[0].odds).toEqual([{ bait: 'Insects', chance: STAR_WEIGHT[3] }, { bait: 'Fish', chance: STAR_WEIGHT[3] / 2 }]);
    expect(bestBait(o).baits).toEqual(['Insects']);
  });

  it('a tie keeps every bait, in the order of the source', () => {
    const o = baitOdds([fish('a', { bait: ['Lures', 'Fish', 'Insects'] }), fish('b', { bait: ['Insects'] })], [area('x')]).get('a')!;
    expect(bestBait(o).baits).toEqual(['Lures', 'Fish']);
  });

  it('fish out of season count too, as on the wiki', () => {
    const o = baitOdds([fish('a'), fish('s', { season: [{ from: '07-01', to: '08-31' }], bait: ['Fish'] })], [area('x')]);
    expect(bestBait(o.get('a')!).baits).toEqual(['Insects']);
    expect(o.get('s')!.places[0].odds[0].chance).toBeCloseTo(STAR_WEIGHT[3] / 2, 12);
  });

  // "Catch chance" on fishao.net/wiki/fish/<id>, read by the user on 2026-12-25; % with two significant digits, best first
  it.each<[number, string, string, Spot | null, [Bait, string][]]>([
    [121, 'Atlantic Herring', 'sibiri-city', null, [['Dough', '58'], ['Insects', '29']]],
    [194, 'Bagrus Bajad', 'backyard', null, [['Meat', '12'], ['Fish', '4.0'], ['Vegetal', '3.9'], ['Dough', '3.9'], ['Insects', '1.5']]],
    [265, 'Ballan Wrasse', 'seagull-harbor', 'Boat', [['Vegetal', '6.7'], ['Insects', '3.4'], ['Fish', '1.1']]],
    [183, 'Dolphin Fish', 'pinheira-beach', 'Pier', [['Lures', '0.84'], ['Fish', '0.24']]],
    [130, 'Atlantic Wolffish', 'seagull-harbor', 'Boat', [['Lures', '0.032'], ['Fish', '0.011']]],
    [129, 'Alligator Gar', 'marshville', null, [['Lures', '0.091'], ['Meat', '0.048'], ['Fish', '0.047']]],
  ])('agrees with the official wiki: #%i %s', (netId, _name, areaId, spot, wiki) => {
    const o = odds.get(FISH.find(f => f.netId === netId)!.id)!;
    const row = o.places.find(p => p.area === areaId && (spot === null ? p.spots === null : p.spots!.includes(spot)))!;
    expect(row.odds).toHaveLength(wiki.length);
    expect(row.odds[0].bait).toBe(wiki[0][0]);
    for (const [bait, pct] of wiki) {
      const half = 0.5 * 10 ** -(pct.split('.')[1]?.length ?? 0);
      expect(Math.abs(row.odds.find(x => x.bait === bait)!.chance * 100 - Number(pct)), bait).toBeLessThanOrEqual(half * (1 + 1e-9));
    }
  });

  it('every fish has a chance above zero on each of its baits, in every place where it bites', () => {
    expect(odds.size).toBe(FISH.length);
    for (const f of FISH) {
      const o = odds.get(f.id)!;
      expect(new Set(o.places.map(p => p.area))).toEqual(new Set(f.areas));
      for (const p of o.places) {
        expect(p.odds.map(x => x.bait).sort()).toEqual([...f.bait].sort());
        expect(p.odds.every(x => x.chance > 0 && x.chance <= STAR_WEIGHT[f.rarity])).toBe(true);
        for (let i = 1; i < p.odds.length; i++) expect(p.odds[i].chance).toBeLessThanOrEqual(p.odds[i - 1].chance * (1 + 1e-9));
      }
      const spots = (a: string) => o.places.filter(p => p.area === a).flatMap(p => p.spots ?? []);
      for (const a of f.areas) expect(spots(a).sort()).toEqual([...(f.spots[a] ?? [])].sort());
    }
  });
});

describe('baitOdds with my locks', () => {
  const mine = (fish: Progress['fish']) => baitOdds(FISH, AREAS, new Set(lockedFish(FISH, { ...emptyProgress(), fish })));
  const row = (o: Map<string, { places: PlaceOdds[] }>, id: string, areaId: string) => o.get(id)!.places.find(p => p.area === areaId)!;
  const chance = (p: PlaceOdds, bait: Bait) => p.odds.find(x => x.bait === bait)!.chance;

  it('a locked fish does not take its part, and shows what it would have once unlocked', () => {
    const pond = [fish('a'), fish('b'), fish('c')];
    const o = baitOdds(pond, [area('x')], new Set([lockKey('x', 'b'), lockKey('x', 'c')]));
    expect(o.get('a')!.places[0]).toMatchObject({ odds: [{ chance: STAR_WEIGHT[3] }, { chance: STAR_WEIGHT[3] }] });
    expect(o.get('a')!.places[0].locked).toBeUndefined();
    // b next to a, not next to c, which is locked too
    expect(o.get('b')!.places[0]).toMatchObject({ locked: true, odds: [{ chance: STAR_WEIGHT[3] / 2 }, { chance: STAR_WEIGHT[3] / 2 }] });
  });

  it('a place where I can catch it comes before a better one where it is still locked', () => {
    const both = fish('a', { areas: ['x', 'y'] });
    const o = baitOdds([both, fish('b')], [area('x'), area('y')], new Set([lockKey('y', 'a')])).get('a')!;
    expect(o.places.map(p => p.area)).toEqual(['x', 'y']);
    expect(o.places[1].odds[0].chance).toBeGreaterThan(o.places[0].odds[0].chance);
    expect(bestBait(o).area).toBe('x');
  });

  it('backyard: only the fish I breed share the water', () => {
    const three = FISH.filter(f => f.areas.includes('backyard') && f.rarity === 3).slice(0, 3);
    const o = mine(Object.fromEntries(three.map(f => [f.id, { caught: false, caughtGlowing: false, bred: true }])));
    for (const f of three) for (const bait of f.bait) {
      const share = three.filter(x => x.bait.includes(bait)).reduce((s, x) => s + 1 / (x.rarer ?? 1), 0);
      expect(chance(row(o, f.id, 'backyard'), bait)).toBeCloseTo(STAR_WEIGHT[3] / (f.rarer ?? 1) / Math.max(1, share), 12);
    }
  });

  it('Palm Island: Jahni’s fish lower the others only once unlocked; places without locks stay as on the wiki', () => {
    const jahni = FISH.filter(f => f.areas.includes('palm-island') && f.unlock?.some(u => u.kind === 'fruits'));
    const none = mine({});
    const all = mine(Object.fromEntries(jahni.map(f => [f.id, { caught: false, caughtGlowing: false, unlocked: true }])));
    const goby = FISH.find(f => f.names.en === 'Broad-Barred Goby')!;
    const zoneA = (o: typeof odds) => o.get(goby.id)!.places.find(p => p.area === 'palm-island' && p.spots!.includes('Zone A'))!;
    expect(chance(zoneA(none), 'Dough')).toBeCloseTo(0.24, 9);
    expect(chance(zoneA(all), 'Dough')).toBeCloseTo(0.12, 9);
    for (const f of FISH) for (const p of odds.get(f.id)!.places) {
      if (['palm-island', 'backyard', 'club', 'lucky-raft', 'lost-valley-2'].includes(p.area) || f.unlock) continue;
      const q = none.get(f.id)!.places.find(x => x.area === p.area && String(x.spots) === String(p.spots))!;
      expect(q.odds).toEqual(p.odds);
    }
  });
});

describe('fmtChance', () => {
  it('keeps two significant digits', () => {
    expect(fmtChance(0.58, 'en')).toBe('58%');
    expect(fmtChance(0.0335, 'cs')).toMatch(/^3,[34]\s%$/);
    expect(fmtChance(0.00024, 'en')).toBe('0.024%');
  });
});

describe('bestBait', () => {
  it('follows the picked area: pike takes fish in Laketown, lures in Marshville', () => {
    const pike = odds.get('pike')!;
    expect(bestBait(pike, at('laketown'))).toMatchObject({ area: 'laketown', baits: ['Fish'] });
    expect(bestBait(pike, at('marshville'))).toMatchObject({ area: 'marshville', baits: ['Lures'] });
    expect(bestBait(pike)).toEqual(bestBait(pike, at('marshville')));
    // not there at all: the best place anywhere
    expect(bestBait(pike, at('aquayama'))).toEqual(bestBait(pike));
  });

  it('follows a picked zone and spot', () => {
    const f = FISH.find(x => x.areas.includes('palm-island') && odds.get(x.id)!.places.filter(p => p.area === 'palm-island').length > 1)!;
    for (const row of odds.get(f.id)!.places.filter(p => p.area === 'palm-island')) {
      const z = rowZones(row)!;
      expect(bestBait(odds.get(f.id)!, at('palm-island', '', z[0])).spots).toEqual(row.spots);
    }
    const pier = FISH.find(x => x.spots['pinheira-beach']?.includes('Pier'))!;
    expect(bestBait(odds.get(pier.id)!, at('pinheira-beach', 'pinheira-beach:Pier')).spots).toEqual(['Pier']);
  });
});
