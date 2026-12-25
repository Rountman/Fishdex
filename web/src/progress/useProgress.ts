import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { FossilPiece } from '../data/types';
import { addCatches, fishState, itemState, merge, replace, restore, restoreItem, setBred, toggle, toggleFossil, toggleOwned } from './progress';
import type { FishProgress, FurnitureProgress, Progress, ProgressField } from './schema';
import { createProgressStore, type LoadResult, type ProgressStore } from './storage';

export type ProgressApi = {
  progress: Progress;
  /** false = localStorage unavailable, progress lives only in this tab. */
  persistent: boolean;
  status: Omit<LoadResult, 'progress'>;
  state: (id: string) => FishProgress;
  toggle: (id: string, field: ProgressField) => FishProgress;
  restore: (id: string, prev: FishProgress) => void;
  /** Guides › Fosilie: flips one piece, returns the fish state before (for undo with `restore`). */
  toggleFossil: (id: string, piece: FossilPiece) => FishProgress;
  /** Furniture: flips "owned", returns the state before (for undo). */
  toggleItem: (id: string) => FurnitureProgress;
  restoreItem: (id: string, prev: FurnitureProgress) => void;
  importMerge: (incoming: Progress) => void;
  importReplace: (incoming: Progress) => void;
  /** `bred` becomes exactly `ids` among the backyard fish `scope` (Chovatelé: take the register version). */
  setBred: (ids: readonly string[], scope: readonly string[]) => void;
  /** Adds published catches (another device); never unchecks anything. */
  addCatches: (caught: readonly string[], glowing: readonly string[]) => void;
};

export function useProgress(store?: ProgressStore): ProgressApi {
  const [backend] = useState(() => store ?? createProgressStore());
  const [initial] = useState(() => backend.load());
  const [progress, setProgress] = useState(initial.progress);
  const latest = useRef(progress);
  useLayoutEffect(() => { latest.current = progress; }, [progress]);

  useEffect(() => {
    // only write real changes: never overwrite storage with what was just read
    if (progress !== initial.progress) backend.save(progress);
  }, [progress, initial, backend]);

  /** Returns the state before the toggle, for undo. */
  const toggleFish = useCallback((id: string, field: ProgressField) => {
    const prev = fishState(latest.current, id);
    setProgress(p => toggle(p, id, field));
    return prev;
  }, []);

  const toggleFossilPiece = useCallback((id: string, piece: FossilPiece) => {
    const prev = fishState(latest.current, id);
    setProgress(p => toggleFossil(p, id, piece));
    return prev;
  }, []);

  const toggleItem = useCallback((id: string) => {
    const prev = itemState(latest.current, id);
    setProgress(p => toggleOwned(p, id));
    return prev;
  }, []);

  return useMemo(() => ({
    progress,
    persistent: backend.available,
    status: { recovered: initial.recovered, blocked: initial.blocked, migratedFrom: initial.migratedFrom },
    state: (id: string) => fishState(progress, id),
    toggle: toggleFish,
    restore: (id: string, prev: FishProgress) => setProgress(p => restore(p, id, prev)),
    toggleFossil: toggleFossilPiece,
    toggleItem,
    restoreItem: (id: string, prev: FurnitureProgress) => setProgress(p => restoreItem(p, id, prev)),
    importMerge: (incoming: Progress) => setProgress(p => merge(p, incoming)),
    importReplace: (incoming: Progress) => setProgress(() => replace(incoming)),
    setBred: (ids: readonly string[], scope: readonly string[]) => setProgress(p => setBred(p, ids, scope)),
    addCatches: (caught: readonly string[], glowing: readonly string[]) => setProgress(p => addCatches(p, caught, glowing)),
  }), [progress, toggleFish, toggleFossilPiece, toggleItem, initial, backend]);
}
