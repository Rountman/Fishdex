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
 * "Jen co můžu chytit": a backyard fish bites only behind your house if you breed it there (`bred`),
 * a club or Lucky Raft fish and Jahni's fruit fish on Palm Island only once marked unlocked (`unlocked`),
 * a fossil or Furniture Factory fish only with its collection complete. Any other fish is open to everyone.
 */
export function canCatch(f: Fish, progress: Progress): boolean {
  const s = progress.fish[f.id];
  return collectionDone(f, progress)
    && f.areas.some(a => (a === 'backyard' ? !!s?.bred : locksIn(f, a) ? !!s?.unlocked : true));
}
