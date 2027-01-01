// Most do hry: messages from bridge/fishdex-bridge.mjs (a local program reading the Fishao client's own log).
import type { GameCatch } from '../progress/progress';

/** Where the bridge listens; fixed, the bridge only answers on this machine (VITE_BRIDGE_URL only for local tests). */
export const BRIDGE_URL: string = import.meta.env.VITE_BRIDGE_URL || 'http://127.0.0.1:47613';

/**
 * Whether the site offers the bridge (download links, "Propojit s hrou"). Off until the people who run Fishao approve it
 * (decision 2027-01-01); whoever is already linked can go on or unlink. Everyone has "Načíst ze hry" (game/log.ts).
 */
export const BRIDGE_OFFERED: boolean = false;

/** The newest bridge for players (GitHub Release, built by .github/workflows/bridge-release.yml). */
export const BRIDGE_RELEASES = 'https://github.com/Rountman/Fishdex/releases/latest';
export type BridgeOs = 'win' | 'mac';
export const BRIDGE_OSES: readonly BridgeOs[] = ['win', 'mac'];
const BRIDGE_FILES: Record<BridgeOs, string> = { win: 'fishdex-bridge.exe', mac: 'fishdex-bridge-macos.zip' };
export const bridgeDownload = (os: BridgeOs) => `${BRIDGE_RELEASES}/download/${BRIDGE_FILES[os]}`;

type Nav = { platform?: string; userAgent?: string; userAgentData?: { platform?: string } };
/** Which bridge to offer first: the Mac one on a Mac, otherwise the Windows one (the game runs only on these two). */
export function bridgeOsOf(nav: Nav | undefined): BridgeOs {
  const p = nav?.userAgentData?.platform || nav?.platform || nav?.userAgent || '';
  return /mac/i.test(p) ? 'mac' : 'win';
}
export const BRIDGE_OS: BridgeOs = bridgeOsOf(typeof navigator === 'undefined' ? undefined : (navigator as Nav));

export type BridgeCatch = {
  seq: number;
  /** fishao.net id = `Fish.netId`. */
  netId: number;
  glowing: boolean;
  length: number;
  /** What the game pays for it right now (FB), when the log says. */
  worth: number | null;
  /** Epoch ms of the catch (game server time). */
  at: number;
};

export type BridgeLocation = { locationId: number | null; sublocationId: number | null };

/** One kind of fish in the player's inventory; `worth` = what the game pays per piece today (FB). */
export type InventoryItem = { netId: number; glowing: boolean; count: number; worth: number | null };
/** The whole inventory as the bridge last saw it in the game's log; `at` = epoch ms of that log line. */
export type Inventory = { at: number; items: InventoryItem[] };

const isInt = (v: unknown): v is number => Number.isInteger(v);

/** A `catch` event's data, or null when it is not one (never trusts the shape). */
export function parseCatch(data: string): BridgeCatch | null {
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(data);
  } catch {
    return null;
  }
  if (!v || typeof v !== 'object' || !isInt(v.seq) || !isInt(v.netId) || v.netId <= 0) return null;
  return {
    seq: v.seq,
    netId: v.netId,
    glowing: v.glowing === true,
    length: typeof v.length === 'number' ? v.length : 0,
    worth: typeof v.worth === 'number' ? v.worth : null,
    at: typeof v.at === 'number' && Number.isFinite(v.at) ? v.at : Date.now(),
  };
}

export function parseLocation(data: string): BridgeLocation | null {
  try {
    const v = JSON.parse(data) as { location?: unknown; locationId?: unknown; sublocationId?: unknown };
    const l = (v.location ?? v) as { locationId?: unknown; sublocationId?: unknown };
    return { locationId: isInt(l.locationId) ? l.locationId : null, sublocationId: isInt(l.sublocationId) ? l.sublocationId : null };
  } catch {
    return null;
  }
}

/** The game's album: every fish ever caught and every glowing one caught (fishao.net ids). */
export type Album = { at: number; caught: number[]; glowing: number[] };
/** The fish in the backyard pond (fishao.net ids). */
export type Pond = { at: number; fish: number[] };

const netIds = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is number => isInt(x) && x > 0) : null);
const stamped = (v: unknown) => {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  return typeof o.at === 'number' && Number.isFinite(o.at) ? o : null;
};

export function toAlbum(v: unknown): Album | null {
  const o = stamped(v);
  const caught = netIds(o?.caught);
  const glowing = netIds(o?.glowing);
  return o && caught && glowing ? { at: o.at as number, caught, glowing } : null;
}

export function toPond(v: unknown): Pond | null {
  const o = stamped(v);
  const fish = netIds(o?.fish);
  return o && fish ? { at: o.at as number, fish } : null;
}

/** A message's data as JSON, or undefined. */
export function parseData(data: string): Record<string, unknown> | undefined {
  try {
    const v = JSON.parse(data);
    return v && typeof v === 'object' ? v : undefined;
  } catch {
    return undefined;
  }
}

/** An inventory as the bridge sends it (an `inventory` event, `hello.inventory`, or what we saved), or null. */
export function toInventory(v: unknown): Inventory | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as { at?: unknown; items?: unknown };
  if (typeof o.at !== 'number' || !Number.isFinite(o.at) || !Array.isArray(o.items)) return null;
  const items: InventoryItem[] = [];
  for (const it of o.items as Array<Record<string, unknown>>) {
    if (!it || typeof it !== 'object' || !isInt(it.netId) || it.netId <= 0 || !isInt(it.count) || it.count <= 0) continue;
    const worth = typeof it.worth === 'number' && Number.isFinite(it.worth) && it.worth >= 0 ? it.worth : null;
    items.push({ netId: it.netId, glowing: it.glowing === true, count: it.count, worth });
  }
  return { at: o.at, items };
}

/** The `inventory` event's data or the inventory inside `hello`; undefined = the message does not say. */
export function parseInventory(data: string, inHello = false): Inventory | null | undefined {
  try {
    const v = JSON.parse(data) as Record<string, unknown>;
    if (inHello) return 'inventory' in v ? toInventory(v.inventory) : undefined;
    return toInventory(v);
  } catch {
    return undefined;
  }
}

/** Bridge catches → progress catches; fish we do not have in the data are left out (and listed). */
export function toGameCatches(list: readonly BridgeCatch[], idByNet: ReadonlyMap<number, string>) {
  const catches: GameCatch[] = [];
  const unknown: number[] = [];
  for (const c of list) {
    const id = idByNet.get(c.netId);
    if (id) catches.push({ id, glowing: c.glowing, at: c.at });
    else unknown.push(c.netId);
  }
  return { catches, unknown };
}
