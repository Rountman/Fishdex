import { SECTIONS, type GuidesTotals, type Section } from '../guides/guides';
import { useI18n } from '../i18n/context';
// same contents list as the fish areas and furniture collections
import styles from './AreaIndex.module.css';

type Props = { totals: GuidesTotals; selected: Section; onSelect: (s: Section) => void };

/** Guides › rejstřík: the three sections with how much of each is done. */
export function GuidesIndex({ totals, selected, onSelect }: Props) {
  const { t } = useI18n();
  return (
    <nav className={styles.index} aria-labelledby="gindex-title">
      <h2 className={styles.title} id="gindex-title">{t.gd.indexTitle}</h2>
      <ul className={styles.list}>
        {SECTIONS.map(s => {
          const { done, total } = totals[s];
          return (
            <li key={s}>
              <button type="button" aria-pressed={selected === s} onClick={() => onSelect(s)} data-done={total > 0 && done === total}>
                <span className={styles.name}>{t.gd.sections[s]}</span>
                <span className={styles.count}>{done}<span className="of">/{total}</span></span>
                <span className={styles.bred}>{t.gd.sectionsDone[s]}</span>
                <span className={`bar ${styles.bar}`}><span style={{ width: `${total ? done / total * 100 : 0}%` }} /></span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
