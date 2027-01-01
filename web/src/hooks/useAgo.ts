import { useI18n } from '../i18n/context';

const HOUR = 3600e3;

/** "před chvílí", "před 5 h", "před 3 dny", then the date. */
export function useAgo() {
  const { lang, t } = useI18n();
  return (at: number, now = Date.now()) => {
    const h = Math.floor((now - at) / HOUR);
    if (h < 1) return t.br.agoNow;
    if (h < 24) return t.br.agoHours(h);
    const d = Math.floor(h / 24);
    return d < 31 ? t.br.agoDays(d) : new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'numeric', year: 'numeric' }).format(at);
  };
}
