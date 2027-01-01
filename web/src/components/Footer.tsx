import { useId, useState } from 'react';
import { BRIDGE_OFFERED, BRIDGE_OSES, bridgeDownload } from '../game/bridge';
import { useI18n } from '../i18n/context';
import styles from './Footer.module.css';

export function Footer() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <footer className={styles.foot}>
      <p>{t.footer} <strong className={styles.handle}>rountman</strong></p>
      <p>
        <button type="button" className="link" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{t.privacyLink}</button>
      </p>
      {BRIDGE_OFFERED && <p>
        {t.game.foot}{' '}
        {BRIDGE_OSES.map((os, i) => (
          <span key={os}>{i > 0 && ' · '}<a href={bridgeDownload(os)} className="link" download>{t.game.os[os].name}</a></span>
        ))}
        {' '}({t.game.footRisk})
      </p>}
      <div id={id} className={styles.privacy} hidden={!open}>
        <p>{t.privacyServer}</p>
        <p>{t.privacyLocal}</p>
      </div>
    </footer>
  );
}
