import { describe, expect, it } from 'vitest';
import { AREAS, FISH } from '../data';
import type { Fish, Zone } from '../data/types';
import { BAITS, type Bait } from '../i18n/dictionaries';
import { waterFish } from '../market/profit';
import {
  biggest, CAST, estimate, EXP, LUCK, luckAt, MINUTES, MORAY_LUCK_STEP, MORAY_SPECIES, MORAY_STEPS, morayWater, odds, PLAN,
  potionsOf, tournamentFish, TOURNAMENTS, type Luck, type MorayStep, type Tournament,
} from './tournaments';

const area = (id: Tournament) => AREAS.find(a => a.id === id)!;
const [BOAT, LAKE, RACE, MORAY] = TOURNAMENTS;
const usable = (id: Tournament) => (Object.keys(BAITS) as Bait[]).filter(b => odds(waterFish(FISH, area(id), null), b, null).length);
/** What a player would take: nothing, one, two in a row, one of the stronger. */
const LUCKS: Luck[][] = [[], ['luck1'], ['luck1', 'luck1'], ['luck2']];
const fast = (id: Tournament, bait: Bait, luck: readonly Luck[]) => estimate(FISH, area(id), bait, luck, 'fast');

/** Numbers 0–1, the same ones every run. */
function dice(seed: number) {
  let a = seed;
  return () => ((a = (a * 48271) % 2147483647) / 2147483647);
}

// "Catch chance" on fishao.net/wiki/fish/<id>, read by the user on 2026-12-26: "1 in N" without a potion → with it.
// The wiki rounds twice: the chance to two digits in per cent (1.12 % → 1.1 %), then N to two digits (90.9 → 91). Copied
// here, all 19 readings come out exactly. Compared with the bare chance they are up to 3 % off, so without that
// rounding the potions would need a tolerance of about 5 % and different multipliers for different baits.
describe('luck potions on the official wiki', () => {
  const oneIn = (chance: number) => {
    const two = (n: number) => Number(n.toPrecision(2));
    return two(100 / two(chance * 100 * (1 + 1e-9))); // 3.35 % is just under 3.35 as a float
  };

  it.each<[number, string, Luck, Tournament, Zone | null, [Bait, number, number][]]>([
    [169, 'Red Scorpionfish', 'luck2', BOAT, null, [['Lures', 1000, 170], ['Insects', 3100, 530], ['Fish', 3600, 590]]],
    [52, 'Atlantic Bluefin Tuna', 'luck2', BOAT, null, [['Lures', 120, 59], ['Fish', 180, 91]]],
    [177, 'Mekong Giant Catfish', 'luck2', LAKE, null, [['Meat', 59, 29], ['Fish', 120, 59], ['Vegetal', 120, 59], ['Insects', 120, 59], ['Dough', 120, 59]]],
    [508, 'Fangtooth Moray', 'luck2', MORAY, 'H', [['Insects', 120, 59], ['Meat', 120, 59]]],
    [109, 'Peacock Bass', 'luck1', LAKE, null, [['Fish', 15, 7.7], ['Lures', 15, 7.7]]],
    [149, 'Weever Fish', 'luck1', BOAT, null, [['Insects', 15, 7.7], ['Dough', 29, 15], ['Fish', 45, 22], ['Vegetal', 45, 22]]],
    [500, 'Zebra Moray', 'luck1', MORAY, 'D', [['Insects', 29, 15]]],
  ])('#%i %s with %s', (netId, name, luck, id, zone, readings) => {
    const fish = FISH.find(f => f.netId === netId)!;
    expect(fish.names.en).toBe(name);
    const water = zone ? morayWater(FISH, zone) : waterFish(FISH, area(id), null);
    const chance = (bait: Bait, l: Luck | null) => odds(water, bait, l).find(o => o.fish === fish)!.chance;
    expect(readings.map(([bait]) => [bait, oneIn(chance(bait, null)), oneIn(chance(bait, luck))])).toEqual(readings);
  });

  it('the EXP of a 5★ fish follows the wiki ranges: 690–1350 against 124–243 of a 4★ one', () => {
    expect(Math.abs(EXP[5] / EXP[4] / ((690 + 1350) / (124 + 243)) - 1)).toBeLessThan(0.01);
  });
});

describe('tournament plan', () => {
  it('knows the 4 tournaments of the data and their 77 fish', () => {
    expect(AREAS.filter(a => a.kind === 'tournament').map(a => a.id).sort()).toEqual([...TOURNAMENTS].sort());
    expect(tournamentFish(FISH)).toHaveLength(77);
  });

  it.each([BOAT, LAKE, RACE])('%s: exactly the best baits, with any luck potions', id => {
    for (const luck of LUCKS) {
      const sign = id === RACE ? -1 : 1; // minutes: less is better
      const all = usable(id).map(b => ({ b, v: sign * fast(id, b, luck) }));
      const top = Math.max(...all.map(x => x.v));
      expect(all.filter(x => top - x.v < 1e-9 * Math.abs(top)).map(x => x.b).sort()).toEqual([...PLAN[id].baits].sort());
    }
  });

  it('Boat on Sea: the best baits do not hang on the worked out 5★ EXP', () => {
    const all = waterFish(FISH, area(BOAT), null);
    // By day any value will do. With the 4★ sharks of the night (21:00–06:00) and Luck Potion II shark bait would win from
    // about 1 190 EXP up, 10 % over our figure, but the plan's rod does not hold sharks of 5 to 20 metres.
    const day = all.filter(f => f.time === 'always');
    const cases = [...[500, 690, 1080, 1150].map(five => [all, five] as const), ...[500, 1080, 1350, 2500].map(five => [day, five] as const)];
    for (const [water, five] of cases) for (const luck of [null, 'luck1', 'luck2'] as const) {
      const perSecond = (b: Bait) => {
        const o = odds(water, b, luck);
        const hit = o.reduce((s, x) => s + x.chance, 0);
        return o.reduce((s, x) => s + x.chance * (x.fish.rarity === 5 ? five : EXP[x.fish.rarity]), 0) / (hit * CAST.fast.bite + (1 - hit) * CAST.fast.miss);
      };
      const values = usable(BOAT).filter(b => odds(water, b, null).length).map(b => ({ b, v: perSecond(b) }));
      const top = Math.max(...values.map(x => x.v));
      expect(values.filter(x => top - x.v < 1e-9 * top).map(x => x.b).sort()).toEqual([...PLAN[BOAT].baits].sort());
    }
  });

  it.each([BOAT, LAKE])('%s: no other luck potions do better', id => {
    const [bait] = PLAN[id].baits;
    const best = [...LUCKS].sort((a, b) => fast(id, bait, b) - fast(id, bait, a))[0];
    expect(PLAN[id].luck).toEqual(best);
  });

  it('the estimates: Boat on Sea EXP and Lake Run cm without, with one, two Luck Potions I and one II', () => {
    const near = (got: number[], want: number[]) => got.forEach((g, i) => expect(Math.abs(g / want[i] - 1)).toBeLessThan(0.01));
    near(LUCKS.map(l => fast(BOAT, 'Lures', l)), [1140, 1356, 1449, 1606]);
    near(LUCKS.map(l => fast(LAKE, 'Fish', l)), [1643, 1903, 2014, 1750]);
  });

  it('potions run one after another', () => {
    expect([0, 6.9, 7, 13.9, 14].map(m => luckAt(m, ['luck1', 'luck1']))).toEqual(['luck1', 'luck1', 'luck1', 'luck1', null]);
    expect(luckAt(0, [])).toBeNull();
    expect(potionsOf(MORAY)).toEqual([{ potion: 'luck1', count: 2 }, { potion: 'watch', count: 1 }, { potion: 'radar', count: 1 }]);
    expect(potionsOf(RACE).map(p => p.potion)).toEqual(['watch', 'radar']);
    expect(TOURNAMENTS.map(id => PLAN[id].optional)).toEqual(['shiny', undefined, 'luck1', undefined]);
  });

  it('the strength holds every fish of the plan but the ones named next to it', () => {
    const of = (id: Tournament) => {
      const { holds, over } = biggest(FISH, area(id));
      expect(PLAN[id].strength - holds.size!.max).toBeGreaterThanOrEqual(0);
      expect(PLAN[id].strength - holds.size!.max).toBeLessThan(5);
      return [holds.id, holds.size!.max, over && [over.fish.id, over.fish.size!.max, over.baits]];
    };
    expect(of(BOAT)).toEqual(['atlantic-bluefin-tuna', 458, ['giant-oarfish', 1756, ['Fish']]]);
    expect(of(LAKE)).toEqual(['mekong-giant-catfish', 320, null]);
    expect(of(RACE)).toEqual(['tiger-trout', 93, ['gar', 200, ['Lures', 'Fish']]]);
    expect(of(MORAY)).toEqual(['spotted-moray', 196, ['green-moray', 253, ['Insects', 'Lures']]]);
  });

  it('the numbers in the texts hold', () => {
    expect(1 - fast(LAKE, 'Lures', PLAN[LAKE].luck) / fast(LAKE, 'Fish', PLAN[LAKE].luck)).toBeCloseTo(0.08, 2);
    const saved = 60 * (fast(RACE, 'Insects', []) - fast(RACE, 'Insects', ['luck1']));
    expect(Math.round(saved)).toBe(8);
    expect(fast(RACE, 'Insects', [])).toBeLessThan(LUCK.luck1.minutes);
    // the potion brings more 3★ and 4★ fish; it would save nothing if each of them took this much longer to land
    const rare = (luck: Luck | null) => {
      const o = odds(waterFish(FISH, area(RACE), null), 'Insects', luck);
      const share = (list: typeof o) => list.reduce((s, x) => s + x.chance, 0);
      return 15 * share(o.filter(x => x.fish.rarity > 2)) / share(o);
    };
    expect(saved / (rare('luck1') - rare(null))).toBeCloseTo(6.7, 1);
    // Shiny potion x4: 10 of 95 bites glowed against 21 of 647, or four times those 21 of 647; a glowing fish counts twice
    const usual = 21 / 647;
    expect([10 / 95, 4 * usual].map(p => Math.round(100 * ((1 + p) / (1 + usual) - 1)))).toEqual([7, 9]);
  });

  // The open question of CLAUDE.md: in the game Luck Potion II seemed to raise 4★ more than the wiki says.
  it('Lake Run: Luck Potion II would beat two Luck Potions I if it raised 4★ about 5.1 times', () => {
    const cm = (four: number) => {
      const o = odds(waterFish(FISH, area(LAKE), null), 'Fish', 'luck2').map(x => ({ ...x, chance: x.chance * (x.fish.rarity === 4 ? four / LUCK.luck2.boost[4]! : 1) }));
      const hit = o.reduce((s, x) => s + x.chance, 0);
      return o.reduce((s, x) => s + x.chance * x.fish.size!.avg * 1.2, 0) / (hit * CAST.fast.bite + (1 - hit) * CAST.fast.miss) * MINUTES[LAKE] * 60;
    };
    expect(cm(2)).toBeCloseTo(fast(LAKE, 'Fish', ['luck2']), 6);
    expect(cm(5)).toBeLessThan(fast(LAKE, 'Fish', ['luck1', 'luck1']));
    expect(cm(5.1)).toBeGreaterThan(fast(LAKE, 'Fish', ['luck1', 'luck1']));
  });

  // The average alone would hide it: Luck Potion II wins thanks to a rare 5★ fish, a usual tournament ends the same.
  it('Boat on Sea, whole tournaments: two Luck Potions I and one II have the same median, II the better average', () => {
    const water = waterFish(FISH, area(BOAT), null);
    const play = (luck: readonly Luck[]) => {
      const random = dice(7);
      const at = { none: odds(water, 'Lures', null), luck1: odds(water, 'Lures', 'luck1'), luck2: odds(water, 'Lures', 'luck2') };
      const scores: number[] = [];
      let rare = 0;
      for (let r = 0; r < 20000; r++) {
        let exp = 0;
        let five = false;
        for (let t = 0; t < MINUTES[BOAT] * 60;) {
          let u = random();
          const hit = at[luckAt(t / 60, luck) ?? 'none'].find(o => (u -= o.chance) < 0);
          t += hit ? CAST.fast.bite : CAST.fast.miss;
          if (!hit || t > MINUTES[BOAT] * 60) continue;
          exp += EXP[hit.fish.rarity];
          five ||= hit.fish.rarity === 5;
        }
        scores.push(exp);
        if (five) rare++;
      }
      scores.sort((a, b) => a - b);
      return { mean: scores.reduce((s, x) => s + x, 0) / scores.length, median: scores[scores.length / 2], five: rare / scores.length };
    };
    const [two, strong] = [play(['luck1', 'luck1']), play(['luck2'])];
    expect(Math.abs(two.median / 1370 - 1)).toBeLessThan(0.02);
    expect(Math.abs(strong.median / 1370 - 1)).toBeLessThan(0.02);
    expect(strong.mean / two.mean).toBeGreaterThan(1.08);
    expect(two.five).toBeCloseTo(0.05, 2);
    expect(strong.five).toBeCloseTo(0.28, 1);
  });
});

describe('Moray steps', () => {
  /** Average species of `runs` tournaments: 25 s to walk to another zone, 4 s to change the bait (assumed). */
  function species(steps: readonly MorayStep[], luck: readonly Luck[], minutes: number, runs = 6000) {
    const random = dice(1);
    const at = steps.map(s => {
      const water = morayWater(FISH, s.zone);
      return { none: odds(water, s.bait, null), luck1: odds(water, s.bait, 'luck1'), luck2: odds(water, s.bait, 'luck2') };
    });
    let sum = 0;
    for (let r = 0; r < runs; r++) {
      const got = new Set<string>();
      let t = 0;
      let drunk = Infinity;
      steps.forEach((s, i) => {
        if (i) t += steps[i - 1].zone === s.zone ? 4 : 25;
        if (i === MORAY_LUCK_STEP) drunk = t;
        const last = i === steps.length - 1;
        for (let n = 0; t < minutes * 60 && (s.max === null || n < s.max) && (last || !s.fish.every(f => got.has(f))); n++) {
          let u = random();
          const hit = at[i][(t >= drunk && luckAt((t - drunk) / 60, luck)) || 'none'].find(o => (u -= o.chance) < 0);
          if (hit) got.add(hit.fish.id);
          t += hit ? CAST.fast.bite : CAST.fast.miss;
        }
      });
      sum += got.size;
    }
    return sum / runs;
  }

  /** The plan of 2026-12-25, for a 10 minute tournament. */
  const BEFORE: MorayStep[] = [
    { zone: 'E', bait: 'Fish', fish: ['yellow-mouth-moray', 'yellowmargin-moray'], max: null },
    { zone: 'E', bait: 'Hook', fish: ['blackcheek-moray'], max: 20 },
    { zone: 'E', bait: 'Insects', fish: ['chain-moray'], max: 20 },
    { zone: 'D', bait: 'Insects', fish: ['whitemouth-moray', 'white-eyed-moray', 'zebra-moray', 'yellowhead-moray'], max: 50 },
    { zone: 'H', bait: 'Insects', fish: ['snowflake-moray', 'fangtooth-moray', 'paint-spotted-moray'], max: null },
  ];

  it('every fish of a step bites there on that bait, and the baits of the steps are the ones to bring', () => {
    const bites = (s: MorayStep): Fish[] => odds(morayWater(FISH, s.zone), s.bait, null).map(o => o.fish);
    for (const s of MORAY_STEPS) expect(bites(s).map(f => f.id)).toEqual(expect.arrayContaining(s.fish));
    expect(new Set(MORAY_STEPS.map(s => s.bait))).toEqual(new Set(PLAN[MORAY].baits));
  });

  it('catches as many species as the table says, two Luck Potions I the most', () => {
    const [none, one, two, strong] = LUCKS.map(l => species(MORAY_STEPS, l, MINUTES[MORAY]));
    expect(Math.round(none)).toBe(MORAY_SPECIES.plain);
    expect(Math.round(two)).toBe(MORAY_SPECIES.luck);
    expect(PLAN[MORAY].luck).toEqual(['luck1', 'luck1']);
    for (const other of [none, one, strong]) expect(two - other).toBeGreaterThan(0.4);
  });

  it('beats the plan before it, and would in 10 minutes too', () => {
    for (const minutes of [15, 10]) for (const luck of LUCKS)
      expect(species(MORAY_STEPS, luck, minutes) - species(BEFORE, luck, minutes), `${minutes} min, ${luck.join('+')}`).toBeGreaterThan(0.1);
  });
});
