// Chovatelé: what this browser remembers (session token, what was last sent) and the pure
// logic around the register. Same storage rules as progress: every access guarded.
import type { Progress } from '../progress/schema';
import { browserStorage } from '../progress/storage';
import type { Catches, Entry, Me } from './api';

/** Bearer token from the Discord login. Never exported with the progress backup. */
export const SESSION_KEY = 'fishdex:session:v1';
/** { version, owner, sent?, catches? }: the lists last confirmed by the server for `owner` (Discord id). */
export const BREEDERS_KEY = 'fishdex:breeders:v1';

/** { version, nonce, at, sync? }: the login this browser started; the redirect back must carry the same nonce. */
export const LOGIN_KEY = 'fishdex:login:v1';
/** Query parameter with the nonce in the login's return URL. */
export const LOGIN_PARAM = 'login';
/** The same as the API's STATE_TTL. */
export const LOGIN_TTL = 10 * 60e3;

export type SyncMemory = { owner: string; sent?: string[]; catches?: Catches };

export function loadSession(): string | null {
  try {
    const raw = browserStorage()?.getItem(SESSION_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { version?: number; token?: unknown };
    return v.version === 1 && typeof v.token === 'string' ? v.token : null;
  } catch {
    return null;
  }
}

export function saveSession(token: string | null) {
  try {
    const s = browserStorage();
    if (token) s?.setItem(SESSION_KEY, JSON.stringify({ version: 1, token }));
    else s?.removeItem(SESSION_KEY);
  } catch { /* works for this visit only */ }
}

export function loadMemory(): SyncMemory | null {
  try {
    const raw = browserStorage()?.getItem(BREEDERS_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { version?: number; owner?: unknown; sent?: unknown; catches?: { caught?: unknown; glowing?: unknown } | null };
    if (v.version !== 1 || typeof v.owner !== 'string') return null;
    const ids = (x: unknown) => (Array.isArray(x) ? x.filter((i): i is string => typeof i === 'string') : undefined);
    const m: SyncMemory = { owner: v.owner };
    const sent = ids(v.sent), caught = ids(v.catches?.caught), glowing = ids(v.catches?.glowing);
    if (sent) m.sent = sent;
    if (caught && glowing) m.catches = { caught, glowing };
    return m;
  } catch {
    return null;
  }
}

export function saveMemory(m: SyncMemory | null) {
  try {
    const s = browserStorage();
    if (m) s?.setItem(BREEDERS_KEY, JSON.stringify({ version: 1, ...m }));
    else s?.removeItem(BREEDERS_KEY);
  } catch { /* works for this visit only */ }
}

/** Backyard fish marked "mám za domem", sorted (the shape the server stores). */
export function bredIds(p: Progress, backyard: ReadonlySet<string>): string[] {
  return Object.entries(p.fish).filter(([id, s]) => s.bred && backyard.has(id)).map(([id]) => id).sort();
}

/** Caught and glowing fish the data knows, sorted (the shape the server stores). */
export function catchesIn(p: Progress, known: ReadonlySet<string>): Catches {
  const pick = (field: 'caught' | 'caughtGlowing') =>
    Object.entries(p.fish).filter(([id, s]) => s[field] && known.has(id)).map(([id]) => id).sort();
  return { caught: pick('caught'), glowing: pick('caughtGlowing') };
}

export const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

export const sameCatches = (a: Catches, b: Catches) => sameList(a.caught, b.caught) && sameList(a.glowing, b.glowing);

/**
 * Where the published lists come from. follow = this journal is synced, so it is the truth; hold = it is being synced
 * right now, wait; own = "Synchronizovat" is not on here, only what this browser published itself may be replaced.
 */
export type RegisterMode = 'own' | 'follow' | 'hold';

export type SyncPlan =
  | { kind: 'off' }                  // not logged in, nothing published, or banned
  | { kind: 'synced' }               // the register matches this journal
  | { kind: 'wait' }                 // the journal is being synced first
  | { kind: 'send'; fish: string[] }
  | { kind: 'conflict' };            // another device published something else: "Synchronizovat" settles it, never overwrite

/** Local changes go out only from a synced journal, or when the register still holds what this browser last sent. */
export function planSync(me: Me | null, memory: SyncMemory | null, local: readonly string[], mode: RegisterMode = 'own'): SyncPlan {
  if (!me?.entry || me.banned) return { kind: 'off' };
  const server = me.entry.fish;
  if (sameList(server, local)) return { kind: 'synced' };
  if (mode === 'hold') return { kind: 'wait' };
  if (mode === 'follow' || (memory?.owner === me.id && memory.sent && sameList(memory.sent, server))) return { kind: 'send', fish: [...local] };
  return { kind: 'conflict' };
}

export type CatchesPlan =
  | { kind: 'off' }                  // catches not published
  | { kind: 'synced' } | { kind: 'wait' }
  | { kind: 'send'; catches: Catches }
  | { kind: 'conflict' };

/** The same rule for published catches. */
export function planCatches(me: Me | null, memory: SyncMemory | null, local: Catches, mode: RegisterMode = 'own'): CatchesPlan {
  const server = me?.entry?.catches;
  if (!me || !server || me.banned) return { kind: 'off' };
  if (sameCatches(server, local)) return { kind: 'synced' };
  if (mode === 'hold') return { kind: 'wait' };
  if (mode === 'follow' || (memory?.owner === me.id && memory.catches && sameCatches(memory.catches, server))) return { kind: 'send', catches: local };
  return { kind: 'conflict' };
}

/** `#session=…` / `#auth_error=…` left by the login redirect. */
export function readAuthFragment(hash: string): { session: string } | { error: 'denied' | 'failed' } | null {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const s = p.get('session');
  if (s && /^[\w-]{20,100}$/.test(s)) return { session: s };
  const e = p.get('auth_error');
  if (e) return { error: e === 'denied' ? 'denied' : 'failed' };
  return null;
}

/** `sync`: the login was part of "Přihlásit a synchronizovat", so the sync goes on after it. */
export type PendingLogin = { nonce: string; at: number; sync?: boolean };

/** Remembers a login about to start and returns its nonce. localStorage: the way back may open in another tab. */
export function startLogin(sync = false, now = Date.now()): string {
  const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
  try { browserStorage()?.setItem(LOGIN_KEY, JSON.stringify({ version: 1, nonce, at: now, sync })); } catch { /* the login will fail with a message */ }
  return nonce;
}

/** The pending login; it is good for one answer only. */
export function takeLogin(): PendingLogin | null {
  try {
    const s = browserStorage();
    const v = JSON.parse(s?.getItem(LOGIN_KEY) ?? 'null') as { version?: number; nonce?: unknown; at?: unknown; sync?: unknown } | null;
    s?.removeItem(LOGIN_KEY);
    return v?.version === 1 && typeof v.nonce === 'string' && typeof v.at === 'number' ? { nonce: v.nonce, at: v.at, sync: v.sync === true } : null;
  } catch {
    return null;
  }
}

/**
 * What the login redirect brought. A session counts only as the answer to a login this browser started a moment
 * ago; otherwise anyone could send a link that logs you in as them and have your journal published in their entry.
 */
export function authAnswer(url: URL, pending: PendingLogin | null, now: number): ReturnType<typeof readAuthFragment> {
  const got = readAuthFragment(url.hash);
  if (!got || 'error' in got) return got;
  const ours = !!pending && now - pending.at <= LOGIN_TTL && url.searchParams.get(LOGIN_PARAM) === pending.nonce;
  return ours ? got : { error: 'failed' };
}

/** How many entries list each fish. */
export function breederCounts(entries: readonly Entry[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const e of entries) for (const id of e.fish) m.set(id, (m.get(id) ?? 0) + 1);
  return m;
}

/** Register order: most caught fish first (players who don't publish catches last), then most backyard fish, then entry number. */
export const sortEntries = (entries: readonly Entry[]): Entry[] =>
  [...entries].sort((a, b) => (b.counts?.caught ?? -1) - (a.counts?.caught ?? -1) || b.fish.length - a.fish.length || a.no - b.no);
