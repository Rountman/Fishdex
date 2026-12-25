import { useId, type ReactNode } from 'react';
import { SIZE_BOUNDS } from '../data';
import { isUnlockArea, isZonedArea, ZONES, type Area } from '../data/types';
import { baitLabel, spotLabel } from '../i18n/format';
import { useI18n } from '../i18n/context';
import { cap } from '../i18n/strings';
import { useModal } from '../hooks/useModal';
import { activeFilterCount, EMPTY_FILTERS, locationPatch, SIZE_LIMIT, splitSpot, zoneFilterCount, type Facets, type Filters as F, type Sort, type Status } from '../state/filters';
import { BaitPicker } from './BaitPicker';
import { ZoneModeChips } from './ZoneModeChips';
import { FilterIcon, SearchIcon } from './icons';
import { Stars } from './Stars';
import styles from './Filters.module.css';

type Props = {
  filters: F;
  facets: Facets;
  areas: Area[];
  shown: number;
  total: number;
  mobile: boolean;
  sheetOpen: boolean;
  onSheet: (open: boolean) => void;
  onChange: (patch: Partial<F>) => void;
  sort: Sort;
  onSort: (sort: Sort) => void;
  /** Players of the Chovatelé register for the backyard filter; null = not loaded or register off. */
  breeders: BreederOption[] | null;
};

export type BreederOption = { no: number; nick: string; count: number };

const STATUSES: Status[] = ['all', 'uncaught', 'caught', 'noglow'];
/** Empty or not a whole number = no limit. */
const sizeValue = (v: string) => (/^\d+$/.test(v) && Number(v) <= SIZE_LIMIT ? Number(v) : null);

type RowProps = Pick<Props, 'filters' | 'facets' | 'onChange'>;

/** Vše / Chybí / Ulovené / Chybí zářivá: one tap, the most used filter. */
function StatusRow({ filters: f, facets, onChange }: RowProps) {
  const { t } = useI18n();
  const id = useId();
  const statusLabel: Record<Status, string> = { all: t.statusAll, uncaught: t.uncaught, caught: t.caught, noglow: t.noglow };
  return (
    <div className={styles.row} role="group" aria-labelledby={id}>
      <span className={styles.label} id={id}>{t.status}</span>
      {STATUSES.map(s => (
        <button key={s} type="button" className="chip" aria-pressed={f.status === s} onClick={() => onChange({ status: s })}>
          {statusLabel[s]}<span className={styles.n}>{facets.status[s]}</span>
        </button>
      ))}
    </div>
  );
}

function AreaRow({ filters: f, facets, areas, onChange }: RowProps & Pick<Props, 'areas'>) {
  const { lang, t } = useI18n();
  const id = useId();
  return (
    <div className={styles.row}>
      <label className={styles.label} htmlFor={id}>{t.area}</label>
      {/* areas and, right under each, its spots as full entries */}
      {/* several zones: the select shows the area, the picked zones are listed under it */}
      <select id={id} className={styles.select} value={f.spot || (f.zones.size === 1 ? `${f.area}:Zone ${[...f.zones][0]}` : f.area)}
        aria-describedby={f.spot ? `${id}-note` : undefined} onChange={e => onChange(locationPatch(e.target.value, f))}>
        <option value="">{t.allAreas} ({facets.all.total})</option>
        {(['area', 'tournament', 'backyard'] as const).map(kind => (
          <optgroup key={kind} label={t.kinds[kind]}>
            {areas.filter(a => a.kind === kind).flatMap(a => [
              <option key={a.id} value={a.id}>{a.name} ({facets.areas.get(a.id)?.total ?? 0})</option>,
              ...a.spots.map(sp => {
                const v = `${a.id}:${sp}`;
                return <option key={v} value={v}>{a.name} › {spotLabel(sp, lang).text} ({facets.spots.get(v)?.total ?? 0})</option>;
              }),
            ])}
          </optgroup>
        ))}
      </select>
      {isZonedArea(f.area) && f.zones.size > 0 && (
        <ZoneModeChips zones={f.zones} mode={f.zoneMode} counts={facets.zoneModes} onMode={zoneMode => onChange({ zoneMode })} />
      )}
      {f.spot && (
        <p className={styles.spotNote} id={`${id}-note`}>
          {areas.find(a => a.id === f.area)?.open === false ? t.spotNoteShared : t.spotNote}
        </p>
      )}
    </div>
  );
}

function Controls({ filters: f, facets, areas, mobile, onChange, sort, onSort, breeders, quick }: Pick<Props, 'filters' | 'facets' | 'areas' | 'mobile' | 'onChange' | 'sort' | 'onSort' | 'breeders'> & {
  /** Phone: status and area already sit above the cards, the sheet holds the rest. */
  quick?: boolean;
}) {
  const { t } = useI18n();
  const ids = { sort: useId(), rarity: useId(), bait: useId(), yard: useId(), unlocked: useId(), breeder: useId(), hour: useId(), month: useId(), size: useId() };
  const toggleRarity = (r: number) => {
    const next = new Set(f.rarity);
    if (next.has(r)) next.delete(r); else next.add(r);
    onChange({ rarity: next });
  };
  const timeOpen = f.hour !== null || f.month !== null;

  return (
    <>
      <div className={styles.row} role="group" aria-labelledby={ids.sort}>
        <span className={styles.label} id={ids.sort}>{t.sortLabel}</span>
        {(['rarity', 'name'] as const).map(s => (
          <button key={s} type="button" className="chip" aria-pressed={sort === s} onClick={() => onSort(s)}>
            {s === 'rarity' ? t.sortRarity : t.sortName}
          </button>
        ))}
      </div>
      <div className={styles.row} role="group" aria-labelledby={ids.rarity}>
        <span className={styles.label} id={ids.rarity}>{t.rarity}</span>
        {[1, 2, 3, 4, 5].map(r => (
          <button key={r} type="button" className="chip" aria-pressed={f.rarity.has(r)} onClick={() => toggleRarity(r)}>
            <Stars r={r} /><span className={styles.n}>{facets.rarity.get(r) ?? 0}</span>
          </button>
        ))}
      </div>
      {!quick && <StatusRow filters={f} facets={facets} onChange={onChange} />}
      {!quick && <AreaRow filters={f} facets={facets} areas={areas} onChange={onChange} />}
      <div className={`${styles.row} ${styles.baitRow}`}>
        <span className={styles.label} id={ids.bait}>{t.bait}</span>
        <BaitPicker selected={f.bait} counts={facets.bait} onChange={bait => onChange({ bait })} labelId={ids.bait} inline={mobile} />
      </div>
      <div className={styles.row} role="group" aria-labelledby={ids.size}>
        <span className={styles.label} id={ids.size}>{t.size}</span>
        <label className={styles.sizeField}>{t.sizeFrom}
          <input type="number" inputMode="numeric" min={0} max={SIZE_LIMIT} className={styles.sizeInput} placeholder={String(SIZE_BOUNDS.min)}
            value={f.sizeMin ?? ''} onChange={e => onChange({ sizeMin: sizeValue(e.target.value) })} />
        </label>
        <label className={styles.sizeField}>{t.sizeTo}
          <input type="number" inputMode="numeric" min={0} max={SIZE_LIMIT} className={styles.sizeInput} placeholder={String(SIZE_BOUNDS.max)}
            value={f.sizeMax ?? ''} onChange={e => onChange({ sizeMax: sizeValue(e.target.value) })} />
        </label>
        <span className={styles.sizeField}>cm</span>
        {(f.sizeMin !== null || f.sizeMax !== null) && <p className={styles.spotNote}>{t.sizeNote}</p>}
      </div>
      {f.area === 'backyard' && (
        <div className={styles.row} role="group" aria-labelledby={ids.yard}>
          <span className={styles.label} id={ids.yard}>{t.yard}</span>
          {(['', 'yes', 'no'] as const).map(v => (
            <button key={v} type="button" className="chip" aria-pressed={f.bred === v} onClick={() => onChange({ bred: v })}>
              {v === '' ? t.statusAll : v === 'yes' ? t.yardHave : t.yardNot}
            </button>
          ))}
        </div>
      )}
      {isUnlockArea(f.area) && (
        <div className={styles.row} role="group" aria-labelledby={ids.unlocked}>
          <span className={styles.label} id={ids.unlocked}>{t.unlockedLabel}</span>
          {(['', 'yes', 'no'] as const).map(v => (
            <button key={v} type="button" className="chip" aria-pressed={f.unlocked === v} onClick={() => onChange({ unlocked: v })}>
              {v === '' ? t.statusAll : v === 'yes' ? t.yardHave : t.yardNot}
            </button>
          ))}
          {f.area === 'palm-island' && <p className={styles.spotNote}>{t.unlockedPalmNote}</p>}
        </div>
      )}
      {f.area === 'backyard' && (breeders?.length || f.breeder !== null) ? (
        <div className={styles.row}>
          <label className={styles.label} htmlFor={ids.breeder}>{t.breederLabel}</label>
          <select id={ids.breeder} className={styles.select} value={f.breeder ?? ''}
            onChange={e => onChange({ breeder: e.target.value === '' ? null : Number(e.target.value) })}>
            <option value="">{t.breederAny}</option>
            {f.breeder !== null && !breeders?.some(b => b.no === f.breeder) && <option value={f.breeder}>{t.breederNo(f.breeder)}</option>}
            {breeders?.map(b => <option key={b.no} value={b.no}>{b.nick} ({b.count})</option>)}
          </select>
        </div>
      ) : null}
      <details className={styles.more} open={timeOpen || undefined}>
        <summary>{t.more}</summary>
        <div className={styles.moreBody}>
          <label className={styles.label} htmlFor={ids.hour}>{t.hour}</label>
          <select id={ids.hour} className={styles.select} value={f.hour ?? ''}
            onChange={e => onChange({ hour: e.target.value === '' ? null : Number(e.target.value) })}>
            <option value="">{t.hourAny}</option>
            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{t.hourOpt(h)}</option>)}
          </select>
          <label className={styles.label} htmlFor={ids.month}>{t.month}</label>
          <select id={ids.month} className={styles.select} value={f.month ?? ''}
            onChange={e => onChange({ month: e.target.value === '' ? null : Number(e.target.value) })}>
            <option value="">{t.monthAny}</option>
            {t.months.map((m, i) => <option key={m} value={i + 1}>{cap(m)}</option>)}
          </select>
          <p className={styles.timeNote}>{t.timeNote}</p>
        </div>
      </details>
    </>
  );
}

function ActiveChips({ filters: f, areas, onChange, breeders }: Pick<Props, 'filters' | 'areas' | 'onChange' | 'breeders'>) {
  const { lang, t } = useI18n();
  const chips: { key: string; label: ReactNode; text: string; clear: Partial<F> }[] = [];
  const q = f.q.trim();
  if (q) chips.push({ key: 'q', label: `„${q}“`, text: q, clear: { q: '' } });
  const area = areas.find(a => a.id === f.area);
  if (f.area) {
    const name = area?.name ?? f.area;
    chips.push({ key: 'area', label: name, text: name, clear: { area: '', spot: '', zones: new Set(), breeder: null } });
  }
  if (f.spot) {
    const { area, spot } = splitSpot(f.spot);
    // the area chip stands right before it, so the spot alone is enough
    const l = f.area === area ? spotLabel(spot, lang).text : `${areas.find(a => a.id === area)?.name ?? area} › ${spotLabel(spot, lang).text}`;
    chips.push({ key: 'spot', label: l, text: l, clear: { spot: '' } });
  }
  if (isZonedArea(f.area) && f.zones.size) {
    const l = t.zonesPicked(ZONES.filter(z => f.zones.has(z)));
    chips.push({ key: 'zones', label: l, text: l, clear: { zones: new Set() } });
    if (f.zoneMode !== 'any') {
      const m = (f.zones.size > 1 ? t.zoneMode : t.zoneModeOne)[f.zoneMode];
      chips.push({ key: 'zoneMode', label: m, text: m, clear: { zoneMode: 'any' } });
    }
  }
  for (const r of [...f.rarity].sort()) {
    chips.push({ key: `r${r}`, label: <Stars r={r} decorative />, text: t.rarityAria(r), clear: { rarity: new Set([...f.rarity].filter(x => x !== r)) } });
  }
  if (f.status !== 'all') {
    const l = { uncaught: t.uncaught, caught: t.caught, noglow: t.noglow }[f.status];
    chips.push({ key: 'status', label: l, text: l, clear: { status: 'all' } });
  }
  for (const b of f.bait) {
    const l = baitLabel(b, lang).text;
    chips.push({ key: `b-${b}`, label: l, text: l, clear: { bait: new Set([...f.bait].filter(x => x !== b)) } });
  }
  if (f.area === 'backyard' && f.bred) {
    const l = `${t.yard}: ${f.bred === 'yes' ? t.yardHave : t.yardNot}`;
    chips.push({ key: 'bred', label: l, text: l, clear: { bred: '' } });
  }
  if (isUnlockArea(f.area) && f.unlocked) {
    const l = `${t.unlockedLabel}: ${f.unlocked === 'yes' ? t.yardHave : t.yardNot}`;
    chips.push({ key: 'unlocked', label: l, text: l, clear: { unlocked: '' } });
  }
  if (f.area === 'backyard' && f.breeder !== null) {
    const l = `${t.breederLabel}: ${breeders?.find(b => b.no === f.breeder)?.nick ?? t.breederNo(f.breeder)}`;
    chips.push({ key: 'breeder', label: l, text: l, clear: { breeder: null } });
  }
  if (f.hour !== null) chips.push({ key: 'hour', label: `${t.hour} ${t.hourOpt(f.hour)}`, text: t.hourOpt(f.hour), clear: { hour: null } });
  if (f.month !== null) chips.push({ key: 'month', label: `${t.month} ${t.months[f.month - 1]}`, text: t.months[f.month - 1], clear: { month: null } });
  if (f.sizeMin !== null || f.sizeMax !== null) {
    const l = t.sizeChip(f.sizeMin, f.sizeMax);
    chips.push({ key: 'size', label: l, text: l, clear: { sizeMin: null, sizeMax: null } });
  }
  if (!chips.length) return null;
  return (
    <div className={styles.active}>
      {chips.map(c => (
        <button key={c.key} type="button" className="chip chip--removable" aria-label={t.removeFilter(c.text)} onClick={() => onChange(c.clear)}>
          {c.label}<span className="x" aria-hidden="true">×</span>
        </button>
      ))}
      {chips.length > 1 && <button type="button" className="link" onClick={() => onChange(EMPTY_FILTERS)}>{t.clearAll}</button>}
    </div>
  );
}

export function Filters(props: Props) {
  const { filters: f, shown, total, mobile, sheetOpen, onSheet, onChange } = props;
  const { t } = useI18n();
  const searchId = useId();
  const sheetTitle = useId();
  const sheet = useModal(mobile && sheetOpen, () => onSheet(false));
  // phone: the button counts what is inside the sheet (status and area sit outside it)
  const n = activeFilterCount(f) - (mobile
    ? (f.area ? 1 : 0) + (f.spot ? 1 : 0) + zoneFilterCount(f) + (f.status !== 'all' ? 1 : 0)
    : 0);

  return (
    <div className={styles.controls}>
      <div className={styles.searchRow}>
        <label className={styles.search} htmlFor={searchId}>
          <span className="visually-hidden">{t.searchLabel}</span>
          <SearchIcon />
          <input id={searchId} type="search" value={f.q} placeholder={t.searchPh} autoComplete="off" spellCheck={false}
            onChange={e => onChange({ q: e.target.value })} />
        </label>
        {mobile && (
          <button type="button" className={styles.filtersBtn} aria-haspopup="dialog" aria-expanded={sheetOpen} onClick={() => onSheet(true)}>
            <FilterIcon />{t.filters}{n > 0 && ` (${n})`}
          </button>
        )}
      </div>

      {!mobile && <div className={styles.inline}><Controls {...props} /></div>}
      {mobile && (
        <div className={styles.quick}>
          <StatusRow filters={f} facets={props.facets} onChange={onChange} />
          <AreaRow filters={f} facets={props.facets} areas={props.areas} onChange={onChange} />
        </div>
      )}

      {mobile && (
        <dialog ref={sheet} className={styles.sheet} aria-labelledby={sheetTitle}>
          <div className={styles.sheetBar}>
            <h2 id={sheetTitle}>{t.filters}</h2>
            <button type="button" className="icon-btn icon-btn--close" aria-label={t.close} onClick={() => onSheet(false)}>×</button>
          </div>
          <div className={styles.sheetBody}><Controls {...props} quick /></div>
          <div className={styles.sheetFoot}>
            <button type="button" className="btn" onClick={() => onSheet(false)}>{t.showN(shown)}</button>
          </div>
        </dialog>
      )}

      <div className={styles.activeRow}>
        <ActiveChips {...props} />
        <span className={styles.count} aria-live="polite">{t.count(shown, total)}</span>
      </div>
    </div>
  );
}
