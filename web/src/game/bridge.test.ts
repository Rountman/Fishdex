import { describe, expect, it } from 'vitest';
import { addGameCatches, addGameSync } from '../progress/progress';
import { SCHEMA_VERSION, type Progress } from '../progress/schema';
import { bridgeDownload, bridgeOsOf, parseCatch, parseInventory, parseLocation, toAlbum, toGameCatches, toInventory, toPond } from './bridge';
import { newFromGame, NO_APPLIED, parseSnapshot, withApplied } from './inventoryStore';

const T0 = new Date('2026-12-25T10:00:00Z');
const AT = Date.parse('2026-12-25T09:38:54Z');
const doc = (fish: Progress['fish']): Progress => ({ version: SCHEMA_VERSION, updatedAt: T0.toISOString(), fish, furniture: {} });

describe('parseCatch', () => {
  it('reads a catch event from the bridge', () => {
    expect(parseCatch(JSON.stringify({ seq: 3, type: 'catch', netId: 400, glowing: false, length: 22, worth: 4, at: AT }))).toEqual(
      { seq: 3, netId: 400, glowing: false, length: 22, worth: 4, at: AT });
  });
  it('rejects what is not a catch', () => {
    for (const bad of ['', 'x', 'null', '{}', '{"seq":1}', '{"seq":1,"netId":-1}', '{"seq":"1","netId":400}']) expect(parseCatch(bad)).toBeNull();
  });
  it('fills missing optional fields safely', () => {
    const c = parseCatch('{"seq":1,"netId":400,"glowing":"yes","worth":"5"}')!;
    expect(c.glowing).toBe(false);
    expect(c.worth).toBeNull();
    expect(Number.isFinite(c.at)).toBe(true);
  });
});

describe('parseLocation', () => {
  it('reads hello and location events', () => {
    expect(parseLocation('{"version":1,"location":{"locationId":3,"sublocationId":null}}')).toEqual({ locationId: 3, sublocationId: null });
    expect(parseLocation('{"locationId":11,"sublocationId":6}')).toEqual({ locationId: 11, sublocationId: 6 });
    expect(parseLocation('nope')).toBeNull();
  });
});

describe('toGameCatches', () => {
  it('maps fishao.net ids to progress ids and lists unknown fish', () => {
    const byNet = new Map([[400, 'blue-tang']]);
    const list = [400, 999].map((netId, i) => ({ seq: i + 1, netId, glowing: i === 0, length: 1, worth: null, at: AT }));
    expect(toGameCatches(list, byNet)).toEqual({ catches: [{ id: 'blue-tang', glowing: true, at: AT }], unknown: [999] });
  });
});

describe('addGameCatches', () => {
  it('checks caught with the time of the catch', () => {
    const p = addGameCatches(doc({}), [{ id: 'a', glowing: false, at: AT }], T0);
    expect(p.fish.a).toEqual({ caught: true, caughtGlowing: false, caughtAt: new Date(AT).toISOString() });
    expect(p.updatedAt).toBe(T0.toISOString());
  });
  it('a glowing catch checks only the glowing state (they count apart)', () => {
    const p = addGameCatches(doc({}), [{ id: 'a', glowing: true, at: AT }], T0);
    expect(p.fish.a).toEqual({ caught: false, caughtGlowing: true });
  });
  it('never unchecks and keeps the first catch time and other states', () => {
    const first = '2026-01-01T00:00:00.000Z';
    const start = doc({ a: { caught: true, caughtGlowing: false, caughtAt: first, bred: true } });
    const p = addGameCatches(start, [{ id: 'a', glowing: true, at: AT }], T0);
    expect(p.fish.a).toEqual({ caught: true, caughtGlowing: true, caughtAt: first, bred: true });
  });
  it('returns the same document when nothing changes', () => {
    const start = doc({ a: { caught: true, caughtGlowing: true } });
    expect(addGameCatches(start, [{ id: 'a', glowing: false, at: AT }, { id: 'a', glowing: true, at: AT }], T0)).toBe(start);
    expect(addGameCatches(start, [], T0)).toBe(start);
  });
  it('the same fish twice in one batch is written once', () => {
    const p = addGameCatches(doc({}), [{ id: 'a', glowing: false, at: AT }, { id: 'a', glowing: false, at: AT + 1000 }], T0);
    expect(p.fish.a.caughtAt).toBe(new Date(AT).toISOString());
  });
});

describe('inventory', () => {
  const items = [{ netId: 528, glowing: false, count: 3, worth: 45 }, { netId: 75, glowing: true, count: 1, worth: null }];
  it('reads the inventory event and the one inside hello', () => {
    expect(parseInventory(JSON.stringify({ at: AT, items }))).toEqual({ at: AT, items });
    expect(parseInventory(JSON.stringify({ version: 2, location: null, inventory: { at: AT, items } }), true)).toEqual({ at: AT, items });
    // a bridge without inventory says nothing; one that has not seen it yet says null
    expect(parseInventory(JSON.stringify({ version: 1, location: null }), true)).toBeUndefined();
    expect(parseInventory(JSON.stringify({ version: 2, inventory: null }), true)).toBeNull();
    expect(parseInventory('nope')).toBeUndefined();
  });
  it('drops items it cannot trust', () => {
    expect(toInventory({ at: AT, items: [{ netId: -1, count: 1 }, { netId: 5, count: 0 }, { netId: 5, count: 2.5 }, { netId: 7, count: 2, worth: 'x' }] }))
      .toEqual({ at: AT, items: [{ netId: 7, glowing: false, count: 2, worth: null }] });
    expect(toInventory({ items: [] })).toBeNull();
  });
  it('reads back what was saved, and nothing from another version', () => {
    const last = { netId: 528, glowing: false, worth: 45, at: AT };
    expect(parseSnapshot(JSON.stringify({ version: 1, inventory: { at: AT, items }, last }))).toEqual({ inventory: { at: AT, items }, last, applied: { caught: [], glowing: [], pond: [], raft: [] } });
    const applied = { caught: [1, 2], glowing: [3], pond: [190], raft: [75] };
    expect(parseSnapshot(JSON.stringify({ version: 1, inventory: null, last: null, applied })).applied).toEqual(applied);
    expect(parseSnapshot(JSON.stringify({ version: 2, inventory: { at: AT, items } }))).toEqual({ inventory: null, last: null, applied: { caught: [], glowing: [], pond: [], raft: [] } });
    expect(parseSnapshot('{')).toEqual({ inventory: null, last: null, applied: { caught: [], glowing: [], pond: [], raft: [] } });
    expect(parseSnapshot(null)).toEqual({ inventory: null, last: null, applied: { caught: [], glowing: [], pond: [], raft: [] } });
  });
});

describe('album and pond', () => {
  it('reads what the bridge sends, and nothing it cannot trust', () => {
    expect(toAlbum({ at: AT, caught: [16, -1, 'x', 17], glowing: [18] })).toEqual({ at: AT, caught: [16, 17], glowing: [18] });
    expect(toAlbum({ at: AT, caught: [16] })).toBeNull();
    expect(toAlbum(null)).toBeNull();
    expect(toPond({ at: AT, fish: [190, 0] })).toEqual({ at: AT, fish: [190] });
    expect(toPond({ fish: [190] })).toBeNull();
  });
  it('writes only what the game added since last time', () => {
    const first = newFromGame(NO_APPLIED, { caught: [16, 17], glowing: [18] }, [190]);
    expect(first).toEqual({ caught: [16, 17], glowing: [18], pond: [190], raft: [] });
    const applied = withApplied(NO_APPLIED, first);
    expect(newFromGame(applied, { caught: [16, 17, 400], glowing: [18] }, null)).toEqual({ caught: [400], glowing: [], pond: [], raft: [] });
    expect(newFromGame(applied, null, [190, 198])).toEqual({ caught: [], glowing: [], pond: [198], raft: [] });
    const raft = withApplied(applied, newFromGame(applied, null, null, [75, 804]));
    expect(newFromGame(raft, null, null, [75, 804, 800])).toEqual({ caught: [], glowing: [], pond: [], raft: [800] });
  });
});

describe('addGameSync', () => {
  it('checks caught, glowing and bred, never unchecks, keeps the rest', () => {
    const start = doc({ a: { caught: true, caughtGlowing: false, caughtAt: '2026-01-01T00:00:00.000Z' }, c: { caught: false, caughtGlowing: true } });
    const p = addGameSync(start, { caught: ['a', 'b'], glowing: ['a'], bred: ['c'], unlocked: ['d'] }, T0);
    expect(p.fish.d).toEqual({ caught: false, caughtGlowing: false, unlocked: true });
    expect(p.fish.a).toEqual({ caught: true, caughtGlowing: true, caughtAt: '2026-01-01T00:00:00.000Z' });
    expect(p.fish.b).toEqual({ caught: true, caughtGlowing: false });
    expect(p.fish.c).toEqual({ caught: false, caughtGlowing: true, bred: true });
  });
  it('returns the same document when the journal already has it all', () => {
    const start = doc({ a: { caught: true, caughtGlowing: true, bred: true } });
    expect(addGameSync(start, { caught: ['a'], glowing: ['a'], bred: ['a'] }, T0)).toBe(start);
  });
});

describe('bridge download', () => {
  it('offers the Mac bridge on a Mac and the Windows one elsewhere', () => {
    expect(bridgeOsOf({ userAgentData: { platform: 'macOS' } })).toBe('mac');
    expect(bridgeOsOf({ platform: 'MacIntel', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' })).toBe('mac');
    expect(bridgeOsOf({ userAgentData: { platform: 'Windows' }, platform: 'Win32' })).toBe('win');
    expect(bridgeOsOf({ platform: 'Linux x86_64' })).toBe('win');
    expect(bridgeOsOf(undefined)).toBe('win');
  });
  it('links the newest release asset', () => {
    expect(bridgeDownload('win')).toBe('https://github.com/Rountman/Fishdex/releases/latest/download/fishdex-bridge.exe');
    expect(bridgeDownload('mac')).toBe('https://github.com/Rountman/Fishdex/releases/latest/download/fishdex-bridge-macos.zip');
  });
});
