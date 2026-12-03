import { isUnlockArea, type Fish } from '../data/types';
import type { Progress } from '../progress/schema';

/**
 * "Jen co můžu chytit": a backyard fish bites only behind your house if you breed it there (`bred`),
 * a club or Lucky Raft fish only once marked unlocked (`unlocked`). Any other area is open to everyone.
 */
export function canCatch(f: Fish, progress: Progress): boolean {
  const s = progress.fish[f.id];
  return f.areas.some(a => (a === 'backyard' ? !!s?.bred : isUnlockArea(a) ? !!s?.unlocked : true));
}
