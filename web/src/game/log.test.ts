import { describe, expect, it } from 'vitest';
import { addGameCatches, toggle } from '../progress/progress';
import { emptyProgress } from '../progress/schema';
import { afterImport, isNewerInventory, logEntries, logNews, readLogFiles, readLogText, type FishIds } from './log';
import { NO_APPLIED, type GameSnapshot } from './inventoryStore';

const line = (time: string, t: string, d: unknown, dir = '<--') => `2026-12-${time} ${dir} ${JSON.stringify({ t, d })}`;
const fish = (resourceId: number, qualityLeft: number, worth: number, resourceType = 5) => ({ resourceId, resourceType, qualityLeft, worth });
const update = (time: string, items: unknown[], more: object = {}) =>
  line(time, 'protocol.sr.UpdateResp', { data: { ...more, inventory: JSON.stringify(items) } });
const bite = (time: string, fishId: number, isShiny = false) =>
  line(time, 'protocol.sr.FishingResp', { fishId, fishLength: 10, isShiny, timestamp: Date.parse(`2026-12-${time.replace(' ', 'T')}Z`) / 1000 });
const LOGIN = line('25 10:00:00.000', 'protocol.cr.LoginReq', { sid: 'secret-session' }, '-->');

const OLD = [
  LOGIN,
  // a change before the first whole list: the rest of the inventory is not known yet
  update('25 10:00:01.000', [fish(9, 5, 3)]),
  update('25 10:00:02.000', [fish(1, 2, 10), fish(2, 1, 20), { resourceId: 7, resourceType: 2, qualityLeft: 50 }], { charView: {} }),
  bite('25 10:01:00.000', 3),
  update('25 10:01:05.000', [fish(3, 1, 7)]),
].join('\r\n');
const NEW = [
  line('26 09:00:00.000', 'protocol.api.collections.init.ResponseCollectionsInit',
    { list: JSON.stringify([{ type: 1, collected_items_ids: [1, 2, 3, 999] }, { type: 4, collected_items_ids: [2] }]) }),
  update('26 09:00:01.000', [fish(1, 0, 10)]), // sold
  line('26 09:00:02.000', 'protocol.sr.UpdateResp', { data: { pondFishes: '[1,2]' } }),
  line('26 09:00:03.000', 'protocol.sr.UpdateResp', { data: { fishes_available: '[3]' } }),
  '2026-12-26 09:00:04.000 <-- {"t":"protocol.sr.UpdateResp","d":{"data":{"inventory":"[{\\"resou',
].join('\n');
const IDS: FishIds = {
  byNet: new Map([[1, 'one'], [2, 'two'], [3, 'three']]), backyard: new Set(['one']), raft: new Set(['three']),
};
const at = (s: string) => Date.parse(`2026-12-${s}Z`);

describe('readLogText', () => {
  it('reads both logs as one story, whatever order they were picked in', () => {
    const log = readLogText([NEW, OLD])!;
    expect(log).toEqual(readLogText([OLD, NEW]));
    expect([log.from, log.to]).toEqual([at('25T10:00:00'), at('26T09:00:04')]);
    expect(log.catches).toEqual([{ netId: 3, glowing: false, worth: 7, at: at('25T10:01:00') }]);
    // counts from the first whole list on, sold fish gone, other items left out, the cut last line skipped
    expect(log.inventory!.at).toBe(at('26T09:00:01'));
    expect(log.inventory!.items.map(i => [i.netId, i.count])).toEqual([[2, 1], [3, 1]]);
    expect([log.album, log.pond, log.raft]).toEqual([{ caught: [1, 2, 3, 999], glowing: [2] }, [1, 2], [3]]);
  });

  it('never keeps anything of the login', () => {
    expect(JSON.stringify(readLogText([OLD, NEW]))).not.toContain('secret');
  });

  it('has no inventory without a whole list, and refuses other files', async () => {
    expect(readLogText([NEW])!.inventory).toBeNull();
    expect(readLogText(['{"version":3}', ''])).toBeNull();
    expect(await readLogFiles([new Blob(['hello'])])).toEqual({ ok: false, reason: 'not-log' });
    expect((await readLogFiles([new Blob([OLD])])).ok).toBe(true);
    expect(await readLogFiles([{ size: 2 ** 30 } as Blob])).toEqual({ ok: false, reason: 'too-big' });
    expect(await readLogFiles([{ size: 1, text: () => Promise.reject(new Error('changed')) } as unknown as Blob])).toEqual({ ok: false, reason: 'unreadable' });
  });
});

describe('logNews', () => {
  const log = readLogText([OLD, NEW])!;
  it('lists only what the journal is missing, states only where the fish has them', () => {
    expect(logNews(log, emptyProgress(), IDS)).toEqual({ caught: ['three', 'one', 'two'], glowing: ['two'], bred: ['one'], unlocked: ['three'], total: 6 });
    const mine = toggle(emptyProgress(), 'one', 'caught');
    expect(logNews(log, mine, IDS).caught.toSorted()).toEqual(['three', 'two']);
  });
  it('keeps the time of a logged catch', () => {
    const p = addGameCatches(emptyProgress(), logEntries(log, IDS).catches);
    expect(p.fish.three.caughtAt).toBe('2026-12-25T10:01:00.000Z');
  });
});

describe('afterImport', () => {
  const log = readLogText([OLD, NEW])!;
  const empty: GameSnapshot = { inventory: null, last: null, applied: NO_APPLIED };
  it('takes the inventory and remembers what the album gave', () => {
    const s = afterImport(empty, log);
    expect(s.inventory).toEqual(log.inventory);
    expect(s.applied.caught).toEqual([1, 2, 3, 999]);
    expect(afterImport(s, log)).toEqual(s);
  });
  it('never replaces a newer inventory with an older log', () => {
    const newer = { at: log.inventory!.at + 1, items: [] };
    expect(isNewerInventory(log, newer)).toBe(false);
    expect(afterImport({ ...empty, inventory: newer }, log).inventory).toBe(newer);
    expect(afterImport({ ...empty, inventory: newer }, { ...log, inventory: null }).inventory).toBe(newer);
  });
});
