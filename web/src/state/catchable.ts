import { FURNITURE } from '../data';
import { locksIn, type Fish } from '../data/types';
import { fossilsComplete } from '../progress/progress';
import type { Progress } from '../progress/schema';

/** Item ids of every furniture collection (sets, plants, …). */
const ITEMS = new Map<string, string[]>();
for (const it of FURNITURE) ITEMS.set(it.collection, [...(ITEMS.get(it.collection) ?? []), it.id]);

/** Every item of the furniture set is marked owned (Nábytek). */
export const setComplete = (set: string, progress: Progress): boolean => {
  const items = ITEMS.get(set) ?? [];
  return items.length > 0 && items.every(id => progress.furniture[id]?.owned);
};

/**
 * Fish unlocked by a collection (fishao.net `unlock`): a fossil fish needs all five pieces (Guides › Fosilie),
 * a Furniture Factory fish its whole furniture set. Such fish bite nowhere else, so without it they are locked.
 */
export function collectionDone(f: Fish, progress: Progress): boolean {
  for (const u of f.unlock ?? []) {
    if (u.kind === 'fossils' && !fossilsComplete(progress.fish[f.id])) return false;
    if (u.kind === 'set' && !setComplete(u.set, progress)) return false;
  }
  return true;
}

/**
 * Does the fish bite for me in this area? A backyard fish only behind your house if you breed it there (`bred`),
 * a club or Lucky Raft fish and Jahni's fruit fish on Palm Island only once marked unlocked (`unlocked`),
 * a fossil or Furniture Factory fish only with its collection complete. Any other fish is open to everyone.
 */
export function canCatchIn(f: Fish, area: string, progress: Progress): boolean {
  const s = progress.fish[f.id];
  return collectionDone(f, progress) && (area === 'backyard' ? !!s?.bred : locksIn(f, area) ? !!s?.unlocked : true);
}

/** "Jen co můžu chytit": the fish bites for me in at least one of its areas. */
export const canCatch = (f: Fish, progress: Progress): boolean => f.areas.some(a => canCatchIn(f, a, progress));

/** One fish in one area, as listed by `lockedFish`. */
export const lockKey = (area: string, fish: string) => `${area}|${fish}`;

/** Every fish × area that does not bite for me yet (`lockKey`), in data order. */
export const lockedFish = (fish: readonly Fish[], progress: Progress): string[] =>
  fish.flatMap(f => f.areas.filter(a => !canCatchIn(f, a, progress)).map(a => lockKey(a, f.id)));
