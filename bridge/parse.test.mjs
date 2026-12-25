// Lines follow the real packets.log format (2026-12-25); protect keys, reel data and the session id are left out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createParser } from './parse.mjs';

const M = '"maintenanceTime":0,"maintenanceIn":0,"needLog":false,';
const cast = (req) =>
  `2026-12-25 10:38:44.093 --> {"reqId":${req},"d":{"y":414,"x":1953,"lakeId":4,"blockId":4,"isDebugMode":false},"t":"protocol.cr.StartFishingReq"}`;
const bait = () =>
  `2026-12-25 10:38:44.172 <-- {"t":"protocol.sr.UpdateResp","reqId":-1,${M}"d":{"data":{"inventory":"[{\\"qualityLeft\\":96,\\"resourceId\\":7,\\"resourceType\\":2}]"},"login":"Rountman"}}`;
const bite = (fishId, shiny = false) =>
  `2026-12-25 10:38:50.199 <-- {"t":"protocol.sr.FishingResp","reqId":66,${M}"d":{"data":"","fishId":${fishId},"fishLength":22,"isShiny":${shiny},"timestamp":1798195134}}`;
const reel = (caught) =>
  `2026-12-25 10:38:56.528 --> {"reqId":67,"d":{"isCaught":${caught},"tournament_id":""},"t":"protocol.cr.FishingRsltReq"}`;
const bucket = (fishId, type, worth) =>
  `2026-12-25 10:38:56.573 <-- {"t":"protocol.sr.UpdateResp","reqId":-1,${M}"d":{"data":{"inventory":"[{\\"qualityLeft\\":1,\\"resourceId\\":${fishId},\\"resourceType\\":${type},\\"worth\\":${worth}}]"},"login":"Rountman"}}`;
const other = `2026-12-25 10:38:51.000 <-- {"t":"protocol.sr.UpdateResp","reqId":-1,${M}"d":{"data":{"userUpdates":"{\\"shote\\":{\\"state\\":\\"caught\\"}}"}}}`;

const run = (lines) => {
  const p = createParser();
  return lines.flatMap((l) => p.push(l));
};

test('a bite followed by the fish in the bucket is a catch', () => {
  assert.deepEqual(run([cast(66), bait(), bite(400), other, reel(true), bucket(400, 5, 4)]), [
    { type: 'catch', netId: 400, glowing: false, length: 22, worth: 4, at: 1798195134000 },
  ]);
});

test('a glowing fish lands as resourceType 22', () => {
  const [c] = run([cast(1), bite(128, true), reel(true), bucket(128, 22, 16)]);
  assert.equal(c.glowing, true);
  assert.equal(c.netId, 128);
});

test('a fish that got away is not a catch', () => {
  assert.deepEqual(run([cast(1), bite(40), reel(false), cast(2), bait()]), []);
});

test('no bite (fishId -1) and other players catching are ignored', () => {
  assert.deepEqual(run([cast(1), bite(-1), other, bucket(400, 5, 4)]), []);
});

test('the bucket must hold the bitten fish, not another one (e.g. selling)', () => {
  assert.deepEqual(run([cast(1), bite(400), bucket(145, 22, 189)]), []);
});

test('one bite gives at most one catch', () => {
  assert.equal(run([cast(1), bite(400), bucket(400, 5, 4), bucket(400, 5, 4)]).length, 1);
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
  assert.deepEqual(run(['', 'garbage', `x <-- {"t":"protocol.sr.FishingResp" broken`, bucket(1, 5, 1)]), []);
});
