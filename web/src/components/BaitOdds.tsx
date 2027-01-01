import { useId } from 'react';
import type { FishOdds } from '../bait/odds';
import type { Fish } from '../data/types';
import { baitLabel, fmtChance, fmtRowSpots } from '../i18n/format';
import { useI18n } from '../i18n/context';
import { BaitIcon } from './BaitIcon';
import styles from './BaitOdds.module.css';

/** Fish detail: place × bait, chance per cast, the best bait of each place marked. */
export function BaitOdds({ fish, odds, areaName }: { fish: Fish; odds: FishOdds; areaName: (id: string) => string }) {
  const { lang, t } = useI18n();
  const titleId = useId();
  return (
    <section className={styles.wrap} aria-labelledby={titleId}>
      <h3 id={titleId} className={styles.title}>{t.odds.title}</h3>
      <table className={styles.table} aria-labelledby={titleId}>
        <thead>
          <tr>
            <th scope="col">{t.odds.place}</th>
            {fish.bait.map(b => {
              const l = baitLabel(b, lang);
              return <th key={b} scope="col"><BaitIcon bait={b} className={styles.icon} /><span className={l.untranslated ? 'untranslated' : undefined}>{l.text}</span></th>;
            })}
          </tr>
        </thead>
        <tbody>
          {odds.places.map(p => {
            const spots = fmtRowSpots(p, lang);
            const shown = fish.bait.map(b => p.odds.find(o => o.bait === b)!);
            // a single bait (or all the same) has no winner to mark
            const top = fmtChance(p.odds[0].chance, lang);
            const mark = shown.some(o => fmtChance(o.chance, lang) !== top);
            return (
              <tr key={`${p.area}|${p.spots?.join() ?? ''}`}>
                <th scope="row">{areaName(p.area)}{spots && <span className={`note ${styles.spots}`}>{spots}</span>}{p.locked && <span className={`note ${styles.spots}`}>{t.odds.locked[p.area === 'backyard' ? 'bred' : 'unlocked']}</span>}</th>
                {shown.map(o => {
                  const text = fmtChance(o.chance, lang);
                  const best = mark && text === top;
                  return <td key={o.bait} data-best={best || undefined}><span>{text}</span>{best && <span className="visually-hidden"> ({t.odds.best})</span>}</td>;
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className={styles.note}>{t.odds.note} {t.odds.icons}</p>
    </section>
  );
}
