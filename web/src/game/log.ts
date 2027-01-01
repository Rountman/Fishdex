// "Načíst ze hry": the player picks the game's own log (packets.log) and it is read here, in the browser. No program
// runs beside the game and the file goes nowhere. The parser is the bridge's own: only a whitelist of packet types is
// ever parsed, the login and the protect key are skipped as plain text.
import { applyAlbum, applyInventory, createParser, lineTime, type LogAlbum, type LogItem } from '../../../bridge/parse.mjs';
import { addGameCatches, addGameSync, fishState, type GameCatch, type GameSyncIds } from '../progress/progress';
import type { Progress } from '../progress/schema';
import type { Inventory } from './bridge';
import { newFromGame, withApplied, type Applied, type GameSnapshot, type LastCatch } from './inventoryStore';

/** What the log says, by fishao.net ids. */
export type GameLog = {
  /** The first and the last time stamp in the log (epoch ms). */
  from: number;
  to: number;
  catches: LastCatch[];
  /** null = the log never lists the whole inventory (it does on entering the world or a location). */
  inventory: Inventory | null;
  album: LogAlbum | null;
  pond: number[] | null;
  raft: number[] | null;
};

/** not-log = not the game's log, unreadable = the browser could not read it (the game is writing to it), too-big. */
export type LogError = 'not-log' | 'unreadable' | 'too-big';
export type LogResult = { ok: true; log: GameLog } | { ok: false; reason: LogError };

/** The game moves the log away at about 16 MB; anything far above that is another file. */
const MAX_BYTES = 64 * 2 ** 20;

/** Reads the logs as one story, the older first whatever order they were picked in. Null = none is the game's log. */
export function readLogText(texts: readonly string[]): GameLog | null {
  const logs = texts.flatMap(text => {
    if (!text.includes('"t":"protocol.')) return [];
    const lines = text.split('\n');
    const first = lines.map(lineTime).find(t => t !== null);
    return first == null ? [] : [{ first, lines }];
  }).sort((a, b) => a.first - b.first);
  if (!logs.length) return null;

  const parser = createParser();
  const out: GameLog = { from: logs[0].first, to: logs[0].first, catches: [], inventory: null, album: null, pond: null, raft: null };
  let items: Map<string, LogItem> | null = null;
  for (const line of logs.flatMap(l => l.lines)) {
    const now = lineTime(line);
    if (now !== null && now > out.to) out.to = now;
    for (const ev of parser.push(line)) {
      if (ev.type === 'catch') out.catches.push({ netId: ev.netId, glowing: ev.glowing, worth: ev.worth, at: ev.at });
      else if (ev.type === 'inventory') {
        // changes before the first whole list say nothing about the rest
        if (!items && !ev.snapshot) continue;
        items = applyInventory(items ?? new Map(), ev);
        out.inventory = { at: ev.at ?? out.to, items: [...items.values()] };
      } else if (ev.type === 'album') out.album = applyAlbum(out.album, ev);
      else if (ev.type === 'pond') out.pond = ev.fish;
      else if (ev.type === 'raft') out.raft = ev.fish;
    }
  }
  return out;
}

export async function readLogFiles(files: readonly Blob[]): Promise<LogResult> {
  if (files.some(f => f.size > MAX_BYTES)) return { ok: false, reason: 'too-big' };
  let texts: string[];
  try {
    texts = await Promise.all(files.map(f => f.text()));
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
  const log = readLogText(texts);
  return log ? { ok: true, log } : { ok: false, reason: 'not-log' };
}

/** Which of our fish the game's ids mean, and which of them have the "za domem" / Lucky Raft "odemčeno" state. */
export type FishIds = { byNet: ReadonlyMap<number, string>; backyard: ReadonlySet<string>; raft: ReadonlySet<string> };

/** What the log would write, in the shape the journal takes. */
export function logEntries(log: GameLog, ids: FishIds): { catches: GameCatch[]; sync: GameSyncIds } {
  const ours = (list: readonly number[] | null | undefined) => (list ?? []).flatMap(n => ids.byNet.get(n) ?? []);
  return {
    catches: log.catches.flatMap(c => { const id = ids.byNet.get(c.netId); return id ? [{ id, glowing: c.glowing, at: c.at }] : []; }),
    sync: {
      caught: ours(log.album?.caught), glowing: ours(log.album?.glowing),
      bred: ours(log.pond).filter(id => ids.backyard.has(id)), unlocked: ours(log.raft).filter(id => ids.raft.has(id)),
    },
  };
}

export type LogNews = { caught: string[]; glowing: string[]; bred: string[]; unlocked: string[]; total: number };

/** What the journal does not have yet: shown before anything is written. */
export function logNews(log: GameLog, progress: Progress, ids: FishIds): LogNews {
  const { catches, sync } = logEntries(log, ids);
  const after = addGameSync(addGameCatches(progress, catches), sync);
  const news: LogNews = { caught: [], glowing: [], bred: [], unlocked: [], total: 0 };
  if (after === progress) return news;
  for (const id of Object.keys(after.fish)) {
    const a = after.fish[id], b = fishState(progress, id);
    if (a === progress.fish[id]) continue;
    if (a.caught && !b.caught) news.caught.push(id);
    if (a.caughtGlowing && !b.caughtGlowing) news.glowing.push(id);
    if (a.bred && !b.bred) news.bred.push(id);
    if (a.unlocked && !b.unlocked) news.unlocked.push(id);
  }
  news.total = news.caught.length + news.glowing.length + news.bred.length + news.unlocked.length;
  return news;
}

/** An older log never replaces a newer inventory. */
export const isNewerInventory = (log: GameLog, current: Inventory | null) =>
  !!log.inventory && (!current || log.inventory.at >= current.at);

/** What is remembered after the log was written: the inventory, and what the album already gave (for the live bridge). */
export function afterImport(s: GameSnapshot, log: GameLog): GameSnapshot {
  const last = log.catches.at(-1) ?? null;
  const add: Applied = newFromGame(s.applied, log.album, log.pond, log.raft);
  return {
    inventory: isNewerInventory(log, s.inventory) ? log.inventory : s.inventory,
    last: last && (!s.last || last.at >= s.last.at) ? last : s.last,
    applied: withApplied(s.applied, add),
  };
}
