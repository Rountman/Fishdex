// Reads lines of the Fishao client's own packets.log and turns them into catches and location changes.
//
// Only a whitelist of packet types is ever JSON-parsed (bite, inventory update, location, collections). Everything else,
// including the login packet with the session id and the reel-result request with the game's protect key,
// is skipped by a plain substring check and never parsed or kept.
//
// A catch is confirmed by the server, not by the client:
//   <-- protocol.sr.FishingResp   d.fishId > 0          bite: which fish, its length, isShiny
//   <-- protocol.sr.UpdateResp    d.data.inventory      the same fish lands in the inventory
//                                 resourceType 5 = fish, 22 = glowing fish, `worth` = sale price now
// A fish that got away never reaches the inventory; the next cast (StartFishingReq) drops the bite.
//
// The inventory (what the player holds, and what the game pays for it today):
//   UpdateResp with `charView` (entering the world) or `usersAtLoc` (entering a location) carries the WHOLE
//   inventory = snapshot; any other inventory update lists changed items with their new count (`qualityLeft`,
//   0 = sold). Fish items: resourceType 5 / 22, `worth` = price per piece.
//
// The album (which fish the player has ever caught, normal and glowing), from the game's collections:
//   <-- protocol.api.collections.init.ResponseCollectionsInit      d.list (JSON text): every collection, at login
//   <-- protocol.api.collections.update.ResponseCollectionsUpdate  d.data (JSON text): one collection that grew
//   type 1 = one collection per location: its `collected_items_ids` are the fish caught there (fishao.net ids);
//   type 4 = five collections by stars over all fish: the glowing fish caught. (Checked against the log: every catch
//   before a snapshot is in type 1, every glowing catch in type 4.) Other types are not fish albums and are skipped.
//
// The backyard pond (what the player breeds behind the house): `pondFishes` (JSON text of fishao.net ids) in the
// UpdateResp that enters the backyard.
//
// Lucky Raft: `fishes_available` (JSON text of fishao.net ids) in the UpdateResp that enters the raft = the raft fish
// the player has unlocked (confirmed by the user 2026-12-25: [75, 804] = exactly the two unlocked).

export const FISH = 5;
export const GLOWING_FISH = 22;

const T_CAST = '"t":"protocol.cr.StartFishingReq"';
const T_BITE = '"t":"protocol.sr.FishingResp"';
const T_UPDATE = '"t":"protocol.sr.UpdateResp"';
const T_ENTER = '"t":"protocol.cr.EnterLocation"';
const T_ENTER_SUB = '"t":"protocol.cr.EnterSublocationReq"';
const T_LEAVE_SUB = '"t":"protocol.cr.LeaveSublocationReq"';
const T_ALBUM = '"t":"protocol.api.collections.init.ResponseCollectionsInit"';
const T_ALBUM_UPD = '"t":"protocol.api.collections.update.ResponseCollectionsUpdate"';

/** Collection types that are fish albums: caught (by location) and glowing (by stars). */
export const ALBUM_CAUGHT = 1;
export const ALBUM_GLOWING = 4;

function body(line) {
  const i = line.indexOf('{');
  if (i < 0) return null;
  try {
    return JSON.parse(line.slice(i));
  } catch {
    return null;
  }
}

/** Inventory key: a glowing fish is its own item. */
export const inventoryKey = (it) => `${it.glowing ? GLOWING_FISH : FISH}:${it.netId}`;

/**
 * Applies a `inventory` event: a snapshot replaces everything, a change sets the listed counts (0 = gone).
 * @param {Map<string, import('./parse.mjs').InventoryItem>} inventory
 * @returns {Map<string, any>} a new map
 */
export function applyInventory(inventory, ev) {
  const next = ev.snapshot ? new Map() : new Map(inventory);
  for (const it of ev.items) {
    if (it.count > 0) next.set(inventoryKey(it), it);
    else next.delete(inventoryKey(it));
  }
  return next;
}

/** JSON text (or an already parsed value) -> value, or undefined. */
function json(v) {
  if (typeof v !== 'string') return v;
  try {
    return JSON.parse(v);
  } catch {
    return undefined;
  }
}

const ids = (v) => {
  const a = json(v);
  return Array.isArray(a) ? a.filter((x) => Number.isInteger(x) && x > 0) : [];
};

/** Collected fish of the album collections among `list`: { caught, glowing } (fishao.net ids, no repeats). */
function albumOf(list) {
  const caught = new Set();
  const glowing = new Set();
  for (const c of list) {
    if (!c || typeof c !== 'object') continue;
    const into = c.type === ALBUM_CAUGHT ? caught : c.type === ALBUM_GLOWING ? glowing : null;
    if (into) for (const id of ids(c.collected_items_ids)) into.add(id);
  }
  return { caught: [...caught], glowing: [...glowing] };
}

/**
 * Applies an `album` event: a snapshot replaces, an update adds (the album only ever grows).
 * @param {{ caught: number[], glowing: number[] } | null} album
 */
export function applyAlbum(album, ev) {
  if (ev.snapshot || !album) return { caught: [...ev.caught], glowing: [...ev.glowing] };
  return { caught: [...new Set([...album.caught, ...ev.caught])], glowing: [...new Set([...album.glowing, ...ev.glowing])] };
}

/** Epoch ms of a log line ("2026-12-25 10:38:50.199 ...", game time = UTC), or null. */
export function lineTime(line) {
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?)/.exec(line);
  const t = m ? Date.parse(`${m[1]}T${m[2]}Z`) : NaN;
  return Number.isFinite(t) ? t : null;
}

const isFish = (it) => it && Number.isInteger(it.resourceId) && (it.resourceType === FISH || it.resourceType === GLOWING_FISH);

/**
 * @typedef {{ netId: number, glowing: boolean, count: number, worth: number | null }} InventoryItem
 * @returns {{ push(line: string): Array<
 *   | { type: 'catch', netId: number, glowing: boolean, length: number, worth: number | null, at: number }
 *   | { type: 'inventory', snapshot: boolean, items: InventoryItem[] }
 *   | { type: 'location', locationId: number }
 *   | { type: 'sublocation', sublocationId: number | null }
 *   | { type: 'album', snapshot: boolean, at: number | null, caught: number[], glowing: number[] }
 *   | { type: 'pond', at: number | null, fish: number[] }
 *   | { type: 'raft', at: number | null, fish: number[] }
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
      if (line.includes(T_UPDATE) && (line.includes('"inventory"') || line.includes('"pondFishes"') || line.includes('"fishes_available"'))) {
        const data = body(line)?.d?.data;
        if (!data || typeof data !== 'object') return [];
        const out = [];
        if ('pondFishes' in data) {
          const pond = json(data.pondFishes);
          if (Array.isArray(pond)) out.push({ type: 'pond', at: lineTime(line), fish: ids(pond) });
        }
        if ('fishes_available' in data) {
          const raft = json(data.fishes_available);
          if (Array.isArray(raft)) out.push({ type: 'raft', at: lineTime(line), fish: ids(raft) });
        }
        if (!('inventory' in data)) return out;
        const items = json(data.inventory);
        if (!Array.isArray(items)) return out;
        const fish = items.filter(isFish);
        const hit = bite && fish.find((it) => it.resourceId === bite.netId);
        if (hit) {
          const c = bite;
          bite = null;
          out.push({
            type: 'catch',
            netId: c.netId,
            glowing: c.glowing || hit.resourceType === GLOWING_FISH,
            length: c.length,
            worth: typeof hit.worth === 'number' ? hit.worth : null,
            at: Number.isFinite(c.at) && c.at > 0 ? c.at : Date.now(),
          });
        }
        const snapshot = 'charView' in data || 'usersAtLoc' in data;
        if (snapshot || fish.length) {
          out.push({
            type: 'inventory',
            snapshot,
            at: lineTime(line),
            items: fish.map((it) => ({
              netId: it.resourceId,
              glowing: it.resourceType === GLOWING_FISH,
              count: Number.isInteger(it.qualityLeft) && it.qualityLeft > 0 ? it.qualityLeft : 0,
              worth: typeof it.worth === 'number' ? it.worth : null,
            })),
          });
        }
        return out;
      }
      if (line.includes(T_ALBUM)) {
        const list = json(body(line)?.d?.list);
        return Array.isArray(list) ? [{ type: 'album', snapshot: true, at: lineTime(line), ...albumOf(list) }] : [];
      }
      if (line.includes(T_ALBUM_UPD)) {
        const c = json(body(line)?.d?.data);
        if (!c || (c.type !== ALBUM_CAUGHT && c.type !== ALBUM_GLOWING)) return [];
        return [{ type: 'album', snapshot: false, at: lineTime(line), ...albumOf([c]) }];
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
