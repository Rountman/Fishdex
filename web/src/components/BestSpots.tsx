import { useId, useState } from 'react';
import { useI18n } from '../i18n/context';
import { baitLabel, spotLabel } from '../i18n/format';
import type { Lang } from '../i18n/strings';
import { placeOf, type Profit } from '../market/profit';
import styles from './BestSpots.module.css';

type Props = {
  /** Best yield first; null = no prices today. */
  list: readonly Profit[] | null;
  areaName: (id: string) => string;
  /** Filters the cards below to the tile's location. */
  onPlace: (place: string) => void;
};

const TOP = 4;
const signed = (n: number, lang: Lang, digits: number) =>
  n.toLocaleString(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits, signDisplay: 'exceptZero' });
/** Yield as a percent: +288 %. */
const yieldText = (y: number, lang: Lang) => `${signed(Math.round(y * 100), lang, 0)} %`;

/** "Kam dnes na ryby": the four best location × bait tiles, then the whole ranking on demand. */
export function BestSpots({ list, areaName, onPlace }: Props) {
  const { lang, t } = useI18n();
  const m = t.mkt;
  const [all, setAll] = useState(false);
  const ids = { head: useId(), note: useId(), rest: useId() };
  const placeName = (p: Profit) => (p.spot ? `${areaName(p.area)} › ${spotLabel(p.spot, lang).text}` : areaName(p.area));
  const bait = (p: Profit) => baitLabel(p.bait, lang).text;

  return (
    <section className={styles.best} aria-labelledby={ids.head}>
      <h3 className={styles.k} id={ids.head}>{m.best}</h3>
      {list === null ? <p className={styles.status}>{m.bestNone}</p>
        : list.length === 0 ? <p className={styles.status}>{m.bestEmpty}</p>
        : <>
          <ol className={styles.tiles} aria-describedby={ids.note}>
            {list.slice(0, TOP).map((p, i) => (
              <li key={`${placeOf(p)}|${p.bait}`} className={styles.tile} data-loss={p.yield < 0 || undefined}>
                <button type="button" className={styles.hit} onClick={() => onPlace(placeOf(p))}>
                  <span className="visually-hidden">{m.bestShow(placeName(p))}</span>
                </button>
                <span className={styles.rank} aria-hidden="true">{i + 1}</span>
                <p className={styles.place}>{placeName(p)}</p>
                <p className={styles.bait}>{bait(p)}</p>
                <p className={styles.yield}>
                  {yieldText(p.yield, lang)}<span className="visually-hidden"> {m.bestYield}</span>
                </p>
                <p className={styles.per}>{m.perCast(signed(p.profit, lang, 2))}</p>
              </li>
            ))}
          </ol>
          <p className={`note ${styles.note}`} id={ids.note}>{m.bestNote}</p>
          {list.length > TOP && (
            <button type="button" className="link" aria-expanded={all} aria-controls={ids.rest} onClick={() => setAll(!all)}>
              {all ? m.bestFewer : m.bestAll}
            </button>
          )}
          {all && (
            <table className={styles.rest} id={ids.rest}>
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
          )}
        </>}
    </section>
  );
}
