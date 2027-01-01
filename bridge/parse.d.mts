// Types of parse.mjs for the web, which reads the same log in the browser (web/src/game/log.ts).
export const FISH: 5;
export const GLOWING_FISH: 22;
export const ALBUM_CAUGHT: 1;
export const ALBUM_GLOWING: 4;

export type LogItem = { netId: number; glowing: boolean; count: number; worth: number | null };
export type LogAlbum = { caught: number[]; glowing: number[] };
export type LogEvent =
  | { type: 'catch'; netId: number; glowing: boolean; length: number; worth: number | null; at: number }
  | { type: 'inventory'; snapshot: boolean; at: number | null; items: LogItem[] }
  | { type: 'location'; locationId: number }
  | { type: 'sublocation'; sublocationId: number | null }
  | ({ type: 'album'; snapshot: boolean; at: number | null } & LogAlbum)
  | { type: 'pond'; at: number | null; fish: number[] }
  | { type: 'raft'; at: number | null; fish: number[] };

export function inventoryKey(it: { netId: number; glowing: boolean }): string;
export function applyInventory(inventory: ReadonlyMap<string, LogItem>, ev: { snapshot: boolean; items: LogItem[] }): Map<string, LogItem>;
export function applyAlbum(album: LogAlbum | null, ev: { snapshot: boolean } & LogAlbum): LogAlbum;
export function lineTime(line: string): number | null;
export function createParser(): { push(line: string): LogEvent[] };
