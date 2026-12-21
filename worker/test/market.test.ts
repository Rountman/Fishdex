import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { decodeMarket, KEEP_MS, MARKET_URL, MarketError, MIN_FISH, refreshMarket } from '../src/market';
import { BEFORE_CUT, CURRENT, encodeMarket, fullMarket, KNOWN_OFF, REAL } from './market-fixture';
import { memoryDb } from './sqlite';

const API = 'https://api.test';
const WEB = 'https://rountman.github.io';
const ADMIN = '428601328571514900';
const HOUR = 3600e3;
const KEY = 'market-key-0123456789abcdef';

let clock: number;
let db: ReturnType<typeof memoryDb>;
/** What the fake fishao.net answers. */
let page: { status: number; body: string };
let fetched: { url: string; ua: string | null }[];
let discordId = ADMIN;

const fakeFetch: typeof fetch = async (input, init) => {
  const url = String(input);
  if (url === MARKET_URL) {
    fetched.push({ url, ua: new Headers(init?.headers).get('User-Agent') });
    return new Response(page.body, { status: page.status });
  }
  if (url.endsWith('/oauth2/token')) return Response.json({ access_token: 'at' });
  if (url.endsWith('/users/@me')) return Response.json({ id: discordId, avatar: null });
  throw new Error(`unexpected fetch ${url}`);
};

let app: ReturnType<typeof createApp>;
beforeEach(() => {
  clock = Date.parse('2026-12-03T12:17:00Z');
  db = memoryDb();
  page = { status: 200, body: encodeMarket(fullMarket()) };
  fetched = [];
  discordId = ADMIN;
  app = createApp({
    db, fetch: fakeFetch, now: () => clock,
    config: { clientId: 'cid', clientSecret: 'secret', adminIds: new Set([ADMIN]), allowedOrigins: [WEB], marketKey: KEY },
  });
});

const call = (method: string, path: string, token?: string) =>
  app(new Request(API + path, { method, headers: { Origin: WEB, ...(token ? { Authorization: `Bearer ${token}` } : {}) } }));

async function login(id: string) {
  discordId = id;
  const start = await call('GET', `/auth/login?return=${encodeURIComponent(`${WEB}/Fishdex/`)}`);
  const state = new URL(start.headers.get('Location')!).searchParams.get('state')!;
  const back = await call('GET', `/auth/callback?code=c&state=${state}`);
  return /^#session=([\w-]+)$/.exec(new URL(back.headers.get('Location')!).hash)![1];
}

const rows = () => db.raw.prepare('SELECT id, seen_at, checked_at FROM market ORDER BY id').all() as { id: number; seen_at: number; checked_at: number }[];

describe('decodeMarket', () => {
  it('reads the SvelteKit data layout with shared values', () => {
    const p = decodeMarket(page.body);
    expect(Object.keys(p)).toHaveLength(620);
    expect(p['528']).toEqual([38949, 116847, 95]);      // Albino Alligator Gar, as on the page
    expect(p['732']).toEqual([23760, 71280, 93]);
    for (const [id, v] of Object.entries(REAL)) expect(p[id], id).toEqual(v);
  });

  it('reads -0 the way devalue writes it (index -6), e.g. no change since yesterday', () => {
    const prices = fullMarket();
    prices['14'] = [118, 355, -0];
    const body = encodeMarket(prices);
    expect(body).toContain('"change":-6');
    expect(decodeMarket(body)['14']).toEqual([118, 355, 0]);
    // the other special values (undefined, NaN, Infinity) are not prices
    for (const special of [-1, -3, -4]) {
      expect(() => decodeMarket(body.replace('"change":-6', `"change":${special}`))).toThrow(MarketError);
    }
  });

  it('rejects anything that is not the market page', () => {
    const bad = [
      'not json', '{}', '{"nodes":[]}',
      JSON.stringify({ nodes: [{ type: 'data', data: [{ other: 1 }, 2] }] }),
      encodeMarket(fullMarket(MIN_FISH - Object.keys(REAL).length - 1)),             // too few fish
      JSON.stringify({ nodes: [{ type: 'data', data: [{ prices: 1 }, { 14: 99 }] }] }),  // index out of range
      JSON.stringify({ nodes: [{ type: 'data', data: [{ prices: 1 }, { 14: 2 }, { price: 3, shiny: 3, change: 3 }, -5] }] }),
      JSON.stringify({ nodes: [{ type: 'data', data: [{ prices: 1 }, { abc: 2 }, { price: 3, shiny: 3, change: 3 }, 5] }] }),
      JSON.stringify({ nodes: [{ type: 'data', data: [{ prices: 1 }, { 14: 2 }, { price: 3, shiny: 3, change: 3 }, 'x'] }] }),
    ];
    for (const b of bad) expect(() => decodeMarket(b), b.slice(0, 60)).toThrow(MarketError);
  });
});

describe('refreshMarket', () => {
  it('stores a snapshot, then only bumps checked_at while prices stay', async () => {
    expect(await refreshMarket(db, fakeFetch, clock)).toBe('new');
    expect(fetched[0].ua).toMatch(/^FishdexBot\//);
    clock += HOUR;
    expect(await refreshMarket(db, fakeFetch, clock)).toBe('same');
    expect(rows()).toEqual([{ id: 1, seen_at: clock - HOUR, checked_at: clock }]);
  });

  it('adds a snapshot when prices change and drops ones older than 90 days', async () => {
    await refreshMarket(db, fakeFetch, clock);
    clock += KEEP_MS + HOUR;
    page.body = encodeMarket(fullMarket(520, 7));
    expect(await refreshMarket(db, fakeFetch, clock)).toBe('new');
    expect(rows().map(r => r.id)).toEqual([2]);
  });

  it('keeps the last snapshot when the wiki fails or changes shape', async () => {
    await refreshMarket(db, fakeFetch, clock);
    page = { status: 403, body: '<html>blocked</html>' };
    await expect(refreshMarket(db, fakeFetch, clock + HOUR)).rejects.toThrow('HTTP 403');
    page = { status: 200, body: '{"nodes":[]}' };
    await expect(refreshMarket(db, fakeFetch, clock + 2 * HOUR)).rejects.toThrow(MarketError);
    expect(rows()).toEqual([{ id: 1, seen_at: clock, checked_at: clock }]);
  });
});

describe('GET /market', () => {
  it('is 404 until the first snapshot', async () => {
    const res = await call('GET', '/market');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'no_market' });
  });

  it('serves the latest prices, cacheable, with CORS', async () => {
    await refreshMarket(db, fakeFetch, clock);
    clock += HOUR;
    await refreshMarket(db, fakeFetch, clock);
    const res = await call('GET', '/market');
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=300');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(WEB);
    const body = await res.json() as { seenAt: number; checkedAt: number; prices: Record<string, number[]> };
    expect(body.seenAt).toBe(clock - HOUR);
    expect(body.checkedAt).toBe(clock);
    expect(body.prices['528']).toEqual([38949, 116847, 95]);
  });
});

describe('POST /admin/market/refresh', () => {
  it('is for admins only', async () => {
    expect((await call('POST', '/admin/market/refresh')).status).toBe(401);
    expect((await call('POST', '/admin/market/refresh', await login('100000000000000002'))).status).toBe(403);
    expect(fetched).toHaveLength(0);
  });

  it('fetches right away and reports why it failed', async () => {
    const token = await login(ADMIN);
    expect(await (await call('POST', '/admin/market/refresh', token)).json()).toEqual({ result: 'new' });
    page = { status: 403, body: 'blocked' };
    const res = await call('POST', '/admin/market/refresh', token);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'market_failed', reason: 'HTTP 403' });
  });
});

describe('POST /market/submit (the admin userscript)', () => {
  const submit = (body: string, key: string | null = KEY) =>
    app(new Request(`${API}/market/submit`, { method: 'POST', headers: key ? { Authorization: `Bearer ${key}` } : {}, body }));

  it('needs the market key', async () => {
    expect((await submit(page.body, null)).status).toBe(401);
    expect((await submit(page.body, 'x'.repeat(32))).status).toBe(401);
    const off = createApp({ db, fetch: fakeFetch, now: () => clock, config: { clientId: 'c', clientSecret: 's', adminIds: new Set(), allowedOrigins: [] } });
    const res = await off(new Request(`${API}/market/submit`, { method: 'POST', headers: { Authorization: `Bearer ${KEY}` }, body: page.body }));
    expect(res.status).toBe(503);
    expect(rows()).toEqual([]);
  });

  it('stores the prices for everyone and checks them against our formula', async () => {
    const real = encodeMarket(CURRENT);
    const res = await submit(real);
    expect(res.status).toBe(200);
    const body = await res.json() as { result: string; fish: number; outOfRangeCount: number; outOfRange: { id: string }[]; unknown: string[] };
    expect(body.result).toBe('new');
    expect(body.fish).toBe(615);
    // every real price of 2026-12-14 fits the formula, but for the four fish whose base we get wrong
    // and three Marshville fish priced before its multiplier went down
    expect(body.outOfRange.map(o => o.id).sort()).toEqual([...KNOWN_OFF, ...BEFORE_CUT].sort());
    expect(body.unknown).toEqual([]);
    expect(((await (await call('GET', '/market')).json()) as { prices: Record<string, number[]> }).prices['528']).toEqual(CURRENT['528']);
    clock += HOUR;
    expect(((await (await submit(real)).json()) as { result: string }).result).toBe('same');
    expect(rows()).toHaveLength(1);
  });

  it('flags prices the formula would not expect', async () => {
    const wrong = { ...CURRENT, '528': [5, 15, 0] as [number, number, number] };
    const body = await (await submit(encodeMarket(wrong))).json() as { outOfRangeCount: number; outOfRange: { id: string }[] };
    expect(body.outOfRangeCount).toBe(KNOWN_OFF.length + BEFORE_CUT.length + 1);
    expect(body.outOfRange.map(o => o.id)).toContain('528');
  });

  it('flags the old, wider market (0.9–2.25 × base) as off the formula', async () => {
    const body = await (await submit(encodeMarket(fullMarket()))).json() as { outOfRange: { id: string }[] };
    expect(body.outOfRange.filter(o => REAL[o.id]).length).toBeGreaterThan(10);
  });

  it('rejects a page that is not the market, keeping the last prices', async () => {
    await submit(page.body);
    const res = await submit('{"nodes":[]}');
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: 'bad_market', reason: 'no prices in the page data' });
    expect((await submit('x'.repeat(300 * 1024))).status).toBe(413);
    expect(rows()).toHaveLength(1);
  });
});
