// Most do hry: listens to the local bridge while "Propojit s hrou" is on.
// Only one Fishdex tab listens at a time (Web Locks), so two tabs never write the same catches over each other.
import { useCallback, useEffect, useRef, useState } from 'react';
import { BRIDGE_URL, parseCatch, parseData, parseInventory, parseLocation, toAlbum, toPond, type BridgeCatch, type BridgeLocation } from './bridge';
import {
  INVENTORY_KEY, loadSnapshot, newFromGame, NO_APPLIED, parseSnapshot, saveSnapshot, withApplied, type Applied, type GameSnapshot,
} from './inventoryStore';

/** off = switched off; other = another Fishdex tab is connected; down = bridge not running (keeps retrying). */
export type BridgeStatus = 'off' | 'other' | 'connecting' | 'connected' | 'down';

const LOCK = 'fishdex:game-bridge';
const RETRY_MS = 5000;
/** Catches queued while Fishdex was closed arrive in a burst: one toast for the lot. */
const BATCH_MS = 250;

/** Album, pond and raft fish the game has that were not written yet (fishao.net ids); `pond` = bred, `raft` = Lucky Raft unlocked. */
export type GameSync = Applied;

export function useGameBridge(enabled: boolean, onCatches: (list: BridgeCatch[]) => void, onSync: (sync: GameSync) => void) {
  // the live state while switched on; switched off, the hook says 'off' whatever was last seen
  const [status, setStatus] = useState<Exclude<BridgeStatus, 'off'>>('connecting');
  const [location, setLocation] = useState<BridgeLocation | null>(null);
  // the inventory and the last catch outlive the connection (saved), so Trh shows them while the bridge is down
  const [snap, setSnap] = useState<GameSnapshot>(loadSnapshot);
  const handler = useRef(onCatches);
  const syncHandler = useRef(onSync);
  useEffect(() => { handler.current = onCatches; syncHandler.current = onSync; });

  /** Import of a log and "Zapomenout inventář": changes what is remembered, whether linked or not. */
  const update = useCallback((change: (s: GameSnapshot) => GameSnapshot) => setSnap(s => {
    const next = change(s);
    saveSnapshot(next);
    return next;
  }), []);

  // the connected tab saves; the others (and this one, switched off) follow through the storage event
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === INVENTORY_KEY) setSnap(parseSnapshot(e.newValue)); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let es: EventSource | null = null;
    let retry = 0;
    let flushTimer = 0;
    let lastSeq = 0;
    let batch: BridgeCatch[] = [];
    // read fresh: another tab may have written since this one loaded
    let applied = loadSnapshot().applied;
    let pendingSync: Applied = NO_APPLIED;
    let syncTimer = 0;
    const flushSync = () => {
      const add = pendingSync;
      pendingSync = NO_APPLIED;
      if (add.caught.length || add.glowing.length || add.pond.length || add.raft.length) syncHandler.current(add);
    };
    let release: () => void = () => {};

    const flush = () => {
      const list = batch;
      batch = [];
      if (!list.length) return;
      handler.current(list);
      const upTo = Math.max(...list.map(c => c.seq));
      // the bridge forgets them only now; a failed ack just means they come again (and change nothing)
      fetch(`${BRIDGE_URL}/ack`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ upTo }) })
        .catch(() => {});
    };

    const connect = () => {
      if (stopped) return;
      // a retry keeps saying "not running" until it really connects; 'other' turns into connecting
      setStatus(s => (s === 'down' ? 'down' : 'connecting'));
      const src = new EventSource(`${BRIDGE_URL}/events`);
      es = src;
      src.onopen = () => setStatus('connected');
      const keep = (patch: Partial<GameSnapshot>) => setSnap(s => {
        const next = { ...s, ...patch };
        saveSnapshot(next);
        return next;
      });
      // the album and the pond: only what was not written before (so an undo or an uncheck sticks until the game adds more)
      const sync = (album: { caught: number[]; glowing: number[] } | null, pond: number[] | null, raft: number[] | null = null) => {
        const add = newFromGame(applied, album, pond, raft);
        if (!add.caught.length && !add.glowing.length && !add.pond.length && !add.raft.length) return;
        applied = withApplied(applied, add);
        keep({ applied });
        // the album and the pond come as separate messages: one toast (and one undo) for what arrives together
        pendingSync = withApplied(pendingSync, add);
        clearTimeout(syncTimer);
        syncTimer = window.setTimeout(flushSync, BATCH_MS);
      };
      src.addEventListener('hello', e => {
        const data = (e as MessageEvent<string>).data;
        const l = parseLocation(data);
        if (l) setLocation(l);
        // an older bridge (no inventory in hello) leaves what we have
        const inv = parseInventory(data, true);
        if (inv) keep({ inventory: inv });
        const v = parseData(data);
        sync(toAlbum(v?.album), toPond(v?.pond)?.fish ?? null, toPond(v?.raft)?.fish ?? null);
      });
      src.addEventListener('album', e => sync(toAlbum(parseData((e as MessageEvent<string>).data)), null));
      src.addEventListener('pond', e => sync(null, toPond(parseData((e as MessageEvent<string>).data))?.fish ?? null));
      // Lucky Raft unlocks have the pond's shape: { at, fish }
      src.addEventListener('raft', e => sync(null, null, toPond(parseData((e as MessageEvent<string>).data))?.fish ?? null));
      src.addEventListener('inventory', e => {
        const inv = parseInventory((e as MessageEvent<string>).data);
        if (inv) keep({ inventory: inv });
      });
      src.addEventListener('location', e => {
        const l = parseLocation((e as MessageEvent<string>).data);
        if (l) setLocation(l);
      });
      src.addEventListener('catch', e => {
        const c = parseCatch((e as MessageEvent<string>).data);
        if (!c || c.seq <= lastSeq) return;
        lastSeq = c.seq;
        batch.push(c);
        setSnap(s => {
          if (s.last && s.last.at > c.at) return s;
          const next = { ...s, last: { netId: c.netId, glowing: c.glowing, worth: c.worth, at: c.at } };
          saveSnapshot(next);
          return next;
        });
        clearTimeout(flushTimer);
        flushTimer = window.setTimeout(flush, BATCH_MS);
      });
      src.onerror = () => {
        setStatus('down');
        // a refused connection (bridge not running, permission denied) closes for good: try again later
        if (src.readyState === EventSource.CLOSED) {
          src.close();
          retry = window.setTimeout(connect, RETRY_MS);
        }
      };
    };

    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    if (!locks) connect();
    else {
      // before the lock is ours, switching off cancels the wait; once it is, it lets the lock go
      const abort = new AbortController();
      release = () => abort.abort();
      locks.query().then(q => {
        if (!stopped && q.held?.some(l => l.name === LOCK)) setStatus('other');
      }).catch(() => {});
      locks.request(LOCK, { signal: abort.signal }, () => new Promise<void>(resolve => {
        if (stopped) return resolve();
        release = resolve;
        connect();
      })).catch(() => { /* aborted */ });
    }

    return () => {
      stopped = true;
      clearTimeout(retry);
      clearTimeout(flushTimer);
      flush();
      clearTimeout(syncTimer);
      flushSync();
      es?.close();
      release();
      // the next switch-on starts from scratch
      setStatus('connecting');
      setLocation(null);
    };
  }, [enabled]);

  return {
    status: enabled ? status : 'off' as BridgeStatus,
    location: enabled ? location : null,
    // also without the bridge: an imported log left it here
    inventory: snap.inventory,
    last: enabled ? snap.last : null,
    update,
  };
}
