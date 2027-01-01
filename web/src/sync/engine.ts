// One round of the sync, apart from React so the tests can run two devices against one server.
import { ApiError } from '../breeders/api';
import { browserStorage } from '../progress/storage';
import { SCHEMA_VERSION } from '../progress/schema';
import { EMPTY_DOC, parseDoc, sameDoc, toWire, type SyncDoc } from './doc';

/** { version, owner, at, local, base }: this browser takes part in the sync of `owner`. Not in the backup file. */
export const SYNC_KEY = 'fishdex:sync:v1';

export type Link = {
  /** Discord id: another account on this computer never gets this journal by itself. */
  owner: string;
  /** Version on the server this browser has last seen; null = nothing was saved yet. */
  at: number | null;
  /** What that version held; null = not known for sure any more, so the next round only adds. */
  base: SyncDoc | null;
};

/**
 * `journalAt` = `updatedAt` of the journal now in this browser. The remembered base is good only together with the
 * journal it was stored with: if that one is gone (cleared, unreadable, overwritten by another tab), every missing fish
 * would look unchecked and disappear from the server too. Then the base is dropped and nothing gets unchecked.
 */
export function loadLink(journalAt: string): Link | null {
  try {
    const raw = browserStorage()?.getItem(SYNC_KEY);
    return raw ? parseLink(JSON.parse(raw), journalAt) : null;
  } catch {
    return null;
  }
}

export function parseLink(v: unknown, journalAt: string): Link | null {
  const l = v as { version?: unknown; owner?: unknown; at?: unknown; local?: unknown; base?: unknown } | null;
  if (l?.version !== 1 || typeof l.owner !== 'string') return null;
  const base = l.local === journalAt && l.base ? parseDoc(l.base) : null;
  return { owner: l.owner, at: typeof l.at === 'number' ? l.at : null, base: base?.ok ? base.doc : null };
}

export const serializeLink = (l: Link, journalAt: string) =>
  JSON.stringify({ version: 1, owner: l.owner, at: l.at, local: journalAt, base: l.base && { ...toWire(l.base), version: SCHEMA_VERSION } });

export function saveLink(l: Link | null, journalAt: string) {
  try {
    const s = browserStorage();
    if (l) s?.setItem(SYNC_KEY, serializeLink(l, journalAt));
    else s?.removeItem(SYNC_KEY);
  } catch { /* the next visit asks for the button again, or only adds */ }
}

/** GET /me/save: no `doc` = still the version the browser named. */
export type Saved = { updatedAt: number; doc?: unknown };
export type Io = {
  get: (known: number | null) => Promise<Saved | null>;
  put: (base: number | null, doc: ReturnType<typeof toWire>) => Promise<number>;
  /** The journal and timers right now. */
  read: () => SyncDoc;
  /** Puts the server's changes since `base` into them. */
  merge: (base: SyncDoc, theirs: SyncDoc) => void;
  remember: (l: Link) => void;
};

/** gone = deleted from another device: this one stops too instead of sending it back. future = saved by a newer web. */
export type RoundResult = 'ok' | 'gone' | 'future' | 'invalid';

/** Takes the server's changes (`pull`, or when the server says ours is old), then sends ours if there are any. */
export async function runSync(io: Io, link: Link, pull: boolean): Promise<RoundResult> {
  for (let tries = 0; tries < 4; tries++) {
    if (pull || !link.base) {
      const save = await io.get(link.base ? link.at : null);
      if (!save) {
        if (link.at !== null) return 'gone';
        link = { ...link, base: EMPTY_DOC };
      } else if (save.doc !== undefined) {
        const theirs = parseDoc(save.doc);
        if (!theirs.ok) return theirs.reason;
        io.merge(link.base ?? EMPTY_DOC, theirs.doc);
        link = { ...link, at: save.updatedAt, base: theirs.doc };
        io.remember(link);
      }
    }
    const mine = io.read();
    if (link.at !== null && link.base && sameDoc(mine, link.base)) return 'ok';
    try {
      link = { ...link, at: await io.put(link.at, toWire(mine)), base: mine };
      io.remember(link);
      return 'ok';
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 409) throw e;
      pull = true; // another device was faster: merge with it and try again
    }
  }
  throw new ApiError(409, 'save_changed');
}
