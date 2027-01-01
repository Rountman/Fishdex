import type { Session } from '../breeders/useSession';
import { useAgo } from '../hooks/useAgo';
import { useI18n } from '../i18n/context';
import type { SyncApi } from '../sync/useSync';
import styles from './SyncPanel.module.css';

type Props = {
  sync: SyncApi;
  session: Session;
  /** The button itself; the app says how it went (toast). */
  onSync: () => void;
  onRemove: () => void;
};

/** One button that keeps the journal the same everywhere: under the button in the header and in Hráči › Můj zápis. */
export function SyncPanel({ sync, session, onSync, onRemove }: Props) {
  const { t } = useI18n();
  const ago = useAgo();
  const s = t.sync;
  const { status, found, on } = sync;

  if (!session.token) {
    return (
      <div className={styles.panel}>
        <p className={styles.lead}>{s.lead}</p>
        <p className={styles.fine}>{s.what}</p>
        {session.authError && <p className={styles.warn} role="alert">{session.authError === 'denied' ? t.br.authDenied : t.br.authFailed}</p>}
        <button type="button" className="btn" onClick={() => session.login(true)}>{s.loginButton}</button>
        <p className={styles.fine}>{s.loginFine}</p>
      </div>
    );
  }
  if (status === 'future') return <p className={styles.warn}>{s.future}</p>;
  if (!session.me) {
    return session.meState === 'error'
      ? <p className={styles.warn}>{t.br.meError} <button type="button" className="link" onClick={session.retryMe}>{t.br.retry}</button></p>
      : <p className={styles.fine}>{s.checking}</p>;
  }

  const busy = status === 'saving' || status === 'checking';
  if (!on) {
    const c = found?.counts ?? sync.counts;
    return (
      <div className={styles.panel}>
        {found
          ? <p className={styles.found}><strong>{s.found(ago(found.at))}</strong><br />{s.counts(c.caught, c.glowing, c.bred, c.unlocked)}<br />{s.counts2(c.fossils, c.owned)}</p>
          : <p className={styles.found}>{found === null && <><strong>{s.none}</strong><br /></>}{s.what}</p>}
        <button type="button" className="btn" disabled={busy} onClick={onSync}>{busy ? s.saving : s.button}</button>
        <p className={styles.fine}>{found ? s.joins : s.auto}</p>
      </div>
    );
  }
  return (
    <div className={styles.panel}>
      <p className={styles.status} data-status={status} aria-live="polite">
        <i aria-hidden="true" />{status === 'error' ? s.error : busy || sync.savedAt === null ? s.saving : s.saved(ago(sync.savedAt))}
      </p>
      <button type="button" className="btn btn--quiet" disabled={busy} onClick={onSync}>{s.button}</button>
      <p className={styles.fine}>{s.autoOn}</p>
      <button type="button" className={`link ${styles.remove}`} disabled={busy} onClick={onRemove}>{s.remove}</button>
    </div>
  );
}
