// Guides › Turnaje: which bait and potions to take to each tournament. Pure logic, no React.
//
// Which fish bites on what comes from the data (fishao.net), the chance per cast from `chances` (the wiki's "Catch
// chance"), what wins a tournament from fishaofunwiki.com, what the potions do from their descriptions on fishao.net.
// EXP and times were measured in the game, outside tournaments (2026-12):
// - EXP by stars: a fish of at least average length gives 12 / 25 / 50 / 200 (shorter ones less, glowing ones twice as
//   much). 5★ is our ESTIMATE, not measured (user decision 2026-12-26 to count it): 1 000, the steps grow ×2, ×2, ×4,
//   so ×5. The best baits are the same for anything from 500 to 2 500 EXP (tested).
// - A caught fish is on average 1.2× as long as the wiki's average length.
// - Time of one cast (wait + reeling in + next cast), and of one without a bite.
// How long a tournament takes is not known, estimates are per MINUTES.
import type { Area, Fish, Zone } from '../data/types';
import type { Bait } from '../i18n/dictionaries';
import { chances, waterFish } from '../market/profit';

export const TOURNAMENTS = ['boat-on-sea-tournament', 'lake-run-tournament', 'race-magic-15-tournament', 'moray-tournament'] as const;
export type Tournament = typeof TOURNAMENTS[number];
export const POTIONS = ['luck', 'watch', 'radar', 'shiny'] as const;
export type Potion = typeof POTIONS[number];

export const MINUTES = 15;
export const RACE_FISH = 15;
export const EXP: Record<Fish['rarity'], number> = { 1: 12, 2: 25, 3: 50, 4: 200, 5: 1000 };
const LENGTH = 1.2;
/** Seconds per cast; `fast` = with Magic Watch and Blue fish radar. */
export const CAST = { plain: { bite: 12.9, miss: 10 }, fast: { bite: 11, miss: 5.5 } } as const;
export type Pace = keyof typeof CAST;
/** Luck Potion I: "double the chances of finding average / rare fish" = 3★ and 4★. */
const LUCK: Partial<Record<Fish['rarity'], number>> = { 3: 2, 4: 2 };

/** Best baits first (the test checks them against the data), what to bring. Moray changes baits: `MORAY_STEPS`. */
export const PLAN: Record<Tournament, { baits: Bait[]; potions: Potion[] }> = {
  // Fish does just as well, but costs fishcoins and hooks bigger fish
  'boat-on-sea-tournament': { baits: ['Lures', 'Fish'], potions: ['luck', 'watch', 'radar', 'shiny'] },
  'lake-run-tournament': { baits: ['Fish'], potions: ['luck', 'watch', 'radar'] },
  // Insects first: their biggest fish is the shortest, nothing gets away
  'race-magic-15-tournament': { baits: ['Insects', 'Lures', 'Fish'], potions: ['watch', 'radar'] },
  'moray-tournament': { baits: ['Fish', 'Hook', 'Insects'], potions: ['luck', 'watch', 'radar'] },
};

/** Moray: go on once the fish of the step are caught, or after `max` casts. */
export type MorayStep = { zone: Zone; bait: Bait; fish: string[]; max: number | null };
export const MORAY_STEPS: MorayStep[] = [
  { zone: 'E', bait: 'Fish', fish: ['yellow-mouth-moray', 'yellowmargin-moray'], max: null },
  { zone: 'E', bait: 'Hook', fish: ['blackcheek-moray'], max: 20 },
  { zone: 'E', bait: 'Insects', fish: ['chain-moray'], max: 20 },
  { zone: 'D', bait: 'Insects', fish: ['whitemouth-moray', 'white-eyed-moray', 'zebra-moray', 'yellowhead-moray'], max: 50 },
  { zone: 'H', bait: 'Insects', fish: ['snowflake-moray', 'fangtooth-moray', 'paint-spotted-moray'], max: null },
];
/** Species caught in MINUTES by those steps, a simulation (tournaments.test.ts repeats it). */
export const MORAY_SPECIES = { plain: 9, luck: 10 } as const;

/** Chance per cast of each fish of one water on one bait. */
export function odds(water: readonly Fish[], bait: Bait, luck: boolean): { fish: Fish; chance: number }[] {
  const biting = water.filter(f => f.bait.includes(bait));
  return chances(biting).map((c, i) => ({ fish: biting[i], chance: c * (luck ? LUCK[biting[i].rarity] ?? 1 : 1) }));
}

const seconds = (hit: number, pace: Pace) => hit * CAST[pace].bite + (1 - hit) * CAST[pace].miss;
const worth: Partial<Record<Tournament, (f: Fish) => number>> = {
  'boat-on-sea-tournament': f => EXP[f.rarity],
  'lake-run-tournament': f => (f.size?.avg ?? 0) * LENGTH,
};

/** EXP or cm in MINUTES, for the race minutes until RACE_FISH fish. Not for Moray (several baits). */
export function estimate(fish: readonly Fish[], area: Area, bait: Bait, luck: boolean, pace: Pace): number {
  const o = odds(waterFish(fish, area, null), bait, luck);
  const hit = o.reduce((s, x) => s + x.chance, 0);
  const value = worth[area.id as Tournament];
  if (!value) return RACE_FISH / hit * seconds(hit, pace) / 60;
  return o.reduce((s, x) => s + x.chance * value(x.fish), 0) / seconds(hit, pace) * MINUTES * 60;
}

export const tournamentFish = (fish: readonly Fish[]) => fish.filter(f => f.areas.some(a => (TOURNAMENTS as readonly string[]).includes(a)));
