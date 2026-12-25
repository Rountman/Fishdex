// Most do hry: messages from bridge/fishdex-bridge.mjs (a local program reading the Fishao client's own log).
import type { GameCatch } from '../progress/progress';

/** Where the bridge listens; fixed, the bridge only answers on this machine. */
export const BRIDGE_URL = 'http://127.0.0.1:47613';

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
