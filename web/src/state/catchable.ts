import { locksIn, type Fish } from '../data/types';
import type { Progress } from '../progress/schema';

/**
 * "Jen co můžu chytit": a backyard fish bites only behind your house if you breed it there (`bred`),
 * a club or Lucky Raft fish and Jahni's fruit fish on Palm Island only once marked unlocked (`unlocked`).
 * Any other area (and any other Palm Island fish) is open to everyone.
 */
export function canCatch(f: Fish, progress: Progress): boolean {
  const s = progress.fish[f.id];
  return f.areas.some(a => (a === 'backyard' ? !!s?.bred : locksIn(f, a) ? !!s?.unlocked : true));
}
