// Today's Fish Market prices from our API, loaded only when a view needs them. The last answer is
// kept in localStorage (guarded like everything else), so prices show at once and survive an outage.
import { useEffect, useRef, useState } from 'react';
import { api, API_URL, ApiError } from '../breeders/api';
import { browserStorage } from '../progress/storage';
import type { MarketData } from './market';

export const MARKET_KEY = 'fishdex:market:v1';
/** The API refetches fishao.net hourly; asking more often than this brings nothing new. */
const FRESH_MS = 15 * 60e3;

/**
 * off = no API in this build, idle = not asked yet, loading = first load, ok = prices shown,
 * stale = refresh failed, the last known prices are shown, none = the API has no prices yet,
 * error = the API could not be reached.
 */
export type MarketStatus = 'off' | 'idle' | 'loading' | 'ok' | 'stale' | 'none' | 'error';
export type MarketState = { status: MarketStatus; data: MarketData | null };

type Cached = { savedAt: number; data: MarketData };

const isPrices = (v: unknown): v is MarketData['prices'] =>
  !!v && typeof v === 'object' && Object.values(v).every(p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite));
export const isMarketData = (v: unknown): v is MarketData => {
  const d = v as MarketData | null;
  return !!d && Number.isFinite(d.seenAt) && Number.isFinite(d.checkedAt) && isPrices(d.prices);
};

function readCache(): Cached | null {
  try {
    const raw = browserStorage()?.getItem(MARKET_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as Cached;
    return Number.isFinite(c?.savedAt) && isMarketData(c.data) ? c : null;
  } catch {
    return null;
  }
}
function writeCache(data: MarketData) {
  try { browserStorage()?.setItem(MARKET_KEY, JSON.stringify({ savedAt: Date.now(), data } satisfies Cached)); } catch { /* shown anyway */ }
}

export function useMarket(wanted: boolean): MarketState {
  const [state, setState] = useState<MarketState>(() => {
    if (!API_URL) return { status: 'off', data: null };
    const c = readCache();
    return c ? { status: 'ok', data: c.data } : { status: 'idle', data: null };
  });
  const asked = useRef(0);

  useEffect(() => {
    if (!wanted || !API_URL) return;
    const load = () => {
      if (document.visibilityState === 'hidden') return;
      const c = readCache();
      // another tab may have fetched newer prices
      if (c) setState(s => (!s.data || c.data.checkedAt > s.data.checkedAt ? { status: 'ok', data: c.data } : s));
      if ((c && Date.now() - c.savedAt < FRESH_MS) || Date.now() - asked.current < FRESH_MS) return;
      asked.current = Date.now();
      api.market()
        .then(data => {
          if (!isMarketData(data)) throw new Error('bad market data');
          writeCache(data);
          setState({ status: 'ok', data });
        })
        .catch((e: unknown) => setState(s => ({
          status: s.data ? 'stale' : e instanceof ApiError && e.status === 404 ? 'none' : 'error', data: s.data,
        })));
    };
    load();
    // a page left open keeps up: prices change during the day too
    const timer = window.setInterval(load, 60e3);
    document.addEventListener('visibilitychange', load);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', load); };
  }, [wanted]);

  // asked for and nothing yet: the effect above is loading it
  return wanted && state.status === 'idle' ? { status: 'loading', data: null } : state;
}
