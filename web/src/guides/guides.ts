// Záložka Guides: ovocné kombinace, fosilie, ryby za sety z továrny a turnaje (tournaments.ts). Pure logic, no React.
import { FOSSIL_PIECES, type Fish, type FruitReward, type FurnitureItem } from '../data/types';
import { FRUITS, type Fruit } from '../i18n/dictionaries';
import { fossilsComplete } from '../progress/progress';
import type { Progress } from '../progress/schema';
import { setComplete } from '../state/catchable';
import { tournamentFish } from './tournaments';

export const SECTIONS = ['fruits', 'fossils', 'sets', 'tournaments'] as const;
export type Section = typeof SECTIONS[number];
export const FOSSIL_STATES = ['all', 'none', 'started', 'done'] as const;
export type FossilState = typeof FOSSIL_STATES[number];

export type GuidesFilters = {
  sec: Section;
  /** Ovoce: only combos with this fruit, '' = all. */
  fruit: Fruit | '';
  /** Ovoce: hide fish already unlocked. */
  hide: boolean;
  /** Fosilie: by how many pieces are found. */
  fossil: FossilState;
};
export const DEFAULT_GUIDES: GuidesFilters = { sec: 'fruits', fruit: '', hide: false, fossil: 'all' };

const isFruit = (v: string): v is Fruit => v in FRUITS;
const oneOf = <T extends string>(list: readonly T[], v: string | null, fallback: T): T =>
  ((list as readonly string[]).includes(v ?? '') ? v as T : fallback);

/** URL: gsec, gfruit, ghide=1, gfos. */
export const parseGuides = (p: URLSearchParams): GuidesFilters => ({
  sec: oneOf(SECTIONS, p.get('gsec'), 'fruits'),
  fruit: isFruit(p.get('gfruit') ?? '') ? p.get('gfruit') as Fruit : '',
  hide: p.get('ghide') === '1',
  fossil: oneOf(FOSSIL_STATES, p.get('gfos'), 'all'),
});
/** Only on the Guides tab, defaults left out. */
export const serializeGuides = (g: GuidesFilters, on: boolean): Record<string, string | null> => ({
  gsec: on && g.sec !== 'fruits' ? g.sec : null,
  gfruit: on && g.sec === 'fruits' && g.fruit ? g.fruit : null,
  ghide: on && g.sec === 'fruits' && g.hide ? '1' : null,
  gfos: on && g.sec === 'fossils' && g.fossil !== 'all' ? g.fossil : null,
});

/** Strongest first, then "× rarer", then name: the same order as the journal. */
export const byRarity = (lang: 'cs' | 'en') => (a: Fish, b: Fish) =>
  b.rarity - a.rarity || (b.rarer ?? 1) - (a.rarer ?? 1) || a.names[lang].localeCompare(b.names[lang], lang);

// ---- Ovoce -------------------------------------------------------------------
export type FruitFish = { fish: Fish; fruits: Fruit[] };

/** Jahni's fish (fishao.net), one row per combo. */
export const fruitFish = (fish: readonly Fish[]): FruitFish[] =>
  fish.flatMap(f => (f.unlock ?? []).flatMap(u => (u.kind === 'fruits' ? [{ fish: f, fruits: u.fruits }] : [])));

export const hasFruit = (fruits: readonly Fruit[], fruit: Fruit | '') => !fruit || fruits.includes(fruit);

export function fruitRows(rows: readonly FruitFish[], rewards: readonly FruitReward[], g: GuidesFilters, progress: Progress, lang: 'cs' | 'en') {
  const order = byRarity(lang);
  return {
    fish: rows.filter(r => hasFruit(r.fruits, g.fruit) && !(g.hide && progress.fish[r.fish.id]?.unlocked))
      .sort((a, b) => order(a.fish, b.fish)),
    other: rewards.filter(r => hasFruit(r.fruits, g.fruit)),
  };
}

/** How many fish rows each fruit would show (the "Skrýt odemčené" switch counts too). */
export function fruitCounts(rows: readonly FruitFish[], g: GuidesFilters, progress: Progress): Map<Fruit, number> {
  const out = new Map<Fruit, number>();
  for (const r of rows) {
    if (g.hide && progress.fish[r.fish.id]?.unlocked) continue;
    for (const f of new Set(r.fruits)) out.set(f, (out.get(f) ?? 0) + 1);
  }
  return out;
}

// ---- Fosilie -----------------------------------------------------------------
export const fossilFish = (fish: readonly Fish[]) => fish.filter(f => f.unlock?.some(u => u.kind === 'fossils'));

export function fossilState(f: Fish, progress: Progress): Exclude<FossilState, 'all'> {
  const s = progress.fish[f.id];
  return fossilsComplete(s) ? 'done' : s?.fossils?.length ? 'started' : 'none';
}

export const fossilCounts = (list: readonly Fish[], progress: Progress): Record<FossilState, number> => {
  const out: Record<FossilState, number> = { all: list.length, none: 0, started: 0, done: 0 };
  for (const f of list) out[fossilState(f, progress)]++;
  return out;
};

export const piecesFound = (list: readonly Fish[], progress: Progress) =>
  list.reduce((n, f) => n + (progress.fish[f.id]?.fossils?.length ?? 0), 0);
export const PIECES_PER_FISH = FOSSIL_PIECES.length;

// ---- Sety z továrny --------------------------------------------------------
export type SetFish = { fish: Fish; set: string; items: FurnitureItem[]; owned: number; done: boolean };

export function setFish(fish: readonly Fish[], furniture: readonly FurnitureItem[], progress: Progress, lang: 'cs' | 'en'): SetFish[] {
  const order = byRarity(lang);
  return fish.flatMap(f => (f.unlock ?? []).flatMap(u => {
    if (u.kind !== 'set') return [];
    const items = furniture.filter(i => i.collection === u.set);
    return [{ fish: f, set: u.set, items, owned: items.filter(i => progress.furniture[i.id]?.owned).length, done: setComplete(u.set, progress) }];
  })).sort((a, b) => order(a.fish, b.fish));
}

// ---- rejstřík ----------------------------------------------------------------
export type GuidesTotals = Record<Section, { done: number; total: number }>;

export function guidesTotals(fish: readonly Fish[], furniture: readonly FurnitureItem[], progress: Progress): GuidesTotals {
  const fruits = [...new Set(fruitFish(fish).map(r => r.fish))];
  const fossils = fossilFish(fish);
  const sets = setFish(fish, furniture, progress, 'en');
  const cup = tournamentFish(fish);
  return {
    fruits: { done: fruits.filter(f => progress.fish[f.id]?.unlocked).length, total: fruits.length },
    fossils: { done: fossils.filter(f => fossilState(f, progress) === 'done').length, total: fossils.length },
    sets: { done: sets.filter(s => s.done).length, total: sets.length },
    tournaments: { done: cup.filter(f => progress.fish[f.id]?.caught).length, total: cup.length },
  };
}
