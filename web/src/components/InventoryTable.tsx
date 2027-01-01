import { fishImage } from '../data';
import { useI18n } from '../i18n/context';
import { fishName, fmtNum } from '../i18n/format';
import { sellOf, type InvRow } from '../market/inventory';
import styles from './InventoryTable.module.css';

type Props = {
  rows: readonly InvRow[];
  /** The overlay window: smaller, no "today X %" column. */
  compact?: boolean;
  /** Opens the fish detail (not in the overlay window: the detail lives in the main page). */
  onOpen?: (id: string) => void;
};

/** "Můj inventář" as a table: the same piece unfolded in Trh and in the overlay window over the game. */
export function InventoryTable({ rows, compact, onOpen }: Props) {
  const { lang, t } = useI18n();
  const v = t.game.inv;
  const fb = (n: number) => fmtNum(n, lang);
  return (
    <table className={styles.table} data-compact={compact || undefined}>
      <thead className="visually-hidden">
        <tr><td />{v.cols.map((c, i) => (compact && i === 3 ? null : <th key={c} scope="col">{c}</th>))}</tr>
      </thead>
      <tbody>
        {rows.map(r => {
          const name = fishName(r.fish, lang);
          return (
            <tr key={`${r.fish.id}:${r.glowing}`}>
              <td className={styles.img}><img src={fishImage(r.fish.id)} alt="" loading="lazy" decoding="async" /></td>
              <th scope="row" className={styles.name}>
                {onOpen ? <button type="button" className={styles.open} onClick={() => onOpen(r.fish.id)}>{name}</button> : name}
                {r.glowing && <span className={styles.glow}> ✦<span className="visually-hidden"> {v.glowing}</span></span>}
              </th>
              <td className={styles.count}>×{fb(r.count)}</td>
              <td className={styles.price} data-sell={sellOf(r)}>
                {r.worth === null ? '–' : <>{fb(r.worth)}<small> FB</small></>}
                {r.good !== null && <span className="visually-hidden"> {r.good ? t.mkt.sellGood : t.mkt.sellBad}</span>}
              </td>
              {!compact && <td className={styles.pct}>{r.pct !== null && r.mood ? v.pct(r.pct, r.mood, r.today) : ''}</td>}
              <td className={styles.total}>{fb(r.total)}<small> FB</small></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
