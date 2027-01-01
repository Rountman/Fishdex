import { createPortal } from 'react-dom';
import { fishImage } from '../data';
import type { GameInventoryView } from '../game/view';
import { useI18n } from '../i18n/context';
import { fishName, fmtNum } from '../i18n/format';
import { BridgeState } from './InventoryStrip';
import { InventoryTable } from './InventoryTable';
import { sellOf } from '../market/inventory';
import styles from './GameOverlay.module.css';

/** The window over the game: the last catch and what it is worth, then the whole inventory, small. */
export function GameOverlay({ win, inv }: { win: Window; inv: GameInventoryView }) {
  const { lang, t } = useI18n();
  const v = t.game.inv;
  const fb = (n: number) => `${fmtNum(n, lang)} FB`;
  const { last, summary: s } = inv;

  return createPortal(
    <section className={styles.pip} aria-label={v.overlayTitle}>
      <header className={styles.bar}>
        <span className={styles.title}>{v.overlayTitle}</span>
        <BridgeState inv={inv} className={styles.state} />
      </header>
      <div className={styles.last} aria-live="polite">
        <p className={styles.k}>{v.last}</p>
        {last ? (
          <div className={styles.row}>
            <img src={fishImage(last.fish.id)} alt="" />
            <div>
              <p className={styles.name}>{fishName(last.fish, lang)}{last.glowing && <span className={styles.glow}> ✦ {v.glowing}</span>}</p>
              <p className={styles.price} data-sell={sellOf(last)}>
                {last.worth === null ? '–' : fb(last.worth)}
              </p>
              <p className={styles.pct}>
                {last.pct !== null && last.mood ? v.pct(last.pct, last.mood, last.today) : ''}
                {last.good !== null && <>{last.pct !== null ? ' · ' : ''}{last.good ? v.pays : v.player}</>}
              </p>
            </div>
          </div>
        ) : <p className={styles.none}>{v.lastNone}</p>}
      </div>
      {inv.rows === null ? <p className={styles.none}>{v.none}</p> : <>
        <p className={styles.sum}>
          <b>{v.fish(s.count)} · {fb(s.total)}</b>
          {s.compared && s.kinds > 0 && <span>{v.sum(s.goodKinds, s.kinds, fb(s.goodTotal))}</span>}
        </p>
        <div className={styles.list}>
          {inv.rows.length ? <InventoryTable rows={inv.rows} compact /> : <p className={styles.none}>{v.empty}</p>}
        </div>
      </>}
    </section>,
    win.document.body,
  );
}
