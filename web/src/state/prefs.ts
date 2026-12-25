// Small per-browser preferences: language, theme, backup hint. Same safety rules as
// progress: every access guarded, missing storage just means defaults.
import { useCallback, useState } from 'react';
import type { Lang } from '../i18n/strings';
import { isTradePct, TRADE_DEFAULT } from '../market/trade';
import { browserStorage } from '../progress/storage';
import type { Bred } from './filters';
import { DEFAULT_ZONE, isValidPref, type ZonePref } from '../time/zone';

export const PREFS_KEY = 'fishdex:prefs:v1';

export type Theme = 'auto' | 'light' | 'dark';

export type Prefs = {
  lang: Lang;
  theme: Theme;
  /** Zone for catch times (data are game time = UTC): 'Europe/Prague' (default), 'device' or a fixed 'UTC+05:30'. */
  zone: ZonePref;
  /** "Už neukazovat": the backup hint never shows again. */
  hintDismissed: boolean;
  /** Caught count when the hint was last closed or a backup was made. */
  hintAckAt: number;
  /** Trh: show a trading price (this % of the market price) next to it; on at 90 % by default. */
  trade: { on: boolean; pct: number };
  /** Trh: "Kam dnes na ryby" unfolded; folded by default, the cards matter more. */
  bestOpen: boolean;
  /** Trh: "Můj inventář" (from the game bridge) unfolded; folded by default like "Kam dnes na ryby". */
  invOpen: boolean;
  /** Ryby: "Za domem" and "Odemčeno: mám / nemám" stay picked across areas and visits ('' = all). */
  have: { bred: Bred; unlocked: Bred };
  /** Most do hry: listen to the local bridge and check catches from the game (off by default). */
  game: boolean;
};

const bredOf = (v: unknown): Bred => (v === 'yes' || v === 'no' ? v : '');

const defaults = (): Prefs => ({
  lang: typeof navigator !== 'undefined' && !navigator.language?.toLowerCase().startsWith('cs') &&
    !navigator.language?.toLowerCase().startsWith('sk') ? 'en' : 'cs',
  theme: 'auto',
  zone: DEFAULT_ZONE,
  hintDismissed: false,
  hintAckAt: 0,
  trade: { on: true, pct: TRADE_DEFAULT },
  bestOpen: false,
  invOpen: false,
  have: { bred: '', unlocked: '' },
  game: false,
});

export function loadPrefs(): Prefs {
  const d = defaults();
  try {
    const raw = browserStorage()?.getItem(PREFS_KEY);
    if (!raw) return d;
    const v = JSON.parse(raw) as Partial<Prefs>;
    return {
      lang: v.lang === 'cs' || v.lang === 'en' ? v.lang : d.lang,
      theme: v.theme === 'light' || v.theme === 'dark' ? v.theme : 'auto',
      zone: typeof v.zone === 'string' && isValidPref(v.zone) ? v.zone : d.zone,
      hintDismissed: v.hintDismissed === true,
      hintAckAt: typeof v.hintAckAt === 'number' && v.hintAckAt >= 0 ? v.hintAckAt : 0,
      trade: { on: v.trade?.on !== false, pct: isTradePct(v.trade?.pct) ? v.trade.pct : TRADE_DEFAULT },
      bestOpen: v.bestOpen === true,
      invOpen: v.invOpen === true,
      have: { bred: bredOf(v.have?.bred), unlocked: bredOf(v.have?.unlocked) },
      game: v.game === true,
    };
  } catch {
    return d;
  }
}

function savePrefs(p: Prefs) {
  try { browserStorage()?.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* defaults next time */ }
}

export function usePrefs() {
  const [prefs, setPrefs] = useState(loadPrefs);
  const update = useCallback((patch: Partial<Prefs>) => {
    setPrefs(p => { const next = { ...p, ...patch }; savePrefs(next); return next; });
  }, []);
  return [prefs, update] as const;
}

/** First after ~20 caught fish, then again every 50 more, until dismissed for good. */
export const HINT_FIRST = 20;
export const HINT_EVERY = 50;
export const shouldShowHint = (caught: number, p: Pick<Prefs, 'hintDismissed' | 'hintAckAt'>) =>
  !p.hintDismissed && caught >= HINT_FIRST && caught >= (p.hintAckAt === 0 ? HINT_FIRST : p.hintAckAt + HINT_EVERY);
