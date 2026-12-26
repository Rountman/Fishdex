import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import worker, { type Env } from '../src/index';
import { MARKET_CRON, MARKET_URL } from '../src/market';
import { decodeOnline, ONLINE_CRON, ONLINE_URL, OnlineError, recordOnline, type OnlineLog } from '../src/online';
import { memoryDb } from './sqlite';

const API = 'https://api.test';
const WEB = 'https://rountman.github.io';
const ADMIN = '428601328571514900';
const HOUR = 3600e3;
const T0 = Date.parse('2026-12-26T22:00:00Z');

let clock: number;
let db: ReturnType<typeof memoryDb>;
/** What the fake fishao.net answers; an Error = the request itself fails. */
let answer: { status: number; body: string } | Error;
let fetched: string[];
let discordId = ADMIN;

const fakeFetch: typeof fetch = async input => {
  const url = String(input);
  if (url.endsWith('/oauth2/token')) return Response.json({ access_token: 'at' });
  if (url.endsWith('/users/@me')) return Response.json({ id: discordId, avatar: null });
  fetched.push(url);
  if (answer instanceof Error) throw answer;
  return new Response(answer.body, { status: answer.status });
};

let app: ReturnType<typeof createApp>;
beforeEach(() => {
  clock = T0;
  db = memoryDb();
  answer = { status: 200, body: '{"online":560}' };
  fetched = [];
  app = createApp({
    db, fetch: fakeFetch, now: () => clock,
    config: { clientId: 'cid', clientSecret: 'secret', adminIds: new Set([ADMIN]), allowedOrigins: [WEB] },
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const call = (path: string, token?: string) =>
  app(new Request(API + path, { headers: { Origin: WEB, ...(token ? { Authorization: `Bearer ${token}` } : {}) } }));
async function login(id: string) {
  discordId = id;
  const start = await call(`/auth/login?return=${encodeURIComponent(`${WEB}/Fishdex/`)}`);
  const state = new URL(start.headers.get('Location')!).searchParams.get('state')!;
  const back = await call(`/auth/callback?code=c&state=${state}`);
  return /^#session=([\w-]+)$/.exec(new URL(back.headers.get('Location')!).hash)![1];
}
const rows = () => db.raw.prepare('SELECT at, players, error FROM online ORDER BY at').all().map(r => ({ ...r }));

describe('decodeOnline', () => {
  it('reads the number and nothing else', () => {
    expect(decodeOnline('{"online":560}')).toBe(560);
    expect(decodeOnline('{"online":0}')).toBe(0);
    for (const bad of ['', '<html>', 'null', '560', '{}', '{"online":"560"}', '{"online":-1}', '{"online":1.5}', '{"online":null}', '{"online":1e9}']) {
      expect(() => decodeOnline(bad), bad).toThrow(OnlineError);
    }
  });
});

describe('recordOnline', () => {
  it('stores one row per hour, on the full hour', async () => {
    expect(await recordOnline(db, fakeFetch, T0 + 7e3)).toEqual({ players: 560 });
    answer = { status: 200, body: '{"online":421}' };
    await recordOnline(db, fakeFetch, T0 + HOUR);
    expect(fetched).toEqual([ONLINE_URL, ONLINE_URL]);
    expect(rows()).toEqual([{ at: T0, players: 560, error: null }, { at: T0 + HOUR, players: 421, error: null }]);
  });

  it('stores a failed hour with the reason, after a single request', async () => {
    answer = { status: 403, body: 'blocked' };
    expect(await recordOnline(db, fakeFetch, T0)).toEqual({ error: 'HTTP 403' });
    expect(fetched).toHaveLength(1);
    answer = new TypeError('fetch failed');
    await recordOnline(db, fakeFetch, T0 + HOUR);
    answer = new DOMException('too slow', 'TimeoutError');
    await recordOnline(db, fakeFetch, T0 + 2 * HOUR);
    answer = { status: 200, body: '<html>maintenance</html>' };
    await recordOnline(db, fakeFetch, T0 + 3 * HOUR);
    expect(rows().map(r => r.error)).toEqual(['HTTP 403', 'network', 'timeout', 'not JSON']);
  });

  it('a repeated run fills a failed hour in, but a failure never deletes a number', async () => {
    answer = { status: 500, body: '' };
    await recordOnline(db, fakeFetch, T0);
    answer = { status: 200, body: '{"online":300}' };
    await recordOnline(db, fakeFetch, T0);
    expect(rows()).toEqual([{ at: T0, players: 300, error: null }]);
    answer = { status: 500, body: '' };
    await recordOnline(db, fakeFetch, T0);
    expect(rows()).toEqual([{ at: T0, players: 300, error: null }]);
  });
});

describe('the cron trigger', () => {
  const run = (cron: string) => {
    vi.stubGlobal('fetch', fakeFetch);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const event = { cron, scheduledTime: T0, noRetry() {} } as unknown as ScheduledController;
    return worker.scheduled(event, { DB: db } as unknown as Env);
  };

  it('wrangler.toml runs only the hourly player count, not the blocked market', () => {
    const toml = readFileSync(join(import.meta.dirname, '..', 'wrangler.toml'), 'utf8');
    expect(/^crons = (.*)$/m.exec(toml)![1].trim()).toBe(JSON.stringify([ONLINE_CRON]));
  });

  it('counts players and leaves the market alone', async () => {
    await run(ONLINE_CRON);
    expect(fetched).toEqual([ONLINE_URL]);
    expect(rows()).toEqual([{ at: T0, players: 560, error: null }]);
  });

  it('still knows the market cron', async () => {
    await run(MARKET_CRON);
    expect(fetched).toEqual([MARKET_URL]);
    expect(rows()).toEqual([]);
  });
});

describe('GET /admin/online', () => {
  it('is for admins only', async () => {
    await recordOnline(db, fakeFetch, T0);
    const none = await call('/admin/online');
    expect(none.status).toBe(401);
    expect(await none.json()).toEqual({ error: 'unauthorized' });
    const other = await call('/admin/online', await login('100000000000000002'));
    expect(other.status).toBe(403);
    expect(await other.json()).toEqual({ error: 'forbidden' });
  });

  it('answers the samples, the failed hours and the last run, never cached', async () => {
    const token = await login(ADMIN);
    expect(await (await call('/admin/online', token)).json()).toEqual({ samples: [], failed: 0, last: null });
    await recordOnline(db, fakeFetch, T0 - 2 * HOUR);
    await recordOnline(db, fakeFetch, T0 - HOUR);
    answer = { status: 403, body: '' };
    await recordOnline(db, fakeFetch, T0);
    const res = await call('/admin/online', token);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual({
      samples: [[T0 - 2 * HOUR, 560], [T0 - HOUR, 560]], failed: 1, last: { at: T0, players: null, error: 'HTTP 403' },
    } satisfies OnlineLog);
  });

  it('goes back 90 days unless asked otherwise', async () => {
    const token = await login(ADMIN);
    for (const d of [200, 50, 1]) await recordOnline(db, fakeFetch, T0 - d * 24 * HOUR);
    const count = async (q: string) => (await (await call(`/admin/online${q}`, token)).json() as OnlineLog).samples.length;
    expect(await count('')).toBe(2);
    expect(await count('?days=7')).toBe(1);
    expect(await count('?days=365')).toBe(3);
    for (const bad of ['0', '-1', 'x', '', '9999']) expect((await call(`/admin/online?days=${bad}`, token)).status, bad).toBe(400);
  });
});
