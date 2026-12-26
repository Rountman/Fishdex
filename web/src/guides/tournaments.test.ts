import { describe, expect, it } from 'vitest';
import { AREAS, FISH } from '../data';
import { BAITS, type Bait } from '../i18n/dictionaries';
import { waterFish } from '../market/profit';
import { CAST, estimate, EXP, LUCK, luckOf, MINUTES, MORAY_LUCK_STEP, MORAY_SPECIES, MORAY_STEPS, odds, PLAN, tournamentFish, TOURNAMENTS, type Tournament } from './tournaments';

const area = (id: Tournament) => AREAS.find(a => a.id === id)!;
const usable = (id: Tournament) => (Object.keys(BAITS) as Bait[]).filter(b => odds(waterFish(FISH, area(id), null), b, null).length);

describe('tournament plan', () => {
  it('knows the 4 tournaments of the data and their 77 fish', () => {
    expect(AREAS.filter(a => a.kind === 'tournament').map(a => a.id).sort()).toEqual([...TOURNAMENTS].sort());
    expect(tournamentFish(FISH)).toHaveLength(77);
  });

  it.each(['boat-on-sea-tournament', 'lake-run-tournament', 'race-magic-15-tournament'] as const)('%s: exactly the best baits, with or without luck', id => {
    for (const luck of [null, 'luck1', 'luck2'] as const) {
      const sign = id === 'race-magic-15-tournament' ? -1 : 1; // minutes: less is better
      const all = usable(id).map(b => ({ b, v: sign * estimate(FISH, area(id), b, luck, 'fast') }));
      const top = Math.max(...all.map(x => x.v));
      expect(all.filter(x => top - x.v < 1e-9 * Math.abs(top)).map(x => x.b).sort()).toEqual([...PLAN[id].baits].sort());
    }
  });

  it('Boat on Sea: the best baits do not hang on our guess of the 5★ EXP', () => {
    const water = waterFish(FISH, area('boat-on-sea-tournament'), null);
    for (const five of [500, 1000, 2500]) for (const luck of [null, 'luck1', 'luck2'] as const) {
      const perMinute = (b: Bait) => {
        const o = odds(water, b, luck);
        const hit = o.reduce((s, x) => s + x.chance, 0);
        return o.reduce((s, x) => s + x.chance * (x.fish.rarity === 5 ? five : EXP[x.fish.rarity]), 0) / (hit * CAST.fast.bite + (1 - hit) * CAST.fast.miss);
      };
      const all = usable('boat-on-sea-tournament').map(b => ({ b, v: perMinute(b) }));
      const top = Math.max(...all.map(x => x.v));
      expect(all.filter(x => top - x.v < 1e-9 * top).map(x => x.b).sort()).toEqual([...PLAN['boat-on-sea-tournament'].baits].sort());
    }
  });

  it('one Luck Potion II beats one Luck Potion I at Boat on Sea, the other way round at Lake Run', () => {
    const gain = (id: Tournament) => estimate(FISH, area(id), PLAN[id].baits[0], 'luck2', 'fast') - estimate(FISH, area(id), PLAN[id].baits[0], 'luck1', 'fast');
    expect(gain('boat-on-sea-tournament')).toBeGreaterThan(0);
    expect(gain('lake-run-tournament')).toBeLessThan(0);
    expect([luckOf('boat-on-sea-tournament'), luckOf('lake-run-tournament')]).toEqual(['luck2', 'luck1']);
  });

  it('the numbers in the texts hold', () => {
    const lake = (b: Bait) => estimate(FISH, area('lake-run-tournament'), b, luckOf('lake-run-tournament'), 'fast');
    expect(1 - lake('Lures') / lake('Fish')).toBeCloseTo(0.08, 2);
    const longest = (b: Bait) => Math.max(...odds(waterFish(FISH, area('race-magic-15-tournament'), null), b, null).map(o => o.fish.size!.max));
    expect(longest('Insects')).toBeLessThan(100);
    expect(longest('Lures')).toBeGreaterThan(100);
  });
});

describe('Moray steps', () => {
  const water = (zone: string) => FISH.filter(f => f.areas.includes('moray-tournament') && f.zones?.includes(zone as 'A'));

  it('every fish of a step bites there on that bait', () => {
    for (const s of MORAY_STEPS) {
      const here = odds(water(s.zone), s.bait, null).map(o => o.fish.id);
      for (const id of s.fish) expect(here).toContain(id);
    }
  });

  // 25 s to walk to another zone, 4 s to change the bait (assumed; 60 s takes about 0.1 species)
  it.each([['plain', null], ['luck', luckOf('moray-tournament')]] as const)('catches about as many species as the table says (%s)', (key, luck) => {
    let seed = 1;
    const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
    const runs = 4000;
    let species = 0;
    const steps = MORAY_STEPS.map(s => ({ ...s, plain: odds(water(s.zone), s.bait, null), lucky: odds(water(s.zone), s.bait, luck) }));
    for (let r = 0; r < runs; r++) {
      const got = new Set<string>();
      let left = MINUTES * 60;
      let until = Infinity; // the potion works from here down to `until` seconds left
      steps.forEach((s, i) => {
        if (i) left -= steps[i - 1].zone === s.zone ? 4 : 25;
        if (luck && i === MORAY_LUCK_STEP) until = left - LUCK[luck].minutes * 60;
        const last = i === steps.length - 1;
        for (let n = 0; left > 0 && (s.max === null || n < s.max) && (last || !s.fish.every(f => got.has(f))); n++) {
          let u = random();
          const hit = (left > until ? s.lucky : s.plain).find(o => (u -= o.chance) < 0);
          if (hit) got.add(hit.fish.id);
          left -= hit ? CAST.fast.bite : CAST.fast.miss;
        }
      });
      species += got.size;
    }
    expect(Math.abs(species / runs - MORAY_SPECIES[key])).toBeLessThan(0.5);
  });
});
