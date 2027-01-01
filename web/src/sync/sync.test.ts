import { describe, expect, it } from 'vitest';
import workerSave from '../../../worker/src/save.ts?raw';
import { ApiError } from '../breeders/api';
import { toggle, toggleFossil, toggleOwned } from '../progress/progress';
import { emptyProgress, SCHEMA_VERSION, type Progress } from '../progress/schema';
import type { TimerState } from '../timers/timers';
import { docCounts, docOf, EMPTY_DOC, merge3, mergeProgress, mergeTimers, parseDoc, sameDoc, toWire, type SyncDoc } from './doc';
import { parseLink, runSync, serializeLink, type Io, type Link } from './engine';

const T0 = new Date('2027-01-01T10:00:00Z'), T1 = new Date('2027-01-01T11:00:00Z');
const doc = (fish: SyncDoc['fish'], over: Partial<SyncDoc> = {}): SyncDoc => ({ ...EMPTY_DOC, fish, ...over });
const no = { caught: false, caughtGlowing: false };
const yes = { caught: true, caughtGlowing: false };

describe('merge3', () => {
  it('the first sync adds both journals up and unchecks nothing', () => {
    const a = doc({ pike: { ...yes, caughtAt: T1.toISOString() }, ayu: { ...no, bred: true }, acanthodes: { ...no, fossils: ['A', 'C'] } },
      { furniture: { lamp: { owned: true } }, timers: { meat: 5 } });
    const b = doc({ pike: { ...no, caughtGlowing: true, caught: true, caughtAt: T0.toISOString() }, graysby: { ...no, unlocked: true }, acanthodes: { ...no, fossils: ['B', 'C'] } },
      { furniture: { sofa: { owned: true, ownedAt: T0.toISOString() } }, timers: { meat: 9, bob: 1 } });
    const both = {
      fish: {
        pike: { caught: true, caughtGlowing: true, caughtAt: T0.toISOString() }, ayu: { ...no, bred: true },
        acanthodes: { ...no, fossils: ['A', 'B', 'C'] }, graysby: { ...no, unlocked: true },
      },
      furniture: { lamp: { owned: true }, sofa: { owned: true, ownedAt: T0.toISOString() } },
      timers: { meat: 9, bob: 1 },
    };
    expect(merge3(EMPTY_DOC, a, b)).toEqual(both);
    expect(merge3(EMPTY_DOC, b, a)).toEqual(both);
  });

  it('later both checking and unchecking count, from either side', () => {
    const base = doc({ a: yes, b: yes, c: { ...no, unlocked: true }, d: { ...no, fossils: ['A', 'B'] } }, { furniture: { lamp: { owned: true }, sofa: { owned: true } } });
    const mine = doc({ b: yes, c: { ...yes, unlocked: true }, d: { ...no, fossils: ['B'] }, e: yes }, { furniture: { sofa: { owned: true } } });
    const theirs = doc({ a: yes, c: no, d: { ...no, fossils: ['A', 'B', 'E'] } }, { furniture: { lamp: { owned: true }, bed: { owned: true } } });
    expect(merge3(base, mine, theirs)).toEqual(doc({ c: yes, d: { ...no, fossils: ['B', 'E'] }, e: yes }, { furniture: { bed: { owned: true } } }));
  });

  it('a fish caught again keeps the new date', () => {
    const old = { ...yes, caughtAt: T0.toISOString() }, again = { ...yes, caughtAt: T1.toISOString() };
    expect(merge3(doc({ a: old }), doc({ a: again }), doc({ a: old })).fish.a).toEqual(again);
    expect(merge3(doc({ a: old }), doc({}), doc({ a: old })).fish).toEqual({});
  });

  it('timers: a change wins over no change, the later collection over the earlier, a cleared one stays cleared', () => {
    const t = (meat?: number): TimerState => (meat === undefined ? {} : { meat });
    expect(mergeTimers(t(1), t(5), t(1))).toEqual(t(5));
    expect(mergeTimers(t(1), t(5), t(7))).toEqual(t(7));
    expect(mergeTimers(t(1), t(), t(1))).toEqual(t());
    expect(mergeTimers(t(1), t(), t(7))).toEqual(t(7));
  });
});

describe('documents', () => {
  it('mergeProgress returns the very same journal when the server has nothing new', () => {
    const p = toggle(emptyProgress(T0), 'pike', 'caught', T0);
    expect(mergeProgress(p, EMPTY_DOC, EMPTY_DOC)).toBe(p);
    expect(mergeProgress(p, docOf(p, {}), docOf(p, {}))).toBe(p);
    const next = mergeProgress(p, docOf(p, {}), doc({ ...p.fish, ayu: { ...no, bred: true } }), T1);
    expect(next).toMatchObject({ version: SCHEMA_VERSION, updatedAt: T1.toISOString(), fish: { pike: { caught: true }, ayu: { bred: true } } });
  });

  it('survives the trip to the server and back', () => {
    const d = doc({ pike: { ...yes, caughtAt: T0.toISOString() }, a: { ...no, fossils: ['E'] } }, { furniture: { lamp: { owned: true } }, timers: { factory: 3 } });
    const back = parseDoc(JSON.parse(JSON.stringify(toWire(d))));
    expect(back).toEqual({ ok: true, doc: d });
    expect(back.ok && sameDoc(back.doc, d)).toBe(true);
    expect(sameDoc(d, { ...d, timers: {} })).toBe(false);
    expect(parseDoc({ ...toWire(d), version: SCHEMA_VERSION + 1 })).toEqual({ ok: false, reason: 'future' });
    expect(parseDoc('x')).toEqual({ ok: false, reason: 'invalid' });
  });

  it('the server takes this schema version', () => {
    expect(Number(/SAVE_VERSION = (\d+)/.exec(workerSave)?.[1])).toBe(SCHEMA_VERSION);
  });

  it('counts what is in it', () => {
    expect(docCounts(doc({ a: { caught: true, caughtGlowing: true }, b: { ...no, unlocked: true, fossils: ['A', 'B'] }, c: { ...no, bred: true } }, { furniture: { x: { owned: true } } })))
      .toEqual({ caught: 1, glowing: 1, bred: 1, unlocked: 1, fossils: 2, owned: 1 });
  });
});

describe('the remembered link', () => {
  const link: Link = { owner: '42', at: 7, base: doc({ pike: yes }) };
  it('is trusted only with the journal it was stored with', () => {
    const raw = JSON.parse(serializeLink(link, 'then')) as unknown;
    expect(parseLink(raw, 'then')).toEqual(link);
    expect(parseLink(raw, 'another journal')).toEqual({ ...link, base: null });
    expect(parseLink({ version: 2 }, 'then')).toBeNull();
    expect(parseLink(null, 'then')).toBeNull();
  });
});

describe('two devices and one server', () => {
  /** The rules of worker/src/app.ts: a write has to name the version it replaces. */
  function server() {
    let save: { updatedAt: number; doc: unknown } | null = null;
    let clock = 100;
    return {
      get: (known: number | null) => Promise.resolve(save && (save.updatedAt === known ? { updatedAt: known } : structuredClone(save))),
      put: (base: number | null, d: unknown) => {
        if ((save?.updatedAt ?? null) !== base) return Promise.reject(new ApiError(409, 'save_changed'));
        save = { updatedAt: ++clock, doc: structuredClone(d) };
        return Promise.resolve(clock);
      },
      remove: () => { save = null; },
      replace: (d: unknown) => { save = { updatedAt: ++clock, doc: d }; },
      fish: () => (save ? Object.keys((save.doc as SyncDoc).fish).sort() : null),
    };
  }
  function device(s: ReturnType<typeof server>) {
    const d = {
      p: emptyProgress(T0) as Progress, timers: {} as TimerState, link: { owner: '42', at: null, base: EMPTY_DOC } as Link, puts: 0,
      sync: (pull = true) => runSync(io, d.link, pull),
      fish: () => Object.keys(d.p.fish).sort(),
    };
    const io: Io = {
      get: s.get, put: (b, x) => { d.puts++; return s.put(b, x); }, read: () => docOf(d.p, d.timers), remember: l => { d.link = l; },
      merge: (base, theirs) => { d.p = mergeProgress(d.p, base, theirs); d.timers = mergeTimers(base.timers, d.timers, theirs.timers); },
    };
    return d;
  }

  it('the first click puts everything together on both', async () => {
    const s = server(), pc = device(s), phone = device(s);
    pc.p = toggleOwned(toggleFossil(toggle(toggle(pc.p, 'pike', 'caught'), 'graysby', 'unlocked'), 'acanthodes', 'B'), 'lamp');
    pc.timers = { meat: 10 };
    phone.p = toggle(phone.p, 'ayu', 'bred');
    expect([await pc.sync(), await phone.sync(), await pc.sync()]).toEqual(['ok', 'ok', 'ok']);
    expect(phone.p.fish).toEqual(pc.p.fish);
    expect(phone.fish()).toEqual(['acanthodes', 'ayu', 'graysby', 'pike']);
    expect(phone.p.furniture).toEqual(pc.p.furniture);
    expect(phone.timers).toEqual({ meat: 10 });
  });

  it('unchecking travels too, and nothing is sent when nothing changed', async () => {
    const s = server(), pc = device(s), phone = device(s);
    pc.p = toggle(toggle(pc.p, 'pike', 'caught'), 'ayu', 'caught');
    await pc.sync(); await phone.sync();
    phone.p = toggle(phone.p, 'pike', 'caught');
    await phone.sync(false);
    await pc.sync();
    expect(pc.fish()).toEqual(['ayu']);
    const before = pc.puts;
    await pc.sync(); await pc.sync(false);
    expect(pc.puts).toBe(before);
  });

  it('a change made meanwhile on another device is merged, not overwritten', async () => {
    const s = server(), pc = device(s), phone = device(s);
    await pc.sync(); await phone.sync();
    pc.p = toggle(pc.p, 'pike', 'caught');
    phone.p = toggle(phone.p, 'ayu', 'caught');
    await pc.sync(false); await phone.sync(false); // the phone still has the old version
    expect(s.fish()).toEqual(['ayu', 'pike']);
    expect(phone.fish()).toEqual(['ayu', 'pike']);
  });

  it('a lost journal is filled from the server instead of emptying it', async () => {
    const s = server(), pc = device(s);
    pc.p = toggle(toggle(pc.p, 'pike', 'caught'), 'ayu', 'caught');
    await pc.sync();
    const stored = JSON.parse(serializeLink(pc.link, pc.p.updatedAt)) as unknown;
    pc.p = emptyProgress(T1); // storage cleared or unreadable
    pc.link = parseLink(stored, pc.p.updatedAt)!;
    expect(await pc.sync(false)).toBe('ok');
    expect(pc.fish()).toEqual(['ayu', 'pike']);
    expect(s.fish()).toEqual(['ayu', 'pike']);
  });

  it('a save deleted on one device is not sent back by the other', async () => {
    const s = server(), pc = device(s);
    pc.p = toggle(pc.p, 'pike', 'caught');
    await pc.sync();
    s.remove();
    pc.p = toggle(pc.p, 'ayu', 'caught');
    expect(await pc.sync(false)).toBe('gone');
    expect(s.fish()).toBeNull();
    expect(pc.fish()).toEqual(['ayu', 'pike']);
  });

  it('a save from a newer web stays untouched', async () => {
    const s = server(), pc = device(s);
    s.replace({ version: SCHEMA_VERSION + 1, fish: { pike: yes } });
    pc.p = toggle(pc.p, 'ayu', 'caught');
    expect(await pc.sync()).toBe('future');
    expect(pc.puts).toBe(0);
  });
});
