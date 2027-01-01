// The Discord login, shared by the sync of the journal and the players register.
import { useCallback, useEffect, useState } from 'react';
import { api, API_URL, ApiError, type Me } from './api';
import { authAnswer, loadSession, LOGIN_PARAM, readAuthFragment, saveSession, startLogin, takeLogin } from './local';

export type Load = 'idle' | 'loading' | 'ok' | 'error';

/**
 * The login redirect lands with #session=… or #auth_error=…: read it once when the app loads
 * and clean the address bar, so the token never stays in the URL or history. A session that does not
 * answer our own login is refused (authAnswer).
 */
const AUTH_AT_LOAD = (() => {
  if (!API_URL || typeof window === 'undefined') return null;
  const url = new URL(window.location.href);
  if (!readAuthFragment(url.hash)) return null;
  const pending = takeLogin();
  const got = authAnswer(url, pending, Date.now());
  if (!got) return null;
  url.hash = '';
  url.searchParams.delete(LOGIN_PARAM);
  window.history.replaceState(window.history.state, '', url);
  if ('session' in got) saveSession(got.session);
  return { got, sync: !!pending?.sync };
})();

export function useSession() {
  const enabled = API_URL !== '';
  const [token, setToken] = useState<string | null>(() => {
    if (!enabled) return null;
    // without localStorage the fresh login still works for this visit
    return loadSession() ?? (AUTH_AT_LOAD && 'session' in AUTH_AT_LOAD.got ? AUTH_AT_LOAD.got.session : null);
  });
  const [authError, setAuthError] = useState(() => (AUTH_AT_LOAD && 'error' in AUTH_AT_LOAD.got ? AUTH_AT_LOAD.got.error : null));
  const [me, setMe] = useState<Me | null>(null);
  const [meFailed, setMeFailed] = useState(false);
  const [meTick, setMeTick] = useState(0);

  const signOut = useCallback(() => {
    saveSession(null);
    setToken(null);
    setMe(null);
  }, []);

  useEffect(() => {
    if (!token) return;
    let live = true;
    api.me(token).then(m => { if (live) { setMe(m); setMeFailed(false); } }, (e: unknown) => {
      if (!live) return;
      if (e instanceof ApiError && e.status === 401) signOut();
      else setMeFailed(true);
    });
    return () => { live = false; };
  }, [token, meTick, signOut]);

  /** `sync`: "Přihlásit a synchronizovat", comes back to the same page and syncs at once; otherwise to the Hráči tab. */
  const login = useCallback((sync = false) => {
    const back = new URL(window.location.href);
    back.hash = '';
    if (!sync) back.search = '?tab=breeders';
    back.searchParams.set(LOGIN_PARAM, startLogin(sync));
    window.location.assign(api.loginUrl(back.toString()));
  }, []);

  const logout = useCallback(() => {
    if (token) api.logout(token).catch(() => { /* the token expires on its own */ });
    signOut();
  }, [token, signOut]);

  const retryMe = useCallback(() => { setMeFailed(false); setMeTick(n => n + 1); }, []);
  const meState: Load = !token ? 'idle' : me ? 'ok' : meFailed ? 'error' : 'loading';

  return {
    enabled, token, me, setMe, meState, retryMe, authError, clearAuthError: useCallback(() => setAuthError(null), []),
    /** This page load is the answer to "Přihlásit a synchronizovat" (or its error). */
    cameToSync: !!AUTH_AT_LOAD?.sync,
    login, logout, signOut,
  };
}

export type Session = ReturnType<typeof useSession>;
