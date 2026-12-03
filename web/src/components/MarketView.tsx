import { useId, useState } from 'react';
import { fishImage } from '../data';
import type { Area } from '../data/types';
import { useI18n } from '../i18n/context';
import { fishName, fmtNum, spotLabel } from '../i18n/format';
import type { Lang } from '../i18n/strings';
import { PRICE_LIMIT, SORTS, type MarketFilters, type MarketSort, type Row } from '../market/market';
import { isTradePct, TRADE_MAX, TRADE_MIN, tradePrice } from '../market/trade';
import type { MarketState } from '../market/useMarket';
import type { Facets } from '../state/filters';
import { SearchIcon } from './icons';
import { Stars } from './Stars';
import filterStyles from './Filters.module.css';
import styles from './MarketView.module.css';

type Props = {
  rows: readonly Row[];
  total: number;
  areas: readonly Area[];
  facets: Facets;
  market: MarketState;
  filters: MarketFilters;
  sort: MarketSort;
  trade: { on: boolean; pct: number };
  /** Phones: no location index column, a select above the cards instead. */
  mobile: boolean;
  areaName: (id: string) => string;
  onFilters: (patch: Partial<MarketFilters>) => void;
  onSort: (sort: MarketSort) => void;
  onTrade: (trade: { on: boolean; pct: number }) => void;
  onOpen: (id: string) => void;
};

const when = (ms: number, lang: Lang) =>
  new Date(ms).toLocaleString(lang, { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
/** Older than this, the slip says the prices may no longer be today's. */
const OLD_MS = 30 * 3600e3;
const fbValue = (v: string) => (/^\d{1,8}$/.test(v) && Number(v) <= PRICE_LIMIT ? Number(v) : null);

export function MarketView({ rows, total, areas, facets, market, filters, sort, trade, mobile, areaName, onFilters, onSort, onTrade, onOpen }: Props) {
  const { lang, t } = useI18n();
  const m = t.mkt;
  const ids = { search: useId(), place: useId(), price: useId(), pct: useId(), sort: useId(), own: useId() };
  const { data, status } = market;
  // the percent field may be mid-edit ("", "1"); the saved value changes only when it is valid
  const [draft, setDraft] = useState<string | null>(null);
  const [openedAt] = useState(Date.now);
  const sortLabel: Record<MarketSort, string> = { price: m.sortPrice, cheap: m.sortCheap, name: m.sortName };
  const fb = (n: number) => fmtNum(n, lang);

  return (
    <div className={styles.view}>
      <h2 className="visually-hidden">{m.title}</h2>

      <div className={styles.head}>
        <div className={styles.slip} aria-live="polite">
          <p className={styles.k}>{m.title}</p>
          {data && <p className={styles.since}>{m.since(when(data.seenAt, lang))}<span className={styles.z}>{m.checked(when(data.checkedAt, lang))}</span></p>}
          {status === 'loading' && <p className={styles.status}>{m.loading}</p>}
          {status === 'none' && <p className={styles.status}>{m.none}</p>}
          {(status === 'off' || status === 'error' || status === 'stale') && (
            <p className={styles.status} data-warn>{status === 'stale' ? m.stale : status === 'off' ? m.off : m.error}</p>
          )}
          {/* prices change daily; nobody sent newer ones for over a day */}
          {data && status !== 'stale' && openedAt - data.checkedAt > OLD_MS && <p className={styles.status} data-warn>{m.old}</p>}
          <p className={`note ${styles.slipNote}`}>{m.source}</p>
        </div>

        <div className={styles.trade}>
          <button type="button" className="toggle" aria-pressed={trade.on} onClick={() => onTrade({ ...trade, on: !trade.on })}>
            <span className="box" aria-hidden="true" />{m.trade}
          </button>
          <label className={styles.pct}>
            <span className="visually-hidden">{m.tradePct}</span>
            <input
              id={ids.pct} type="number" inputMode="numeric" min={TRADE_MIN} max={TRADE_MAX} step={1} className={filterStyles.sizeInput}
              value={draft ?? String(trade.pct)} disabled={!trade.on}
              onChange={e => {
                setDraft(e.target.value);
                const n = Number(e.target.value);
                if (isTradePct(n)) onTrade({ ...trade, pct: n });
              }}
              onBlur={() => setDraft(null)}
            />
            <span aria-hidden="true">%</span>
          </label>
          <p className={`note ${styles.tradeNote}`}>{m.tradeNote}</p>
        </div>
      </div>

      <div className={filterStyles.controls}>
        <div className={filterStyles.searchRow}>
          <label className={filterStyles.search} htmlFor={ids.search}>
            <span className="visually-hidden">{t.searchLabel}</span>
            <SearchIcon />
            <input id={ids.search} type="search" value={filters.q} placeholder={t.searchPh} autoComplete="off" spellCheck={false}
              onChange={e => onFilters({ q: e.target.value })} />
          </label>
        </div>
        <div className={styles.bar}>
          <button type="button" className="toggle" aria-pressed={filters.catchable} aria-describedby={ids.own}
            onClick={() => onFilters({ catchable: !filters.catchable })}>
            <span className="box" aria-hidden="true" />{t.catchable}
          </button>
          {mobile && (
            <label className={styles.field} htmlFor={ids.place}>
              <span>{m.place}</span>
              <select id={ids.place} className={filterStyles.select} value={filters.place} onChange={e => onFilters({ place: e.target.value })}>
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
            </label>
          )}
          <div className={styles.field} role="group" aria-labelledby={ids.price}>
            <span id={ids.price}>{m.price}</span>
            <label className={filterStyles.sizeField}>
              <span className="visually-hidden">{m.from}</span>
              <input type="number" inputMode="numeric" min={0} max={PRICE_LIMIT} className={filterStyles.sizeInput} placeholder={m.from}
                value={filters.min ?? ''} onChange={e => onFilters({ min: fbValue(e.target.value) })} />
            </label>
            <span aria-hidden="true">–</span>
            <label className={filterStyles.sizeField}>
              <span className="visually-hidden">{m.to}</span>
              <input type="number" inputMode="numeric" min={0} max={PRICE_LIMIT} className={filterStyles.sizeInput} placeholder={m.to}
                value={filters.max ?? ''} onChange={e => onFilters({ max: fbValue(e.target.value) })} />
            </label>
            <span>FB</span>
          </div>
          <label className={styles.field} htmlFor={ids.sort}>
            <span>{m.sortLabel}</span>
            <select id={ids.sort} className={filterStyles.select} value={sort} onChange={e => onSort(e.target.value as MarketSort)}>
              {SORTS.map(s => <option key={s} value={s}>{sortLabel[s]}</option>)}
            </select>
          </label>
          <p className={styles.count}>{m.shown(rows.length, total)}</p>
        </div>
        <p className={`note ${styles.ownNote}`} id={ids.own}>{t.catchableNote}</p>
      </div>

      {rows.length === 0 ? (
        <div className={styles.empty}>
          <p>{m.empty}</p>
          {filters.catchable
            ? <button type="button" className="link" onClick={() => onFilters({ catchable: false })}>{m.showLocked}</button>
            : <button type="button" className="link" onClick={() => onFilters({ place: '', q: '', min: null, max: null })}>{m.clear}</button>}
        </div>
      ) : (
        <ul className={styles.grid}>
          {rows.map(({ fish: f, today }) => {
            const name = fishName(f, lang);
            return (
              <li key={f.id} className={styles.card} data-priced={!!today}>
                <button type="button" className={styles.hit} onClick={() => onOpen(f.id)}>
                  <span className="visually-hidden">{today ? m.cardSpoken(name, fb(today.price)) : `${name}: ${m.noPrice}`}</span>
                </button>
                <div className={styles.art}>
                  <img src={fishImage(f.id)} alt="" width={f.img.w} height={f.img.h} loading="lazy" decoding="async" />
                </div>
                <h3 className={styles.name}>{name}</h3>
                <p className={styles.meta}><Stars r={f.rarity} decorative /> <span>{f.areas.map(areaName).join(', ')}</span></p>
                {today ? (
                  <div className={styles.prices}>
                    <p className={styles.price}>{fb(today.price)}<small> FB</small></p>
                    <p className={styles.shiny}>{m.shinyPrice(`${fb(today.shiny)} FB`)}</p>
                    {trade.on && (
                      <p className={styles.tradeLine}>
                        <span className={styles.tag}>{trade.pct} %</span>
                        <span>{fb(tradePrice(today.price, trade.pct))} <span className={styles.slash}>/</span> {fb(tradePrice(today.shiny, trade.pct))} FB</span>
                      </p>
                    )}
                  </div>
                ) : <p className={styles.noPrice}>{m.noPrice}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
