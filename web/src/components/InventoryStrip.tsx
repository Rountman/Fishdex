import { useId } from 'react';
import { useI18n } from '../i18n/context';
import { fmtNum } from '../i18n/format';
import { stamp, type GameInventoryView } from '../game/view';
import { InventoryTable } from './InventoryTable';
import best from './BestSpots.module.css';
import styles from './InventoryStrip.module.css';

type Props = {
  inv: GameInventoryView;
  /** Trading price share, null = off (no colour). */
  tradePct: number | null;
  open: boolean;
  onToggle: (open: boolean) => void;
  onOpen: (id: string) => void;
};

/** The bridge's state in words, a dot only repeats it. */
export function BridgeState({ inv, className }: { inv: GameInventoryView; className?: string }) {
  const { lang, t } = useI18n();
  const v = t.game.inv;
  const live = inv.status === 'connected' || inv.status === 'other';
  return (
    <span className={`${styles.state} ${className ?? ''}`} data-live={live || undefined}>
      <i aria-hidden="true" />
      {inv.status === 'connected' ? v.live : inv.status === 'other' ? v.other : v.stale(inv.at === null ? '–' : stamp(inv.at, lang))}
    </span>
  );
}

/** Trh › "Můj inventář": a foldable strip like "Kam dnes na ryby"; folded, one line with the sum and what pays. */
export function InventoryStrip({ inv, tradePct, open, onToggle, onOpen }: Props) {
  const { lang, t } = useI18n();
  const v = t.game.inv;
  const ids = { head: useId(), body: useId() };
  const fb = (n: number) => `${fmtNum(n, lang)} FB`;
  const s = inv.summary;

  return (
    <section className={`${best.best} ${styles.strip}`} aria-labelledby={ids.head} data-open={open || undefined}>
      <h3 className={best.head}>
        <button type="button" className={best.fold} aria-expanded={open} aria-controls={ids.body} onClick={() => onToggle(!open)}>
          <span className={best.k} id={ids.head}><span className={best.chev} aria-hidden="true">›</span> {v.title}</span>
          {inv.rows === null ? <span className={best.peekStatus}>{v.none}</span>
            : (
              <span className={best.peek}>
                <b className={styles.count}>{v.fish(s.count)}</b>
                <span className={styles.sum}>{fb(s.total)}</span>
                {s.compared && s.kinds > 0 && <>
                  <span className={best.of}>{v.goodOf}</span>
                  <span className={styles.good}>{v.goodCount(s.goodKinds, s.kinds)}</span>
                  <span className={best.of}>({fb(s.goodTotal)})</span>
                </>}
              </span>
            )}
          <BridgeState inv={inv} />
          <span className={best.act} aria-hidden="true">{open ? v.fold : v.unfold}</span>
        </button>
      </h3>
      <div className={best.body} id={ids.body} hidden={!open}>
        {!open || inv.rows === null ? null
          : inv.rows.length === 0 ? <p className={best.status}>{v.empty}</p>
          : <InventoryTable rows={inv.rows} onOpen={onOpen} />}
        {open && <p className={`note ${styles.note}`}>{tradePct === null ? v.noteOff : v.note(tradePct)}</p>}
        {open && inv.overlay.supported && (
          <div className={styles.actions}>
            {inv.overlay.open
              ? <button type="button" className="btn btn--quiet" onClick={inv.overlay.close}>{v.overlayClose}</button>
              : <button type="button" className="btn" onClick={inv.overlay.show}>{v.overlay}</button>}
            <span className={best.of}>{inv.overlay.open ? v.overlayOpen : v.overlayNote}</span>
          </div>
        )}
      </div>
    </section>
  );
}
