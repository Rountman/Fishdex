import { describe, expect, it } from 'vitest';
import { AREAS, FISH } from '../data';
import type { Area, Fish, Zone } from '../data/types';
import { fmtChance } from '../i18n/format';
import { STAR_WEIGHT } from '../market/profit';
import type { Bait, Spot } from '../i18n/dictionaries';
import { baitOdds, bestBait, rowZones } from './odds';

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
