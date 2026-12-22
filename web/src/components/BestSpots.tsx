import { useId, useState } from 'react';
import { useI18n } from '../i18n/context';
import { baitLabel, spotLabel } from '../i18n/format';
import type { Lang } from '../i18n/strings';
import { placeOf, type Profit } from '../market/profit';
import { Modal } from './Modal';
import styles from './BestSpots.module.css';

type Props = {
  /** Best yield first; null = no prices today. */
  list: readonly Profit[] | null;
  areaName: (id: string) => string;
  /** The tile whose fish the cards show (place + bait), null = none. */
  picked: { place: string; bait: Profit['bait'] } | null;
  /** Shows the tile's fish below; null = clear (a second click on the picked tile). */
  onPick: (tile: { place: string; bait: Profit['bait'] } | null) => void;
  /** Unfolded: the four tiles; folded (default): one line with the best tip. */
  open: boolean;
  onToggle: (open: boolean) => void;
};

const TOP = 4;
const signed = (n: number, lang: Lang, digits: number) =>
  n.toLocaleString(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits, signDisplay: 'exceptZero' });
/** Yield as a percent: +288 %. */
const yieldText = (y: number, lang: Lang) => `${signed(Math.round(y * 100), lang, 0)} %`;

/** "Kam dnes na ryby": a foldable strip; unfolded the four best location × bait tiles, then the whole ranking on demand. */
export function BestSpots({ list, areaName, picked, onPick, open, onToggle }: Props) {
  const { lang, t } = useI18n();
  const m = t.mkt;
  const [all, setAll] = useState(false);
  const ids = { head: useId(), note: useId(), body: useId() };
  const placeName = (p: Profit) => (p.spot ? `${areaName(p.area)} › ${spotLabel(p.spot, lang).text}` : areaName(p.area));
  const bait = (p: Profit) => baitLabel(p.bait, lang).text;
  const top = list?.[0];
  const more = Math.min(list?.length ?? 0, TOP) - 1;

  return (
    <section className={styles.best} aria-labelledby={ids.head} data-open={open || undefined}>
      {/* the whole strip is the switch; folded, it still tells the best tip */}
      <h3 className={styles.head}>
        <button type="button" className={styles.fold} aria-expanded={open} aria-controls={ids.body} onClick={() => onToggle(!open)}>
          <span className={styles.k} id={ids.head}><span className={styles.chev} aria-hidden="true">›</span> {m.best}</span>
          {!open && (list === null ? <span className={styles.peekStatus}>{m.bestNone}</span>
            : !top ? <span className={styles.peekStatus}>{m.bestEmpty}</span>
            : (
              <span className={styles.peek}>
                <span className={styles.of}>{m.bestTop}</span>
                <span className={styles.peekPlace}>{placeName(top)}</span>
                <span className={styles.bait}>{bait(top)}</span>
                <span className={styles.peekYield} data-loss={top.yield < 0 || undefined}>
                  {yieldText(top.yield, lang)}<span className="visually-hidden"> {m.bestYield}</span>
                </span>
                {more > 0 && <span className={styles.of}>{m.bestMore(more)}</span>}
              </span>
            ))}
          <span className={styles.act} aria-hidden="true">{open ? m.bestFold : m.bestUnfold}</span>
        </button>
      </h3>
      <div className={styles.body} id={ids.body} hidden={!open}>
      {!open ? null : list === null ? <p className={styles.status}>{m.bestNone}</p>
        : list.length === 0 ? <p className={styles.status}>{m.bestEmpty}</p>
        : <>
          <ol className={styles.tiles} aria-describedby={ids.note}>
            {list.slice(0, TOP).map((p, i) => {
              const on = picked?.place === placeOf(p) && picked.bait === p.bait;
              return (
              <li key={`${placeOf(p)}|${p.bait}`} className={styles.tile} data-loss={p.yield < 0 || undefined} data-on={on || undefined}>
                <button type="button" className={styles.hit} aria-pressed={on} onClick={() => onPick(on ? null : { place: placeOf(p), bait: p.bait })}>
                  <span className="visually-hidden">{m.bestShow(`${placeName(p)}, ${bait(p)}`)}</span>
                </button>
                <span className={styles.rank} aria-hidden="true">{i + 1}</span>
                <p className={styles.place}>{placeName(p)}</p>
                <p className={styles.bait}>{bait(p)}</p>
                <p className={styles.yield}>
                  {yieldText(p.yield, lang)}<span className="visually-hidden"> {m.bestYield}</span>
                </p>
                <p className={styles.per}>{m.perCast(signed(p.profit, lang, 2))}</p>
              </li>
              );
            })}
          </ol>
          <p className={`note ${styles.note}`} id={ids.note}>{m.bestNote}</p>
          {list.length > TOP && (
            <button type="button" className="link" aria-haspopup="dialog" onClick={() => setAll(true)}>{m.bestAll}</button>
          )}
          <Modal open={all} onClose={() => setAll(false)} size="narrow" kicker={m.best} title={m.bestAllTitle} sub={m.bestAllSub(list.length)}>
            <table className={styles.rest}>
              <thead><tr>{m.bestCols.map(c => <th key={c} scope="col">{c}</th>)}</tr></thead>
              <tbody>
                {list.map(p => (
                  <tr key={`${placeOf(p)}|${p.bait}`} data-loss={p.yield < 0 || undefined}>
                    <td>{placeName(p)}</td>
                    <td>{bait(p)}</td>
                    <td className={styles.num}>{yieldText(p.yield, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Modal>
        </>}
      </div>
    </section>
  );
}
