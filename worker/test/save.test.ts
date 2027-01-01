import { beforeEach, describe, expect, it } from 'vitest';
import { createApp, WRITE_INTERVAL } from '../src/app';
import { cleanSave, MAX_SAVE, SAVE_VERSION } from '../src/save';
import { memoryDb } from './sqlite';

const API = 'https://api.test';
const WEB = 'https://rountman.github.io';
const DATE = '2026-12-25T10:00:00.000Z';

let clock: number;
let db: ReturnType<typeof memoryDb>;
let app: ReturnType<typeof createApp>;
let user = '1';

beforeEach(() => {
  clock = Date.parse('2027-01-01T12:00:00Z');
  db = memoryDb();
  app = createApp({
    db, now: () => clock,
    config: { clientId: 'cid', clientSecret: 'secret', adminIds: new Set(['9'.repeat(18)]), allowedOrigins: [WEB] },
    fetch: async input => (String(input).endsWith('/oauth2/token') ? Response.json({ access_token: 'at' }) : Response.json({ id: user, avatar: null })),
  });
});

const req = (method: string, path: string, token?: string, body?: unknown) => app(new Request(API + path, {
  method, headers: token ? { Authorization: `Bearer ${token}` } : {}, body: body === undefined ? undefined : JSON.stringify(body),
}));
async function login(id: string) {
  user = id.repeat(18);
  const start = await req('GET', `/auth/login?return=${encodeURIComponent(WEB)}`);
  const state = new URL(start.headers.get('Location')!).searchParams.get('state')!;
  const back = await req('GET', `/auth/callback?code=c&state=${state}`);
  return new URL(back.headers.get('Location')!).hash.replace('#session=', '');
}
const doc = (fish: Record<string, unknown> = {}) => ({ version: SAVE_VERSION, fish, furniture: {}, timers: {} });
const caught = { caught: true, caughtGlowing: false };
const put = (token: string, base: number | null, d: unknown = doc()) => req('PUT', '/me/save', token, { base, doc: d });
const get = async (token: string, known?: number) =>
  (await (await req('GET', `/me/save${known === undefined ? '' : `?known=${known}`}`, token)).json() as { save: { updatedAt: number; doc?: unknown } | null }).save;

describe('cleanSave', () => {
  it('keeps every mark of the journal: fish, unlocked, fossils, furniture, timers, and fish the data no longer knows', () => {
    const full = {
      version: SAVE_VERSION,
      fish: {
        pike: { caught: true, caughtGlowing: true, caughtAt: DATE }, ayu: { caught: false, caughtGlowing: false, bred: true },
        'gone-fish': { caught: false, caughtGlowing: false, unlocked: true }, acanthodes: { caught: false, caughtGlowing: false, fossils: ['A', 'D'] },
      },
      furniture: { lamp: { owned: true, ownedAt: DATE }, sofa: { owned: true } },
      timers: { meat: 1_700_000_000_000 },
    };
    expect(cleanSave(full)).toEqual(full);
  });
  it('drops what does not belong there', () => {
    expect(cleanSave({
      ...doc({ a: { ...caught, note: 'x'.repeat(50), caughtAt: 'soon' }, b: { caught: 'yes' }, 'c d': caught, d: 5, e: { caught: false, caughtGlowing: false, fossils: ['Z'] } }),
      furniture: { f: { owned: false } }, timers: { meat: 'now', bob: -1 }, extra: true,
    })).toEqual(doc({ a: caught }));
    expect(Object.keys(cleanSave(JSON.parse(`{"version":${SAVE_VERSION},"fish":{"__proto__":{"caught":true}},"furniture":{},"timers":{}}`))!.fish)).toEqual([]);
  });
  it('refuses other versions and shapes', () => {
    for (const bad of [null, [], {}, { ...doc(), version: SAVE_VERSION + 1 }, { ...doc(), fish: [] }, { version: SAVE_VERSION, fish: {} }]) expect(cleanSave(bad)).toBeNull();
  });
});

describe('/me/save', () => {
  it('needs a login and starts empty', async () => {
    for (const m of ['GET', 'PUT', 'DELETE']) expect((await req(m, '/me/save')).status).toBe(401);
    expect(await get(await login('1'))).toBeNull();
  });

  it('works without a public entry and never shows the journal to anyone else', async () => {
    const mine = await login('1'), other = await login('2'), admin = await login('9');
    expect((await put(mine, null, doc({ pike: caught }))).status).toBe(200);
    expect(await get(mine)).toEqual({ updatedAt: clock, doc: doc({ pike: caught }) });
    expect(await get(other)).toBeNull();
    for (const t of [other, admin, undefined]) expect(await (await req('GET', '/breeders', t)).text()).not.toContain('pike');
  });

  it('the version the browser already has comes without the document', async () => {
    const t = await login('1');
    const { updatedAt } = await (await put(t, null)).json() as { updatedAt: number };
    expect(await get(t, updatedAt)).toEqual({ updatedAt });
    expect(await get(t, updatedAt - 1)).toHaveProperty('doc');
  });

  it('a write over a version somebody replaced is refused and changes nothing', async () => {
    const t = await login('1');
    const first = (await (await put(t, null, doc({ pike: caught }))).json() as { updatedAt: number }).updatedAt;
    clock += WRITE_INTERVAL;
    expect((await put(t, first, doc({ pike: caught, ayu: caught }))).status).toBe(200);
    clock += WRITE_INTERVAL;
    for (const stale of [first, null]) {
      const res = await put(t, stale, doc());
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: 'save_changed' });
    }
    expect((await get(t))!.doc).toEqual(doc({ pike: caught, ayu: caught }));
  });

  it('limits how often and how much is written', async () => {
    const t = await login('1');
    const { updatedAt } = await (await put(t, null)).json() as { updatedAt: number };
    const fast = await put(t, updatedAt);
    expect(fast.status).toBe(429);
    expect(await fast.json()).toEqual({ error: 'rate_limited', retryAfter: 3 });
    expect((await put(t, updatedAt, { junk: 'x'.repeat(MAX_SAVE) })).status).toBe(413);
    expect((await put(t, updatedAt, { version: 99 })).status).toBe(400);
    expect((await req('PUT', '/me/save', t, { base: 'x', doc: doc() })).status).toBe(400);
  });

  it('is deleted on its own, the public entry stays; deleting the entry keeps the save', async () => {
    const t = await login('1');
    await req('PUT', '/me', t, { nick: 'Kapr', fish: [] });
    await put(t, null, doc({ pike: caught }));
    expect((await req('DELETE', '/me', t)).status).toBe(200);
    expect(await get(t)).not.toBeNull();
    expect((await req('DELETE', '/me/save', t)).status).toBe(200);
    expect(await get(t)).toBeNull();
    expect(db.raw.prepare('SELECT COUNT(*) AS n FROM saves').get()).toEqual({ n: 0 });
  });

  it('a banned account can still sync: nothing of it is public', async () => {
    const t = await login('1');
    db.raw.exec('UPDATE users SET banned = 1');
    expect((await put(t, null)).status).toBe(200);
  });
});
