// Most do hry › inventory as the screens use it (Trh strip, cards, fish detail, the overlay window).
import type { Fish } from '../data/types';
import type { Lang } from '../i18n/strings';
import { heldByFish, inventoryRows, inventorySummary, type Held, type InvRow, type InvSummary } from '../market/inventory';
import type { MarketData } from '../market/market';
import type { Inventory } from './bridge';
import type { LastCatch } from './inventoryStore';
import type { BridgeStatus } from './useGameBridge';

/** "stav z 11:03" (device time); another day also says which. */
export const stamp = (at: number, lang: Lang, now = Date.now()) => {
  const d = new Date(at);
  const time = d.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date(now).toDateString() ? time : `${d.toLocaleDateString(lang, { day: 'numeric', month: 'numeric' })} ${time}`;
};

/** "1. 1.": the day prices are from. */
export const dayOf = (at: number, lang: Lang) => new Date(at).toLocaleDateString(lang, { day: 'numeric', month: 'numeric' });

export type OverlayControl = { supported: boolean; open: boolean; show: () => void; close: () => void };

export type GameInventoryView = {
  status: BridgeStatus;
  /** When the game logged the inventory we show (epoch ms), null = never seen. */
  at: number | null;
  /** When the Fish Market prices used were checked; null = every price is the log's own. */
  pricesAt: number | null;
  /** null = no inventory known yet (no log read, the bridge never saw one). */
  rows: InvRow[] | null;
  summary: InvSummary;
  held: Map<string, Held>;
  /** The last catch priced like an inventory row (count 1), null = none since linking. */
  last: InvRow | null;
  overlay: OverlayControl;
};

export function inventoryView(
  status: BridgeStatus, inventory: Inventory | null, last: LastCatch | null, fishByNet: ReadonlyMap<number, Fish>,
  tradePct: number | null, overlay: OverlayControl, market: MarketData | null,
): GameInventoryView {
  const rows = inventory ? inventoryRows(inventory, fishByNet, tradePct, market) : null;
  const lastRow = last
    ? inventoryRows({ at: last.at, items: [{ netId: last.netId, glowing: last.glowing, count: 1, worth: last.worth }] }, fishByNet, tradePct, market)[0] ?? null
    : null;
  return {
    status, at: inventory?.at ?? null, pricesAt: rows?.some(r => r.src === 'market') ? market!.checkedAt : null, rows, summary: inventorySummary(rows ?? []), held: heldByFish(rows ?? []), last: lastRow, overlay,
  };
}
