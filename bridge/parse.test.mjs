// Lines follow the real packets.log format (2026-12-25); protect keys, reel data and the session id are left out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyAlbum, applyInventory, createParser } from './parse.mjs';

const M = '"maintenanceTime":0,"maintenanceIn":0,"needLog":false,';
const cast = (req) =>
  `2026-12-25 10:38:44.093 --> {"reqId":${req},"d":{"y":414,"x":1953,"lakeId":4,"blockId":4,"isDebugMode":false},"t":"protocol.cr.StartFishingReq"}`;
const bait = () =>
  `2026-12-25 10:38:44.172 <-- {"t":"protocol.sr.UpdateResp","reqId":-1,${M}"d":{"data":{"inventory":"[{\\"qualityLeft\\":96,\\"resourceId\\":7,\\"resourceType\\":2}]"},"login":"Rountman"}}`;
const bite = (fishId, shiny = false) =>
  `2026-12-25 10:38:50.199 <-- {"t":"protocol.sr.FishingResp","reqId":66,${M}"d":{"data":"","fishId":${fishId},"fishLength":22,"isShiny":${shiny},"timestamp":1798195134}}`;
const reel = (caught) =>
  `2026-12-25 10:38:56.528 --> {"reqId":67,"d":{"isCaught":${caught},"tournament_id":""},"t":"protocol.cr.FishingRsltReq"}`;
const inventory = (fishId, type, worth) =>
  `2026-12-25 10:38:56.573 <-- {"t":"protocol.sr.UpdateResp","reqId":-1,${M}"d":{"data":{"inventory":"[{\\"qualityLeft\\":1,\\"resourceId\\":${fishId},\\"resourceType\\":${type},\\"worth\\":${worth}}]"},"login":"Rountman"}}`;
const other = `2026-12-25 10:38:51.000 <-- {"t":"protocol.sr.UpdateResp","reqId":-1,${M}"d":{"data":{"userUpdates":"{\\"shote\\":{\\"state\\":\\"caught\\"}}"}}}`;

const all = (lines) => {
  const p = createParser();
  return lines.flatMap((l) => p.push(l));
};
/** Catches and locations; inventory events have their own tests below. */
const run = (lines) => all(lines).filter((e) => e.type !== 'inventory');
const inv = (items, extra = '') =>
  `2026-12-25 11:03:21.000 <-- {"t":"protocol.sr.UpdateResp","reqId":-1,${M}"d":{"data":{${extra}"inventory":${JSON.stringify(JSON.stringify(items))}},"login":"Rountman"}}`;
const T_INV = Date.parse('2026-12-25T11:03:21.000Z');
const it = (resourceId, resourceType, qualityLeft, worth) => ({ qualityLeft, resourceId, resourceType, worth });

test('a bite followed by the fish in the inventory is a catch', () => {
  assert.deepEqual(run([cast(66), bait(), bite(400), other, reel(true), inventory(400, 5, 4)]), [
    { type: 'catch', netId: 400, glowing: false, length: 22, worth: 4, at: 1798195134000 },
  ]);
});

test('a glowing fish lands as resourceType 22', () => {
  const [c] = run([cast(1), bite(128, true), reel(true), inventory(128, 22, 16)]);
  assert.equal(c.glowing, true);
  assert.equal(c.netId, 128);
});

test('a fish that got away is not a catch', () => {
  assert.deepEqual(run([cast(1), bite(40), reel(false), cast(2), bait()]), []);
});

test('no bite (fishId -1) and other players catching are ignored', () => {
  assert.deepEqual(run([cast(1), bite(-1), other, inventory(400, 5, 4)]), []);
});

test('the inventory must hold the bitten fish, not another one (e.g. selling)', () => {
  assert.deepEqual(run([cast(1), bite(400), inventory(145, 22, 189)]), []);
});

test('one bite gives at most one catch', () => {
  assert.equal(run([cast(1), bite(400), inventory(400, 5, 4), inventory(400, 5, 4)]).length, 1);
});

test('location changes', () => {
  assert.deepEqual(
    run([
      `2026-12-24 23:18:20.551 --> {"reqId":1299,"d":{"lastLocationId":11,"locationId":3,"lastVirtualLocationId":0},"t":"protocol.cr.EnterLocation"}`,
      `2026-12-24 23:18:27.159 --> {"reqId":1324,"d":{"id":6},"t":"protocol.cr.EnterSublocationReq"}`,
      `2026-12-24 23:19:00.000 --> {"reqId":1330,"d":{},"t":"protocol.cr.LeaveSublocationReq"}`,
    ]),
    [
      { type: 'location', locationId: 3 },
      { type: 'sublocation', sublocationId: 6 },
      { type: 'sublocation', sublocationId: null },
    ],
  );
});

test('broken lines do not throw', () => {
  assert.deepEqual(run(['', 'garbage', `x <-- {"t":"protocol.sr.FishingResp" broken`, inventory(1, 5, 1)]), []);
});

test('entering a location sends the whole inventory: fish only, glowing apart', () => {
  const evs = all([inv([it(45, 5, 14, 75), it(45, 22, 2, 155), it(7, 2, 96), it(8, 14, 3)], '"usersAtLoc":"[]","level":50,')]);
  assert.deepEqual(evs, [{ type: 'inventory', snapshot: true, at: T_INV, items: [
    { netId: 45, glowing: false, count: 14, worth: 75 },
    { netId: 45, glowing: true, count: 2, worth: 155 },
  ] }]);
  // entering the world (charView) is a snapshot too, even with no fish
  assert.deepEqual(all([inv([it(7, 2, 96)], '"charView":"{}",')]), [{ type: 'inventory', snapshot: true, at: T_INV, items: [] }]);
});

test('other inventory updates are changes; bait-only updates send nothing', () => {
  assert.deepEqual(all([inv([it(145, 22, 0, 189)], '"fishbucks":154477,"fishcoins":21,')]), [
    { type: 'inventory', snapshot: false, at: T_INV, items: [{ netId: 145, glowing: true, count: 0, worth: 189 }] },
  ]);
  assert.deepEqual(all([bait()]), []);
  // a level-up update has level etc. but is not a snapshot
  assert.equal(all([inv([it(45, 5, 15, 75)], '"level":51,"energy":"{}",')])[0].snapshot, false);
});

test('a catch also updates the inventory (catch first)', () => {
  assert.deepEqual(all([cast(1), bite(400), inventory(400, 5, 4)]).map((e) => e.type), ['catch', 'inventory']);
});

test('null inventory does not throw', () => {
  assert.deepEqual(all([`x <-- {"t":"protocol.sr.UpdateResp","d":{"data":{"inventory":"null"}}}`]), []);
});

test('applyInventory: snapshot replaces, change sets counts, 0 removes', () => {
  let b = applyInventory(new Map(), { snapshot: true, items: [{ netId: 1, glowing: false, count: 3, worth: 5 }, { netId: 1, glowing: true, count: 1, worth: 15 }] });
  assert.equal(b.size, 2);
  b = applyInventory(b, { snapshot: false, items: [{ netId: 1, glowing: false, count: 4, worth: 6 }, { netId: 2, glowing: false, count: 1, worth: 9 }] });
  assert.deepEqual([...b.values()].map((x) => `${x.netId}${x.glowing ? '*' : ''}x${x.count}@${x.worth}`), ['1x4@6', '1*x1@15', '2x1@9']);
  b = applyInventory(b, { snapshot: false, items: [{ netId: 1, glowing: true, count: 0, worth: 15 }] });
  assert.equal(b.size, 2);
  b = applyInventory(b, { snapshot: true, items: [] });
  assert.equal(b.size, 0);
});

// ---- album (collections) and the backyard pond
const coll = (type, collected, extra = {}) => ({
  collected_items_ids: JSON.stringify(collected), collection_items_ids: JSON.stringify([...collected, 999]),
  completed_time_ago: 0, id: type * 10, is_complete: false, reward_info: '{}', type, ...extra,
});
const albumInit = (list) =>
  `2026-12-25 10:37:57.000 <-- {"t":"protocol.api.collections.init.ResponseCollectionsInit","reqId":12,${M}"d":{"list":${JSON.stringify(JSON.stringify(list))}}}`;
const albumUpd = (c) =>
  `2026-12-25 10:58:19.321 <-- {"t":"protocol.api.collections.update.ResponseCollectionsUpdate","reqId":-1,${M}"d":{"collectionID":${c.id},"data":${JSON.stringify(JSON.stringify(c))}}}`;

test('the collections at login give the album: type 1 = caught (all locations), type 4 = glowing', () => {
  const list = [coll(1, [16, 17], { location_ids: '[1,101]' }), coll(1, [17, 400], { location_ids: '[11]' }), coll(4, [18]), coll(4, [400]),
    coll(3, [1, 2]), coll(2, [1000]), coll(7, [32])];
  assert.deepEqual(all([albumInit(list)]), [
    { type: 'album', snapshot: true, at: Date.parse('2026-12-25T10:37:57.000Z'), caught: [16, 17, 400], glowing: [18, 400] },
  ]);
});

test('a collection that grew adds to the album; other collection types say nothing', () => {
  const [u] = all([albumUpd(coll(1, [400, 423], { id: 52 }))]);
  assert.deepEqual([u.snapshot, u.caught, u.glowing], [false, [400, 423], []]);
  assert.deepEqual(all([albumUpd(coll(7, [32]))]), []);
  const a = applyAlbum({ caught: [16], glowing: [18] }, u);
  assert.deepEqual(a, { caught: [16, 400, 423], glowing: [18] });
  assert.deepEqual(applyAlbum(a, { snapshot: true, caught: [1], glowing: [] }), { caught: [1], glowing: [] });
});

test('broken collections are ignored', () => {
  assert.deepEqual(all([albumInit('nope').replace('"\\"nope\\""', '"{"')]), []);
  assert.deepEqual(all([albumInit([{ type: 1, collected_items_ids: 'x' }, null])]), [
    { type: 'album', snapshot: true, at: Date.parse('2026-12-25T10:37:57.000Z'), caught: [], glowing: [] },
  ]);
});

test('entering Lucky Raft tells the raft fish unlocked', () => {
  const evs = all([inv([it(7, 2, 9, 1)], '"usersAtLoc":"{}","fishes_available":"[75,804]",')]);
  assert.deepEqual(evs.find((e) => e.type === 'raft'), { type: 'raft', at: T_INV, fish: [75, 804] });
  const line = `2026-12-25 11:03:21.000 <-- {"t":"protocol.sr.UpdateResp","reqId":-1,${M}"d":{"data":{"fishes_available":"[]"}}}`;
  assert.deepEqual(all([line]), [{ type: 'raft', at: T_INV, fish: [] }]);
});

test('entering the backyard tells the fish in the pond', () => {
  const evs = all([inv([it(7, 2, 9, 1)], '"usersAtLoc":"{}","pondFishes":"[190,198,191]",')]);
  assert.deepEqual(evs.find((e) => e.type === 'pond'), { type: 'pond', at: T_INV, fish: [190, 198, 191] });
  assert.ok(evs.some((e) => e.type === 'inventory' && e.snapshot));
  // a pond without an inventory in the same update still counts
  const line = `2026-12-25 11:03:21.000 <-- {"t":"protocol.sr.UpdateResp","reqId":-1,${M}"d":{"data":{"pondFishes":"[200]"}}}`;
  assert.deepEqual(all([line]), [{ type: 'pond', at: T_INV, fish: [200] }]);
});
