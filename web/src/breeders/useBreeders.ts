// Hráči state: my entry, the public register and the auto-sync of "mám za domem" and (when the player turned it on) of
// caught and glowing fish. The login is in useSession, the private save of the whole journal in sync/useSync.
// Anonymous visitors never touch the API until they open the tab or a backyard fish detail.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Progress } from '../progress/schema';
import { api, ApiError, type Catches, type Entry, type ModAction, type MyEntry } from './api';
import {
  bredIds, breederCounts, catchesIn, loadMemory, planCatches, planSync, sameCatches, sameList, saveMemory,
  type RegisterMode, type SyncMemory,
} from './local';
import type { Load, Session } from './useSession';

export const SYNC_DELAY = 2000;
const RETRY_DELAY = 30_000;

export type SyncState = 'idle' | 'waiting' | 'sending' | 'error';

type Options = {
  progress: Progress;
  backyard: ReadonlySet<string>;
  /** Every fish the data knows. */
  known: ReadonlySet<string>;
  session: Session;
  /** Whether the published lists follow the synced journal (useSync). */
  mode: RegisterMode;
};

export function useBreeders({ session, mode, progress, backyard, known }: Options) {
  const { enabled, token, me, setMe, meState, signOut, clearAuthError } = session;
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [listState, setListState] = useState<Load>('idle');
  /** Token the register was loaded with: admins see hidden entries, so a login reloads it. */
  const [listFor, setListFor] = useState<string | null>(null);
  const [memory, setMemoryState] = useState<SyncMemory | null>(loadMemory);
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const tokenRef = useRef(token);
  useEffect(() => { tokenRef.current = token; }, [token]);

  // the latest value for answers that arrive after a later change
  const memoryRef = useRef(memory);
  const setMemory = useCallback((m: SyncMemory | null) => { memoryRef.current = m; setMemoryState(m); saveMemory(m); }, []);
  const rememberedFor = useCallback((owner: string): SyncMemory => (memoryRef.current?.owner === owner ? { ...memoryRef.current } : { owner }), []);

  // ---- the register (loaded on demand)
  const loadList = useCallback(async () => {
    if (!enabled) return;
    setListState('loading');
    setListFor(token);
    try {
      setEntries(await api.list(token));
      setListState('ok');
    } catch {
      setListState('error');
    }
  }, [enabled, token]);
  const ensureList = useCallback(() => {
    if (listState === 'idle' || (listState !== 'loading' && listFor !== token)) void loadList();
  }, [listState, listFor, token, loadList]);

  /** Puts my updated entry into the loaded register without refetching. */
  const upsertMine = useCallback((entry: MyEntry | null, no?: number) => {
    setEntries(list => {
      if (!list) return list;
      const rest = list.filter(e => e.no !== (entry?.no ?? no));
      return entry ? [...rest, entry] : rest;
    });
  }, []);

  // ---- auto-sync of "mám za domem"
  const local = useMemo(() => bredIds(progress, backyard), [progress, backyard]);
  const plan = useMemo(() => planSync(me, memory, local, mode), [me, memory, local, mode]);

  const localCatches = useMemo(() => catchesIn(progress, known), [progress, known]);
  const catchesPlan = useMemo(() => planCatches(me, memory, localCatches, mode), [me, memory, localCatches, mode]);

  /**
   * Takes the server's answer. Only the lists in `sent` are remembered as coming from this browser:
   * remembering the other one would turn its unresolved conflict into a silent overwrite.
   */
  const accept = useCallback((entry: MyEntry, owner: string, sent: { fish?: boolean; catches?: boolean }) => {
    setMe(m => (m ? { ...m, entry } : m));
    const next = rememberedFor(owner);
    if (sent.fish) next.sent = entry.fish;
    if (sent.catches) {
      if (entry.catches) next.catches = entry.catches;
      else delete next.catches;
    }
    setMemory(next);
    upsertMine(entry);
  }, [rememberedFor, setMe, setMemory, upsertMine]);

  // a matching register means this browser is in sync from now on (mirrors it to localStorage)
  useEffect(() => {
    if (!me?.entry) return;
    const base: SyncMemory = memory?.owner === me.id ? memory : { owner: me.id };
    const next = { ...base };
    const { fish, catches } = me.entry;
    if (plan.kind === 'synced' && !(base.sent && sameList(base.sent, fish))) next.sent = fish;
    if (catchesPlan.kind === 'synced' && catches && !(base.catches && sameCatches(base.catches, catches))) next.catches = catches;
    // oxlint-disable-next-line react/set-state-in-effect -- keeps the stored copy in step with the server
    if (next.sent !== base.sent || next.catches !== base.catches) setMemory(next);
  }, [plan.kind, catchesPlan.kind, me, memory, setMemory]);

  const sendKey = useMemo(() => {
    const body: { fish?: string[]; catches?: Catches } = {};
    if (plan.kind === 'send') body.fish = plan.fish;
    if (catchesPlan.kind === 'send') body.catches = catchesPlan.catches;
    return body.fish || body.catches ? JSON.stringify(body) : null;
  }, [plan, catchesPlan]);
  useEffect(() => {
    if (sendKey === null || !token || !me) return;
    const body = JSON.parse(sendKey) as { fish?: string[]; catches?: Catches };
    let live = true;
    const timer = window.setTimeout(async () => {
      setSending(true);
      try {
        const entry = await api.put(token, body);
        if (live) { accept(entry, me.id, { fish: !!body.fish, catches: !!body.catches }); setSendFailed(false); }
      } catch (e) {
        if (!live) return;
        if (e instanceof ApiError && e.status === 401) { signOut(); return; }
        setSendFailed(true);
        const wait = e instanceof ApiError && e.status === 429 ? (e.retryAfter ?? 3) * 1000 : RETRY_DELAY;
        window.setTimeout(() => setRetryTick(n => n + 1), wait);
      } finally {
        if (live) setSending(false);
      }
    }, SYNC_DELAY);
    return () => { live = false; window.clearTimeout(timer); };
    // retryTick re-arms the timer after a failure
  }, [sendKey, token, me, retryTick, accept, signOut]);
  const waiting = plan.kind === 'wait' || catchesPlan.kind === 'wait';
  const sync: SyncState = sendKey === null ? (waiting ? 'waiting' : 'idle') : sendFailed ? 'error' : sending ? 'sending' : 'waiting';

  // ---- actions
  const run = useCallback(async (fn: (token: string) => Promise<void>) => {
    const t = tokenRef.current;
    if (!t) return false;
    setBusy(true);
    setActionError(null);
    try {
      await fn(t);
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) signOut();
      setActionError(e instanceof ApiError ? e.code : 'network');
      return false;
    } finally {
      setBusy(false);
    }
  }, [signOut]);

  const logout = useCallback(() => {
    session.logout();
    setActionError(null);
  }, [session]);

  const publish = useCallback((nick: string, withCatches: boolean) => run(async t => {
    if (!me) return;
    accept(await api.put(t, { nick, fish: local, ...(withCatches ? { catches: localCatches } : {}) }), me.id, { fish: true, catches: withCatches });
  }), [run, me, local, localCatches, accept]);

  /** Turns publishing of caught and glowing fish on, or off (the server deletes them). */
  const shareCatches = useCallback((on: boolean) => run(async t => {
    if (!me) return;
    accept(await api.put(t, { catches: on ? localCatches : null }), me.id, { catches: true });
  }), [run, me, localCatches, accept]);

  const saveNick = useCallback((nick: string) => run(async t => {
    if (!me) return;
    accept(await api.put(t, { nick }), me.id, {});
  }), [run, me, accept]);

  const removeEntry = useCallback(() => run(async t => {
    await api.remove(t);
    const no = me?.entry?.no;
    setMe(m => (m ? { ...m, entry: null } : m));
    setMemory(null);
    upsertMine(null, no);
  }), [run, me, setMe, setMemory, upsertMine]);

  const report = useCallback((no: number) => run(async t => { await api.report(t, no); }), [run]);
  const moderate = useCallback((no: number, action: ModAction) => run(async t => {
    await api.moderate(t, no, action);
    await loadList();
  }), [run, loadList]);

  const counts = useMemo(() => (entries ? breederCounts(entries) : null), [entries]);

  return {
    enabled, token, me, meState, entries, listState, counts, local, localCatches, plan, catchesPlan, sync, busy, actionError,
    authError: session.authError,
    ensureList, reloadList: loadList,
    retryMe: session.retryMe,
    login: session.login, logout, publish, shareCatches, saveNick, removeEntry, report, moderate,
    clearErrors: () => { setActionError(null); clearAuthError(); },
  };
}

export type BreedersApi = ReturnType<typeof useBreeders>;
