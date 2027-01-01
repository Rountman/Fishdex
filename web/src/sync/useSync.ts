// "Synchronizovat": one button keeps the journal and the timers of every browser of one Discord account the same.
// Nothing leaves the browser before the first click; then changes are sent by themselves and the changes of other
// devices are taken when the page opens, comes back to the front, or the button is clicked.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '../breeders/api';
import { journalOf } from '../breeders/compare';
import type { Session } from '../breeders/useSession';
import type { Progress } from '../progress/schema';
import type { TimerState } from '../timers/timers';
import { docCounts, docOf, EMPTY_DOC, mergeProgress, mergeTimers, parseDoc, sameDoc, type DocCounts, type SyncDoc } from './doc';
import { loadLink, runSync, saveLink, type Io, type Link, type RoundResult } from './engine';

/** A burst of clicks goes out at once; the server takes one write per 3 s. */
const SEND_DELAY = 3000;
const RETRY_DELAY = 30_000;
/** Coming back to the page looks for changes of other devices, but not more often than this. */
const LOOK_AGAIN = 60_000;

/**
 * off = this browser does not take part (yet), or nobody is logged in; checking = finding out;
 * saving / ok / error (will retry by itself); future = the save comes from a newer web, reload.
 */
export type SyncStatus = 'off' | 'checking' | 'saving' | 'ok' | 'error' | 'future';
/** Save on the server found before the first click; null = there is none. */
export type Found = { at: number; counts: DocCounts } | null;
export type SyncResult = 'ok' | 'failed';

type Options = {
  session: Session;
  /** false = the journal in this browser cannot be written (made by a newer web): stay out of it. */
  usable: boolean;
  progress: Progress;
  /** Newest journal, also between renders. */
  readProgress: () => Progress;
  applyProgress: (fn: (p: Progress) => Progress) => void;
  timers: TimerState;
  readTimers: () => TimerState;
  applyTimers: (fn: (t: TimerState) => TimerState) => void;
};

export function useSync({ session, usable, progress, readProgress, applyProgress, timers, readTimers, applyTimers }: Options) {
  const { token, me, meState, signOut, cameToSync } = session;
  const enabled = session.enabled && usable;
  const [link, setLinkState] = useState<Link | null>(() => loadLink(progress.updatedAt));
  const linkRef = useRef(link);
  const setLink = useCallback((l: Link | null) => { linkRef.current = l; setLinkState(l); }, []);
  /** Per account: after another login it is asked again. */
  const [foundFor, setFoundFor] = useState<{ owner: string; save: Found } | null>(null);
  const found = me && foundFor?.owner === me.id ? foundFor.save : undefined;
  const setFound = useCallback((save: Found) => { if (me) setFoundFor({ owner: me.id, save }); }, [me]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [future, setFuture] = useState(false);
  /** The server answered at least once in this visit: only then is this journal known to be up to date. */
  const [checked, setChecked] = useState(false);
  const running = useRef<Promise<RoundResult | 'failed'> | null>(null);
  const lookedAt = useRef(0);

  // the link is stored together with the journal it belongs to (see loadLink)
  useEffect(() => { saveLink(link, progress.updatedAt); }, [link, progress.updatedAt]);

  const mine = !!me && link?.owner === me.id;
  const on = enabled && !!token && mine;

  const fail = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) { signOut(); return; }
    setFailed(true);
  }, [signOut]);

  /** One round at a time; a second caller waits for the one on the way. */
  const round = useCallback((pull: boolean): Promise<RoundResult | 'failed'> => {
    if (running.current) return running.current;
    const start = linkRef.current;
    if (!token || !start) return Promise.resolve('failed');
    const io: Io = {
      get: known => api.getSave(token, known),
      // the server takes one write per 3 s: wait the rest of it out
      put: (base, doc) => api.putSave(token, base, doc).catch(async (e: unknown) => {
        if (!(e instanceof ApiError) || e.status !== 429) throw e;
        await new Promise(done => { window.setTimeout(done, (e.retryAfter ?? 3) * 1000); });
        return api.putSave(token, base, doc);
      }),
      read: () => docOf(readProgress(), readTimers()),
      merge: (base, theirs) => {
        const now = new Date();
        applyProgress(p => mergeProgress(p, base, theirs, now));
        applyTimers(t => mergeTimers(base.timers, t, theirs.timers));
      },
      remember: setLink,
    };
    const go = async () => {
      setBusy(true);
      try {
        const r = await runSync(io, start, pull);
        if (pull) lookedAt.current = Date.now();
        setFailed(r === 'invalid');
        setFuture(r === 'future');
        if (r === 'gone') { setLink(null); setFound(null); }
        if (r === 'ok') setChecked(true);
        return r;
      } catch (e) {
        fail(e);
        return 'failed' as const;
      } finally {
        running.current = null;
        setBusy(false);
      }
    };
    return (running.current = go());
  }, [token, readProgress, readTimers, applyProgress, applyTimers, setLink, setFound, fail]);

  // ---- before the first click: is there anything on the server?
  useEffect(() => {
    if (!enabled || !token || !me || mine || found !== undefined) return;
    let live = true;
    api.getSave(token, null).then(save => {
      if (!live) return;
      const doc = save && parseDoc(save.doc);
      if (doc && !doc.ok) setFuture(doc.reason === 'future');
      setFound(save && doc?.ok ? { at: save.updatedAt, counts: docCounts(doc.doc) } : null);
    }, () => { /* the button finds out */ });
    return () => { live = false; };
  }, [enabled, token, me, mine, found, setFound]);

  // ---- the first click: both journals together, from now on by itself
  const start = useCallback(async (): Promise<SyncResult> => {
    if (!token || !me) return 'failed';
    setBusy(true);
    try {
      const save = await api.getSave(token, null);
      // nothing saved yet: what an earlier version of the web published in the register belongs to this player too
      if (!save && me.entry) {
        const theirs: SyncDoc = docOf(journalOf(me.entry.fish, me.entry.catches ?? null), {});
        applyProgress(p => mergeProgress(p, EMPTY_DOC, theirs));
      }
    } catch (e) {
      fail(e);
      setBusy(false);
      return 'failed';
    }
    setLink({ owner: me.id, at: null, base: EMPTY_DOC });
    return (await round(true)) === 'ok' ? 'ok' : 'failed';
  }, [token, me, applyProgress, setLink, round, fail]);

  // "Přihlásit a synchronizovat": the click was made before the login, go on with it
  const pendingStart = useRef(cameToSync);
  const [autoStarted, setAutoStarted] = useState<SyncResult | null>(null);
  useEffect(() => {
    if (!enabled || !pendingStart.current || !token || !me) return;
    pendingStart.current = false;
    // oxlint-disable-next-line react/set-state-in-effect -- talks to the server, the state says so
    void (mine ? round(true).then(r => (r === 'ok' ? 'ok' : 'failed') as SyncResult) : start()).then(setAutoStarted);
  }, [enabled, token, me, mine, start, round]);

  // ---- by itself from then on
  // oxlint-disable-next-line react/set-state-in-effect -- talks to the server, the state says so
  useEffect(() => { if (on && !pendingStart.current) void round(true); }, [on, round]);

  const now = useMemo(() => docOf(progress, timers), [progress, timers]);
  const dirty = useMemo(() => on && !(link?.at != null && link.base && sameDoc(now, link.base)), [on, link, now]);
  useEffect(() => {
    if (!dirty || busy || failed || future || !checked) return;
    const timer = window.setTimeout(() => void round(false), SEND_DELAY);
    return () => window.clearTimeout(timer);
  }, [dirty, busy, failed, future, checked, now, round]);
  useEffect(() => {
    if (!on || !failed || busy) return;
    const timer = window.setTimeout(() => void round(true), RETRY_DELAY);
    return () => window.clearTimeout(timer);
  }, [on, failed, busy, round]);
  useEffect(() => {
    if (!on) return;
    const look = () => { if (document.visibilityState === 'visible' && Date.now() - lookedAt.current > LOOK_AGAIN) void round(true); };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [on, round]);

  /** The button: the first click joins, every other one syncs right now. */
  const sync = useCallback(async (): Promise<SyncResult> => {
    if (!on) return start();
    // a round on the way may have read the journal before the last change: wait for it, then do a fresh one
    if (running.current) await running.current;
    return (await round(true)) === 'ok' ? 'ok' : 'failed';
  }, [on, start, round]);

  /** Deletes the copy on the server; the journal stays here. Other browsers stop syncing on their next look. */
  const remove = useCallback(async (): Promise<boolean> => {
    if (!token) return false;
    if (running.current) await running.current;
    try {
      await api.removeSave(token);
      setLink(null);
      setFound(null);
      setFailed(false);
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }, [token, setLink, setFound, fail]);

  const status: SyncStatus = !enabled || !token ? 'off'
    : future ? 'future'
      : !me ? (meState === 'error' && link ? 'error' : 'checking')
        : busy ? 'saving'
          : !on ? 'off'
            : failed ? 'error'
              : dirty || !checked ? 'saving' : 'ok';

  return {
    enabled, status, on, found: on ? undefined : found, savedAt: link?.at ?? null, counts: useMemo(() => docCounts(now), [now]),
    /** Hráči: the register follows this journal once it is known to be the newest one. */
    register: !on ? 'own' as const : status === 'ok' ? 'follow' as const : 'hold' as const,
    autoStarted, sync, remove,
  };
}

export type SyncApi = ReturnType<typeof useSync>;
