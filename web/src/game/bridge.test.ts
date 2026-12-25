import { describe, expect, it } from 'vitest';
import { addGameCatches } from '../progress/progress';
import { SCHEMA_VERSION, type Progress } from '../progress/schema';
import { parseCatch, parseLocation, toGameCatches } from './bridge';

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
