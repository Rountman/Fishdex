import { useId, useState } from 'react';
import { BRIDGE_OFFERED, BRIDGE_OS, BRIDGE_OSES, BRIDGE_RELEASES, bridgeDownload } from '../game/bridge';
import { useI18n } from '../i18n/context';
import styles from './Notices.module.css';

export function BackupHint({ onExport, onLater, onDismiss }: { onExport: () => void; onLater: () => void; onDismiss: () => void }) {
  const { t } = useI18n();
  return (
    <div className={styles.hint} role="note">
      <p>{t.hint}</p>
      <div className={styles.actions}>
        <button type="button" className="btn" onClick={onExport}>{t.exportNow}</button>
        <button type="button" className="link" onClick={onLater}>{t.later}</button>
        <button type="button" className="link" onClick={onDismiss}>{t.dontShow}</button>
      </div>
    </div>
  );
}

/** "Propojit s hrou" is on but no bridge answers: where to get it and how to run it. */
export function BridgeNotice({ onUnlink, onImport }: { onUnlink: () => void; onImport: () => void }) {
  const { t } = useI18n();
  const g = t.game;
  const [open, setOpen] = useState(false);
  // the system is guessed from the browser; the player can switch to the other one
  const [os, setOs] = useState(BRIDGE_OS);
  const mine = g.os[os];
  const id = useId();
  if (!BRIDGE_OFFERED) return (
    <div className={styles.notice} role="status">
      {g.downNotice} {g.notOffered} <button type="button" className="link" onClick={onImport}>{g.imp.button}</button>
      {' · '}<button type="button" className="link" onClick={onUnlink}>{g.unlink}</button>
      <p className={styles.risk}>{g.risk}</p>
    </div>
  );
  return (
    <div className={styles.notice} role="status">
      {g.downNotice} <a href={bridgeDownload(os)} className="link" download>{mine.download}</a> {mine.downHow}{' '}
      <button type="button" className="link" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{g.howTo}</button>
      {' · '}<button type="button" className="link" onClick={onUnlink}>{g.unlink}</button>
      <p className={styles.risk}>{g.risk}</p>
      <div id={id} hidden={!open} className={styles.how}>
        <ol>{mine.steps.map(s => <li key={s}>{s}</li>)}</ol>
        <p>
          {g.otherOs}{' '}
          {BRIDGE_OSES.filter(o => o !== os).map(o => (
            <button key={o} type="button" className="link" onClick={() => setOs(o)}>{g.os[o].name}</button>
          ))}
        </p>
        <p>{g.safe} <a href={BRIDGE_RELEASES} className="link" target="_blank" rel="noreferrer">{g.notes}</a></p>
      </div>
    </div>
  );
}

export function StorageNotice({ kind, onBackup }: { kind: 'off' | 'blocked' | 'recovered'; onBackup: () => void }) {
  const { t } = useI18n();
  const text = kind === 'off' ? t.storageOff : kind === 'blocked' ? t.blocked : t.recovered;
  return (
    <p className={styles.notice} role="status">
      {text}
      {kind === 'off' && <> <button type="button" className="link" onClick={onBackup}>{t.storageAction}</button></>}
    </p>
  );
}
