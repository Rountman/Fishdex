import { useEffect, useId, useRef, useState } from 'react';
import type { Area } from '../data/types';
import { useI18n } from '../i18n/context';
import { ChevronIcon } from './icons';
import filters from './Filters.module.css';
import styles from './AreaPicker.module.css';

type Props = {
  areas: readonly Area[];
  /** Empty = all areas. */
  selected: readonly string[];
  onChange: (next: string[]) => void;
  /** Fish per area with the other active filters applied; leave out to show no counts. */
  counts?: ReadonlyMap<string, number>;
};

/** Several areas at once (Aktuální, Trh): a button with a popover of checkboxes, OR between them. */
export function AreaPicker({ areas, selected, onChange, counts }: Props) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const labelId = useId();
  const panelId = useId();
  const valueId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); button.current?.focus(); } };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const sel = new Set(selected);
  // keep the data order, whatever order they were clicked in
  const toggle = (id: string) => onChange(areas.map(a => a.id).filter(x => (x === id ? !sel.has(x) : sel.has(x))));
  const names = areas.filter(a => sel.has(a.id)).map(a => a.name);
  const value = names.length === 0 ? t.areasAll : names.length <= 2 ? names.join(', ') : t.areasN(names.length);

  return (
    <div className={`${filters.picker} ${styles.picker}`} ref={root}>
      <span className={styles.label} id={labelId}>{t.areasLabel}</span>
      <button
        ref={button} type="button" className={`${filters.pickerBtn} ${styles.btn}`}
        aria-expanded={open} aria-controls={panelId} aria-labelledby={`${labelId} ${valueId}`}
        onClick={() => setOpen(o => !o)}
      >
        <span id={valueId} className={styles.value}>{value}</span><ChevronIcon />
      </button>
      <div className={`${filters.panel} ${styles.panel}`} id={panelId} role="group" aria-labelledby={labelId} hidden={!open}>
        <ul className={styles.list}>
          {areas.map(a => {
            const n = counts?.get(a.id);
            return (
              <li key={a.id}>
                <label className={`${filters.check} ${counts && !n ? filters.checkZero : ''}`}>
                  <input type="checkbox" checked={sel.has(a.id)} onChange={() => toggle(a.id)} />
                  <span className={filters.checkLabel}>{a.name}</span>
                  {counts && <>
                    <span className={filters.leader} aria-hidden="true" />
                    <span className={filters.checkCount}>{n ?? 0}</span>
                  </>}
                </label>
              </li>
            );
          })}
        </ul>
        <div className={filters.panelFoot}>
          <button type="button" className="link" onClick={() => onChange([])}>{t.clearSel}</button>
          <button type="button" className="btn" onClick={() => { setOpen(false); button.current?.focus(); }}>{t.done}</button>
        </div>
      </div>
    </div>
  );
}
