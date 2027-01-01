import { useId } from 'react';
import { useI18n } from '../i18n/context';
import { fmtNum } from '../i18n/format';
import { dayOf, stamp, type GameInventoryView } from '../game/view';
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
  /** Opens "Načíst ze hry". */
  onImport: () => void;
  onForget: () => void;
};

/** How old the inventory is: the bridge's state in words (a dot only repeats it), or just the time of the log read. */
export function BridgeState({ inv, className }: { inv: GameInventoryView; className?: string }) {
  const { lang, t } = useI18n();
  const v = t.game.inv;
  const at = inv.at === null ? '–' : stamp(inv.at, lang);
  if (inv.status === 'off') return (
    <span className={`${styles.state} ${className ?? ''}`}>
      {v.asOf(at)}{inv.pricesAt !== null && ` · ${v.pricesOf(dayOf(inv.pricesAt, lang))}`}
    </span>
  );
  const live = inv.status === 'connected' || inv.status === 'other';
  return (
    <span className={`${styles.state} ${className ?? ''}`} data-live={live || undefined}>
      <i aria-hidden="true" />
      {inv.status === 'connected' ? v.live : inv.status === 'other' ? v.other : v.stale(at)}
    </span>
  );
}

/** Trh › "Můj inventář": a foldable strip like "Kam dnes na ryby"; folded, one line with the sum and what pays. */
export function InventoryStrip({ inv, tradePct, open, onToggle, onOpen, onImport, onForget }: Props) {
  const { lang, t } = useI18n();
  const v = t.game.inv;
  const ids = { head: useId(), body: useId() };
  const fb = (n: number) => `${fmtNum(n, lang)} FB`;
  const s = inv.summary;
  const logAt = inv.at === null ? '–' : stamp(inv.at, lang);
  const source = inv.pricesAt === null ? v.priceLog(logAt)
    : `${v.priceMarket(dayOf(inv.pricesAt, lang))}${s.fromLog ? ` ${v.priceMixed(s.fromLog, logAt)}` : ''}`;

  // nothing to unfold yet: one line saying what to do
  if (inv.rows === null && inv.status === 'off') return (
    <section className={`${best.best} ${styles.strip} ${styles.blank}`} aria-labelledby={ids.head}>
      <h3 className={best.k} id={ids.head}>{v.title}</h3>
      <p className={best.peekStatus}>{v.none}</p>
      <button type="button" className="link" onClick={onImport}>{v.load}</button>
    </section>
  );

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
        {open && (
          <div className={styles.actions}>
            <button type="button" className="btn" onClick={onImport}>{inv.rows === null ? v.load : v.reload}</button>
            {inv.rows !== null && inv.status === 'off' && <button type="button" className="link" onClick={onForget}>{v.forget}</button>}
          </div>
        )}
        {open && <p className={`note ${styles.note}`}>{inv.rows?.length ? `${source} ` : ''}{tradePct === null ? v.noteOff : v.note(tradePct)}</p>}
        {!open || inv.rows === null ? null
          : inv.rows.length === 0 ? <p className={best.status}>{v.empty}</p>
          : <InventoryTable rows={inv.rows} onOpen={onOpen} />}
        {open && inv.status !== 'off' && inv.overlay.supported && (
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
