import { useId } from 'react';
import { ZONES, type Zone } from '../data/types';
import { useI18n } from '../i18n/context';
import { ZONE_MODES, type ZoneMode } from '../state/filters';
import styles from './ZoneModeChips.module.css';

type Props = {
  zones: ReadonlySet<Zone>;
  mode: ZoneMode;
  /** Fish each mode would show with the other filters. */
  counts: Record<ZoneMode, number>;
  onMode: (mode: ZoneMode) => void;
};

/**
 * How the picked zones combine: any of them / all of them (overlap, needs two zones) / only them.
 * Shared by the zone map and the area filter.
 */
export function ZoneModeChips({ zones, mode, counts, onMode }: Props) {
  const { t } = useI18n();
  const id = useId();
  const several = zones.size > 1;
  const labels = several ? t.zoneMode : t.zoneModeOne;
  const picked = ZONES.filter(z => zones.has(z));
  return (
    <div className={styles.box}>
      <p className={styles.picked} id={`${id}-l`}>
        <span className="visually-hidden">{t.zoneModeAria}: </span>{t.zonesPicked(picked)}
      </p>
      <div className={styles.chips} role="group" aria-labelledby={`${id}-l`} aria-describedby={`${id}-n`}>
        {ZONE_MODES.filter(m => several || m !== 'all').map(m => (
          <button key={m} type="button" className="chip" aria-pressed={mode === m} onClick={() => onMode(m)}>
            {labels[m]}<span className={styles.n}>{counts[m]}</span>
          </button>
        ))}
      </div>
      <p className={styles.note} id={`${id}-n`}>{t.zoneModeNote[mode]}</p>
    </div>
  );
}
