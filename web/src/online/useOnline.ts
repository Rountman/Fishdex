// Loads the hourly player counts for the picked period. Admin only: the API refuses everyone else.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../breeders/api';
import { isOnlineLog, rangeDays, type OnlineLog, type Range } from './online';

export type OnlineState = {
  /** The last answer: stays on screen while another period loads. */
  log: OnlineLog | null;
  /** The period `log` is for. */
  range: Range;
  status: 'loading' | 'ok' | 'error';
  retry: () => void;
};

export function useOnline(token: string | null, range: Range): OnlineState {
  const [got, setGot] = useState<{ log: OnlineLog; range: Range } | null>(null);
  /** Which request failed: another period or a retry asks again. */
  const [failed, setFailed] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const key = `${range}:${tick}`;

  useEffect(() => {
    if (!token) return;
    let live = true;
    api.online(token, rangeDays(range)).then(log => {
      if (!isOnlineLog(log)) throw new Error('bad online log');
      if (live) { setGot({ log, range }); setFailed(null); }
    }).catch(() => { if (live) setFailed(key); });
    return () => { live = false; };
  }, [token, range, key]);

  const retry = useCallback(() => setTick(n => n + 1), []);
  return {
    log: got?.log ?? null, range: got?.range ?? range,
    status: failed === key ? 'error' : got?.range === range ? 'ok' : 'loading', retry,
  };
}
