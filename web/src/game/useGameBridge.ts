// Most do hry: listens to the local bridge while "Propojit s hrou" is on.
// Only one Fishdex tab listens at a time (Web Locks), so two tabs never write the same catches over each other.
import { useEffect, useRef, useState } from 'react';
import { BRIDGE_URL, parseCatch, parseLocation, type BridgeCatch, type BridgeLocation } from './bridge';

/** off = switched off; other = another Fishdex tab is connected; down = bridge not running (keeps retrying). */
export type BridgeStatus = 'off' | 'other' | 'connecting' | 'connected' | 'down';

const LOCK = 'fishdex:game-bridge';
const RETRY_MS = 5000;
/** Catches queued while Fishdex was closed arrive in a burst: one toast for the lot. */
const BATCH_MS = 250;

export function useGameBridge(enabled: boolean, onCatches: (list: BridgeCatch[]) => void) {
  // the live state while switched on; switched off, the hook says 'off' whatever was last seen
  const [status, setStatus] = useState<Exclude<BridgeStatus, 'off'>>('connecting');
  const [location, setLocation] = useState<BridgeLocation | null>(null);
  const handler = useRef(onCatches);
  useEffect(() => { handler.current = onCatches; });

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let es: EventSource | null = null;
    let retry = 0;
    let flushTimer = 0;
    let lastSeq = 0;
    let batch: BridgeCatch[] = [];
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
      src.addEventListener('hello', e => {
        const l = parseLocation((e as MessageEvent<string>).data);
        if (l) setLocation(l);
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
      es?.close();
      release();
      // the next switch-on starts from scratch
      setStatus('connecting');
      setLocation(null);
    };
  }, [enabled]);

  return { status: enabled ? status : 'off' as BridgeStatus, location: enabled ? location : null };
}
