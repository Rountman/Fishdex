// Guides › Turnaje: which bait and potions to take to each tournament. Pure logic, no React.
//
// Three kinds of numbers, kept apart here and on the page:
// - OFFICIAL WIKI (fishao.net, read by the user on 2026-12-26, our scraper gets HTTP 403): which fish bites on what, the
//   chance per cast (`chances`, the wiki's "Catch chance"), what the luck potions do to it, EXP ranges by stars.
//   What wins a tournament is from fishaofunwiki.com.
// - MEASURED in the game, from the client's own packets.log of 2026-12-25 and 26 (1 319 casts, three tournaments):
//   - Lengths: the game server itself says how long a tournament takes (15 tournaments of all 4 kinds, all "Expert").
//   - EXP: the average catch of 1–4★ (326 / 220 / 73 / only 10 fish, without glowing ones and without a booster).
//     The score of Boat on Sea grows by the very same numbers.
//   - A glowing fish counts twice in that score (2 fish), an Experience booster does not count (44 fish with it on).
//   - Shiny potion x4 (item 16; every bite with a shiny potion was with this one): 10 of 95 bites glowed, 21 of 647
//     without it. By that, or by ×4 of the 3.2 %, it adds 7 to 9 % of EXP at Boat on Sea: a guess, so it is optional.
//   - Landing a fish takes as long whatever its stars: 6.5 s for 1–2★ (636 fish), 6.4 s for 3–4★ (102, only 16 of
//     them 4★), the longest of those 8.4 s. A weaker rod than the user's may differ.
//   - Casts in a tournament cost no energy (93 casts, 11 of them empty; outside 1 each).
//   - Time of one cast (wait + reeling in + next cast), and of one without a bite.
// - OUR ESTIMATE: 5★ EXP. None was caught, so it is worked out: the wiki's range of 5★ (690–1350) is 5.56× that of
//   4★ (124–243), 194 × 5.56 = 1 080. The best baits do not hang on it, but for
//   sharks at night with Luck Potion II (tested).
//   Fish 1.2× as long as the wiki's average (738 catches of all waters gave 1.17×).
//
// Luck potions: every reading from the wiki fits a plain multiplier exactly (tournaments.test.ts) once its rounding is
// copied: it rounds the chance to two digits in per cent first and turns that into "1 in N", rounded again. That is
// why its numbers look like 1.94× or 5.95×. Not on the wiki: 4★ with Luck Potion I, there 2× is only what the potion's
// description says ("double the chances of finding average / rare fish"; rare = 4★ in the missions).
// OPEN: in the game 7 fish of 4★ took 75 tournament casts with Luck Potion II, 2× would give 2 to 3. That is 5.6×, but
// anything from 2.2× to 11.4× fits (95 %). At Lake Run it would beat two Luck Potions I from about 5.1× up (tested).
import type { Area, Fish, Zone } from '../data/types';
import type { Bait } from '../i18n/dictionaries';
import { chances, waterFish } from '../market/profit';

export const TOURNAMENTS = ['boat-on-sea-tournament', 'lake-run-tournament', 'race-magic-15-tournament', 'moray-tournament'] as const;
export type Tournament = typeof TOURNAMENTS[number];
export type Luck = 'luck1' | 'luck2';
export type Potion = Luck | 'watch' | 'radar' | 'shiny';

/** How long a tournament takes; the race ends sooner for whoever has RACE_FISH fish. */
export const MINUTES: Record<Tournament, number> = {
  'boat-on-sea-tournament': 10, 'lake-run-tournament': 10, 'race-magic-15-tournament': 15, 'moray-tournament': 15,
};
export const RACE_FISH = 15;
export const EXP: Record<Fish['rarity'], number> = { 1: 11.4, 2: 23.8, 3: 48.6, 4: 194, 5: 1080 };
const LENGTH = 1.2;
/** Seconds per cast; `fast` = with Magic Watch and Blue fish radar. */
export const CAST = { plain: { bite: 12.9, miss: 10 }, fast: { bite: 11, miss: 5.5 } } as const;
export type Pace = keyof typeof CAST;
export const LUCK: Record<Luck, { minutes: number; boost: Partial<Record<Fish['rarity'], number>> }> = {
  luck1: { minutes: 7, boost: { 3: 2, 4: 2 } },
  luck2: { minutes: 15, boost: { 4: 2, 5: 6 } },
};

/**
 * Best baits first, `luck` = luck potions drunk one right after another (the test checks both against the data).
 * `optional` = helps a little or is not verified, not in the estimate. `strength` = (rod + line) ÷ 2 in cm, the length of fish it holds: the biggest fish of the plan, rounded up; the few
 * above it are in `biggest`. Moray changes baits: `MORAY_STEPS`.
 */
export const PLAN: Record<Tournament, { baits: Bait[]; luck: Luck[]; optional?: Potion; strength: number }> = {
  // Fish does just as well, but costs fishcoins and hooks bigger fish
  'boat-on-sea-tournament': { baits: ['Lures', 'Fish'], luck: ['luck2'], optional: 'shiny', strength: 460 },
  'lake-run-tournament': { baits: ['Fish'], luck: ['luck1', 'luck1'], strength: 320 },
  // Insects first: their biggest fish is the shortest, nothing gets away. Luck Potion I saves about 8 seconds, it would
  // lose them only if a 3★ or 4★ fish took 6.7 s longer to land
  'race-magic-15-tournament': { baits: ['Insects', 'Lures', 'Fish'], luck: [], optional: 'luck1', strength: 95 },
  'moray-tournament': { baits: ['Fish', 'Insects', 'Hook', 'Lures'], luck: ['luck1', 'luck1'], strength: 200 },
};
/** Everywhere, one piece of each: both last 15 minutes. */
const ALWAYS: Potion[] = ['watch', 'radar'];
/** What to bring and how many of it; the optional one (`PLAN[id].optional`) is not here. */
export const potionsOf = (id: Tournament): { potion: Potion; count: number }[] =>
  [...new Set([...PLAN[id].luck, ...ALWAYS])].map(potion => ({ potion, count: PLAN[id].luck.filter(l => l === potion).length || 1 }));

/** Moray: go on once the fish of the step are caught, or after `max` casts. */
export type MorayStep = { zone: Zone; bait: Bait; fish: string[]; max: number | null };
export const MORAY_STEPS: MorayStep[] = [
  { zone: 'E', bait: 'Fish', fish: ['yellow-mouth-moray', 'yellowmargin-moray'], max: null },
  { zone: 'E', bait: 'Insects', fish: ['chain-moray'], max: 45 },
  { zone: 'E', bait: 'Hook', fish: ['blackcheek-moray'], max: 45 },
  { zone: 'H', bait: 'Insects', fish: ['snowflake-moray', 'whitemouth-moray'], max: 45 },
  { zone: 'D', bait: 'Insects', fish: ['white-eyed-moray', 'yellowhead-moray', 'zebra-moray', 'paint-spotted-moray'], max: 75 },
  { zone: 'B', bait: 'Lures', fish: ['spotted-moray'], max: 60 },
  { zone: 'G', bait: 'Fish', fish: ['leopard-moray'], max: null },
];
/** The first luck potion is drunk before this step: common fish come first, it does not help with them. */
export const MORAY_LUCK_STEP = 1;
/** Species caught by those steps, a simulation (tournaments.test.ts repeats it): 9.9 and 11.3. */
export const MORAY_SPECIES = { plain: 10, luck: 11 } as const;

/** Chance per cast of each fish of one water on one bait. */
export function odds(water: readonly Fish[], bait: Bait, luck: Luck | null): { fish: Fish; chance: number }[] {
  const biting = water.filter(f => f.bait.includes(bait));
  return chances(biting).map((c, i) => ({ fish: biting[i], chance: c * (luck ? LUCK[luck].boost[biting[i].rarity] ?? 1 : 1) }));
}

/** The luck potion working `minutes` after the first one was drunk, the next one always right after the last. */
export function luckAt(minutes: number, luck: readonly Luck[]): Luck | null {
  let end = 0;
  return luck.find(l => minutes < (end += LUCK[l].minutes)) ?? null;
}

const seconds = (hit: number, pace: Pace) => hit * CAST[pace].bite + (1 - hit) * CAST[pace].miss;
const worth: Partial<Record<Tournament, (f: Fish) => number>> = {
  'boat-on-sea-tournament': f => EXP[f.rarity],
  'lake-run-tournament': f => (f.size?.avg ?? 0) * LENGTH,
};

/**
 * EXP or cm in the whole tournament with luck potions drunk one after another from its start; for the race minutes
 * until RACE_FISH fish (over before the first potion runs out). Not for Moray (several baits).
 */
export function estimate(fish: readonly Fish[], area: Area, bait: Bait, luck: readonly Luck[], pace: Pace): number {
  const id = area.id as Tournament;
  if (!worth[id]) return rate(fish, area, bait, luck[0] ?? null, pace);
  let left = MINUTES[id];
  let sum = 0;
  for (const l of luck) {
    const minutes = Math.min(left, LUCK[l].minutes);
    sum += minutes * rate(fish, area, bait, l, pace);
    left -= minutes;
  }
  return sum + left * rate(fish, area, bait, null, pace);
}

/** EXP or cm per minute, for the race minutes until RACE_FISH fish. */
function rate(fish: readonly Fish[], area: Area, bait: Bait, luck: Luck | null, pace: Pace): number {
  const o = odds(waterFish(fish, area, null), bait, luck);
  const hit = o.reduce((s, x) => s + x.chance, 0);
  const value = worth[area.id as Tournament];
  if (!value) return RACE_FISH / hit * seconds(hit, pace) / 60;
  return o.reduce((s, x) => s + x.chance * value(x.fish), 0) / seconds(hit, pace) * 60;
}

export const morayWater = (fish: readonly Fish[], zone: Zone) => fish.filter(f => f.areas.includes('moray-tournament') && f.zones?.includes(zone));

/** The biggest fish the plan's strength holds, and the biggest one above it with the baits it takes (`over`), if any. */
export function biggest(fish: readonly Fish[], area: Area): { holds: Fish; over: { fish: Fish; baits: Bait[] } | null } {
  const { baits, strength } = PLAN[area.id as Tournament];
  const places = area.id === 'moray-tournament'
    ? MORAY_STEPS.map(s => ({ bait: s.bait, water: morayWater(fish, s.zone) }))
    : baits.map(bait => ({ bait, water: waterFish(fish, area, null) }));
  const max = (f: Fish) => f.size?.max ?? 0;
  const hooked = [...new Set(places.flatMap(p => p.water.filter(f => f.bait.includes(p.bait))))].sort((a, b) => max(b) - max(a));
  const over = hooked.find(f => max(f) > strength);
  return {
    holds: hooked.find(f => max(f) <= strength)!,
    over: over ? { fish: over, baits: baits.filter(b => places.some(p => p.bait === b && p.water.includes(over) && over.bait.includes(b))) } : null,
  };
}

export const tournamentFish = (fish: readonly Fish[]) => fish.filter(f => f.areas.some(a => (TOURNAMENTS as readonly string[]).includes(a)));
