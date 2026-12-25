import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { isUnlockArea, isZonedArea, type Area } from '../data/types';
import { useI18n } from '../i18n/context';
import { spotLabel } from '../i18n/format';
import type { Facets, Tally } from '../state/filters';
import styles from './AreaIndex.module.css';

type Props = {
  areas: Area[];
  /** Counts with all other active filters applied. */
  facets: Facets;
  area: string;
  spot: string;
  /** Ryby: picked zones of a zoned area as '<area>:Zone A' keys (several at once); clicking one toggles it. */
  zones?: ReadonlySet<string>;
  /** '' = all areas, an area id, or '<area>:<Spot>'. */
  onSelect: (value: string) => void;
  /** Trh: only how many fish, no caught tally or progress bar. */
  countOnly?: boolean;
  /** Heading instead of "Obsah deníku". */
  title?: string;
  /** Trh: stays in view beside the cards, with its own scrollbar when taller than the window. */
  sticky?: boolean;
  /** Trh: zones A–H only under the picked Palm Island / Moray turnaj (16 rows fewer). */
  foldZones?: boolean;
};

const EMPTY: Tally = { total: 0, caught: 0, glow: 0, bred: 0, locked: 0, unlocked: 0 };

const Count = ({ tally, only }: { tally: Tally; only?: boolean }) => (only ? <span className={styles.count}>{tally.total}</span> : (
  <>
    <span className={styles.count}>{tally.caught}<span className="of">/{tally.total}</span></span>
    <span className={`bar ${styles.bar}`}><span style={{ width: `${tally.total ? tally.caught / tally.total * 100 : 0}%` }} /></span>
  </>
));

function Row({ label, tally, pressed, onClick, sub, extra, only }: {
  label: string; tally: Tally; pressed: boolean; onClick: () => void; sub?: boolean; extra?: ReactNode; only?: boolean;
}) {
  return (
    <button
      type="button" aria-pressed={pressed} onClick={onClick} className={sub ? styles.sub : undefined}
      data-done={!only && tally.total > 0 && tally.caught === tally.total} data-empty={tally.total === 0}
    >
      <span className={styles.name}>{label}</span>
      <Count tally={tally} only={only} />
      {extra}
    </button>
  );
}

export function AreaIndex({ areas, facets, area, spot, zones, onSelect, countOnly, title, sticky, foldZones }: Props) {
  const { lang, t } = useI18n();
  const kinds = ['area', 'tournament', 'backyard'] as const;
  const nav = useRef<HTMLElement>(null);
  // sticky: keep the picked row inside the index's own scroll (never scrolls the page itself)
  useLayoutEffect(() => {
    const box = nav.current;
    const row = box?.querySelector<HTMLElement>('button[aria-pressed="true"]');
    if (!sticky || !box || !row) return;
    const top = row.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    if (top < box.scrollTop) box.scrollTop = top - 8;
    else if (top + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + row.offsetHeight - box.clientHeight + 8;
  }, [sticky, area, spot, zones]);
  const index = (
    <nav className={styles.index} aria-labelledby="index-title" ref={nav} data-sticky={sticky || undefined}>
      <h2 className={styles.title} id="index-title">{title ?? t.indexTitle}</h2>
      <ul className={styles.list}>
        <li className={styles.all}>
          <Row label={t.allAreas} tally={facets.all} pressed={!area} onClick={() => onSelect('')} only={countOnly} />
        </li>
        {kinds.map(kind => (
          <li key={kind}>
            <h3 className={styles.kind}>{t.kinds[kind]}</h3>
            <ul className={styles.list}>
              {areas.filter(a => a.kind === kind).map(a => {
                const tally = facets.areas.get(a.id) ?? EMPTY;
                return (
                  <li key={a.id}>
                    <Row
                      label={a.name} tally={tally} pressed={area === a.id && !spot && !zones?.size} onClick={() => onSelect(a.id)} only={countOnly}
                      extra={countOnly ? null : kind === 'backyard' ? (
                        <span className={styles.bred}>{t.bredNote} {tally.bred}<span className="of">/{tally.total}</span></span>
                      ) : isUnlockArea(a.id) && (
                        <span className={styles.bred}>{t.unlockedLabel} {tally.unlocked}<span className="of">/{tally.locked}</span></span>
                      )}
                    />
                    {foldZones && isZonedArea(a.id) && area !== a.id ? (
                      <p className={styles.folded}>{t.zonesFolded}</p>
                    ) : a.spots.length > 0 && (
                      <ul className={styles.spots}>
                        {a.spots.map(sp => {
                          const key = `${a.id}:${sp}`;
                          return (
                            <li key={key}>
                              <Row
                                sub label={spotLabel(sp, lang).text} tally={facets.spots.get(key) ?? EMPTY}
                                pressed={spot === key || !!zones?.has(key)} onClick={() => onSelect(key)} only={countOnly}
                              />
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
    </nav>
  );
  // sticky stays inside its parent: the rail fills the row beside the cards, so the index never runs over the footer
  return sticky ? <div className={styles.rail}>{index}</div> : index;
}
