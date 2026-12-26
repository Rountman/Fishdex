// How many players are online in the game, once an hour, for the admin's statistics ("when is it quiet?").
// fishao.net shows the number on its home page and reads it from GET /online -> {"online": 560}. Unlike the
// wiki, that address answers automated requests (robots.txt allows everything; checked 2026-12-26). If it ever
// refuses (HTTP 403), the hour is stored as failed with the reason: we do not work around a block.
import type { Db } from './app';
import { MARKET_UA } from './market';

export const ONLINE_URL = 'https://www.fishao.net/online';
/** Must be the cron in wrangler.toml (a test compares them): every full hour. */
export const ONLINE_CRON = '0 * * * *';
const HOUR = 3600e3;
const TIMEOUT = 15e3;
/** GET /admin/online answers this many days unless asked for others. */
export const DEFAULT_DAYS = 90;
export const MAX_DAYS = 3660;

export class OnlineError extends Error {}

export function decodeOnline(text: string): number {
  let doc: unknown;
  try { doc = JSON.parse(text); } catch { throw new OnlineError('not JSON'); }
  const n = doc && typeof doc === 'object' ? (doc as { online?: unknown }).online : undefined;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 1e6) throw new OnlineError('no player count');
  return n;
}

/** One request, no retry: a missing hour does not hurt the statistics. */
async function fetchOnline(fetchFn: typeof fetch): Promise<number> {
  let res: Response;
  let text: string;
  try {
    res = await fetchFn(ONLINE_URL, {
      headers: { 'User-Agent': MARKET_UA, Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT),
    });
    text = await res.text();
  } catch (e) {
    throw new OnlineError(e instanceof Error && e.name === 'TimeoutError' ? 'timeout' : 'network');
  }
  if (!res.ok) throw new OnlineError(`HTTP ${res.status}`);
  return decodeOnline(text);
}

/** Stores the hour `at` belongs to. A cron run repeated for the same hour never replaces a number with a failure. */
export async function recordOnline(db: Db, fetchFn: typeof fetch, at: number): Promise<{ players: number } | { error: string }> {
  const hour = Math.floor(at / HOUR) * HOUR;
  try {
    const players = await fetchOnline(fetchFn);
    await db.prepare('INSERT INTO online (at, players) VALUES (?, ?) ON CONFLICT (at) DO UPDATE SET players = excluded.players, error = NULL')
      .bind(hour, players).run();
    return { players };
  } catch (e) {
    if (!(e instanceof OnlineError)) throw e;
    await db.prepare('INSERT OR IGNORE INTO online (at, error) VALUES (?, ?)').bind(hour, e.message).run();
    return { error: e.message };
  }
}

export type OnlineLog = {
  /** [hour, players], oldest first. The browser groups them by hour of the day in the time zone picked there. */
  samples: [number, number][];
  /** Hours without a number in the same period. */
  failed: number;
  /** The newest row, to tell "the bot runs" from "the bot is being refused". */
  last: { at: number; players: number | null; error: string | null } | null;
};

export async function onlineLog(db: Db, now: number, days: number): Promise<OnlineLog> {
  const { results } = await db.prepare('SELECT at, players, error FROM online WHERE at > ? ORDER BY at')
    .bind(now - days * 24 * HOUR).all<{ at: number; players: number | null; error: string | null }>();
  const samples = results.flatMap(r => (r.players === null ? [] : [[r.at, r.players] as [number, number]]));
  return { samples, failed: results.length - samples.length, last: results.at(-1) ?? null };
}
