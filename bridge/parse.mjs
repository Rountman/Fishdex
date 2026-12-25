// Reads lines of the Fishao client's own packets.log and turns them into catches and location changes.
//
// Only a whitelist of packet types is ever JSON-parsed (bite, bucket update, location). Everything else,
// including the login packet with the session id and the reel-result request with the game's protect key,
// is skipped by a plain substring check and never parsed or kept.
//
// A catch is confirmed by the server, not by the client:
//   <-- protocol.sr.FishingResp   d.fishId > 0          bite: which fish, its length, isShiny
//   <-- protocol.sr.UpdateResp    d.data.inventory      the same fish lands in the bucket
//                                 resourceType 5 = fish, 22 = glowing fish, `worth` = sale price now
// A fish that got away never reaches the bucket; the next cast (StartFishingReq) drops the bite.

export const FISH = 5;
export const GLOWING_FISH = 22;

const T_CAST = '"t":"protocol.cr.StartFishingReq"';
const T_BITE = '"t":"protocol.sr.FishingResp"';
const T_UPDATE = '"t":"protocol.sr.UpdateResp"';
const T_ENTER = '"t":"protocol.cr.EnterLocation"';
const T_ENTER_SUB = '"t":"protocol.cr.EnterSublocationReq"';
const T_LEAVE_SUB = '"t":"protocol.cr.LeaveSublocationReq"';

function body(line) {
  const i = line.indexOf('{');
  if (i < 0) return null;
  try {
    return JSON.parse(line.slice(i));
  } catch {
    return null;
  }
}

/**
 * @returns {{ push(line: string): Array<
 *   | { type: 'catch', netId: number, glowing: boolean, length: number, worth: number | null, at: number }
 *   | { type: 'location', locationId: number }
 *   | { type: 'sublocation', sublocationId: number | null }
 * > }}
 */
export function createParser() {
  /** @type {{ netId: number, length: number, glowing: boolean, at: number } | null} */
  let bite = null;

  return {
    push(line) {
      if (line.includes(T_CAST)) {
        bite = null;
        return [];
      }
      if (line.includes(T_BITE)) {
        const d = body(line)?.d;
        bite =
          d && Number.isInteger(d.fishId) && d.fishId > 0
            ? { netId: d.fishId, length: d.fishLength, glowing: d.isShiny === true, at: d.timestamp * 1000 }
            : null;
        return [];
      }
      if (bite && line.includes(T_UPDATE) && line.includes('"inventory"')) {
        const raw = body(line)?.d?.data?.inventory;
        let items;
        try {
          items = typeof raw === 'string' ? JSON.parse(raw) : raw;
        } catch {
          return [];
        }
        if (!Array.isArray(items)) return [];
        const hit = items.find(
          (it) => it && it.resourceId === bite.netId && (it.resourceType === FISH || it.resourceType === GLOWING_FISH),
        );
        if (!hit) return [];
        const c = bite;
        bite = null;
        return [
          {
            type: 'catch',
            netId: c.netId,
            glowing: c.glowing || hit.resourceType === GLOWING_FISH,
            length: c.length,
            worth: typeof hit.worth === 'number' ? hit.worth : null,
            at: Number.isFinite(c.at) && c.at > 0 ? c.at : Date.now(),
          },
        ];
      }
      if (line.includes(T_ENTER)) {
        const d = body(line)?.d;
        return d && Number.isInteger(d.locationId) ? [{ type: 'location', locationId: d.locationId }] : [];
      }
      if (line.includes(T_ENTER_SUB)) {
        const d = body(line)?.d;
        return d && Number.isInteger(d.id) ? [{ type: 'sublocation', sublocationId: d.id }] : [];
      }
      if (line.includes(T_LEAVE_SUB)) return [{ type: 'sublocation', sublocationId: null }];
      return [];
    },
  };
}
