import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { FossilPiece } from '../data/types';
import { addCatches, addGameCatches, addGameSync, fishState, type GameCatch, type GameSyncIds, itemState, merge, replace, restore, restoreItem, setBred, toggle, toggleFossil, toggleOwned } from './progress';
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
  /** Most do hry: checks the reported catches; returns what changed with the state before (for undo). */
  addGameCatches: (catches: readonly GameCatch[]) => Array<{ id: string; glowing: boolean; prev: FishProgress }>;
  /** The game's album and pond: checks only; returns the fish that changed with their state before (for undo). */
  addGameSync: (sync: GameSyncIds) => Array<{ id: string; prev: FishProgress }>;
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

  const addFromGame = useCallback((catches: readonly GameCatch[]) => {
    const before = latest.current;
    const after = addGameCatches(before, catches);
    if (after === before) return [];
    // the next batch may arrive before React renders: build on this one
    latest.current = after;
    setProgress(p => addGameCatches(p, catches));
    const changed = new Map<string, { id: string; glowing: boolean; prev: FishProgress }>();
    for (const c of catches) {
      if (changed.has(c.id) || after.fish[c.id] === before.fish[c.id]) continue;
      changed.set(c.id, { id: c.id, glowing: c.glowing, prev: fishState(before, c.id) });
    }
    return [...changed.values()];
  }, []);

  const syncFromGame = useCallback((sync: GameSyncIds) => {
    const before = latest.current;
    const after = addGameSync(before, sync);
    if (after === before) return [];
    latest.current = after;
    setProgress(p => addGameSync(p, sync));
    return Object.keys(after.fish).filter(id => after.fish[id] !== before.fish[id]).map(id => ({ id, prev: fishState(before, id) }));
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
    addGameCatches: addFromGame,
    addGameSync: syncFromGame,
  }), [progress, toggleFish, toggleFossilPiece, toggleItem, addFromGame, syncFromGame, initial, backend]);
}
