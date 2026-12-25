import { useId } from 'react';
import type { Zone } from '../data/types';
import { useI18n } from '../i18n/context';
import styles from './ZoneOnlyChips.module.css';

type Props = {
  zone: Zone;
  only: boolean;
  /** Fish each choice would show with the other filters. */
  counts: { all: number; only: number };
  onOnly: (only: boolean) => void;
};

/** All fish of the picked zone, or only those that bite in no other zone. Shared by the zone map and the area filter. */
export function ZoneOnlyChips({ zone, only, counts, onOnly }: Props) {
  const { t } = useI18n();
  const id = useId();
  return (
    <div className={styles.box}>
      <p className={styles.picked} id={`${id}-l`}>{t.zoneName(zone)}</p>
      <div className={styles.chips} role="group" aria-labelledby={`${id}-l`} aria-describedby={`${id}-n`}>
        <button type="button" className="chip" aria-pressed={!only} onClick={() => onOnly(false)}>
          {t.zoneAll}<span className={styles.n}>{counts.all}</span>
        </button>
        <button type="button" className="chip" aria-pressed={only} onClick={() => onOnly(true)}>
          {t.zoneOnly}<span className={styles.n}>{counts.only}</span>
        </button>
      </div>
      <p className={styles.note} id={`${id}-n`}>{only ? t.zoneOnlyNote : t.zoneAllNote}</p>
    </div>
  );
}
