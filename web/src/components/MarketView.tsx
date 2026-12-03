import { useId, useMemo, useState } from 'react';
import { fishImage } from '../data';
import type { Area, Fish } from '../data/types';
import { useI18n } from '../i18n/context';
import { fishName, fmtNum } from '../i18n/format';
import type { Lang } from '../i18n/strings';
import {
  areaCounts, isTradePct, marketRows, PRICE_LIMIT, shinyRange, TRADE_MAX, TRADE_MIN, tradePrice, type MarketFilters, type MarketSort, type Today,
} from '../market/market';
import type { MarketState } from '../market/useMarket';
import type { Progress } from '../progress/schema';
import { AreaPicker } from './AreaPicker';
import { Stars } from './Stars';
import filterStyles from './Filters.module.css';
import styles from './MarketView.module.css';

type Props = {
  fish: readonly Fish[];
  areas: readonly Area[];
  progress: Progress;
  market: MarketState;
  filters: MarketFilters;
  sort: MarketSort;
  trade: { on: boolean; pct: number };
  onFilters: (patch: Partial<MarketFilters>) => void;
  onSort: (sort: MarketSort) => void;
  onTrade: (trade: { on: boolean; pct: number }) => void;
  onOpen: (id: string) => void;
};

const when = (ms: number, lang: Lang) =>
  new Date(ms).toLocaleString(lang, { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
/** Older than this, the slip says the prices may no longer be today's. */
const OLD_MS = 30 * 3600e3;
const fbValue =(v: string) => (/^\d{1,8}$/.test(v) && Number(v) <= PRICE_LIMIT ? Number(v) : null);

export function MarketView({ fish, areas, progress, market, filters, sort, trade, onFilters, onSort, onTrade, onOpen }: Props) {
  const { lang, t } = useI18n();
  const m = t.mkt;
  const ids = { price: useId(), pct: useId(), own: useId(), trade: useId() };
  const { data, status } = market;
  const rows = useMemo(() => marketRows(fish, data, filters, progress, sort, lang), [fish, data, filters, progress, sort, lang]);
  const counts = useMemo(() => areaCounts(fish, data, filters, progress), [fish, data, filters, progress]);
  const lockedOnly = rows.length === 0 && filters.catchable
    && marketRows(fish, data, { ...filters, catchable: false }, progress, sort, lang).length > 0;

  // the percent field may be mid-edit ("", "1"); the saved value changes only when it is valid
  const [draft, setDraft] = useState<string | null>(null);
  const [openedAt] = useState(Date.now);

  const fb = (n: number) => `${fmtNum(n, lang)} FB`;
  const sortHead = (key: MarketSort, label: string, dir: 'ascending' | 'descending', num = true) => (
    <th scope="col" className={num ? styles.num : undefined} aria-sort={sort === key ? dir : undefined}>
      <button type="button" className={styles.sortBtn} aria-pressed={sort === key} onClick={() => onSort(key)}>
        {label}<span aria-hidden="true">{sort === key ? (dir === 'ascending' ? ' ↑' : ' ↓') : ''}</span>
      </button>
    </th>
  );

  return (
    <div className={styles.view}>
      <h2 className="visually-hidden">{m.title}</h2>

      <div className={styles.top}>
        <div className={styles.slip} aria-live="polite">
          <p className={styles.k}>{m.title}</p>
          {data && (
            <p className={styles.since}>
              <span className={styles.v}>{m.since(when(data.seenAt, lang))}</span>
              <span className={styles.z}>{m.checked(when(data.checkedAt, lang))}</span>
            </p>
          )}
          {status === 'loading' && <p className={styles.status}>{m.loading}</p>}
          {status === 'none' && <p className={styles.status}>{m.none}</p>}
          {(status === 'off' || status === 'error' || status === 'stale') && (
            <p className={styles.status} data-warn>{status === 'stale' ? m.stale : status === 'off' ? m.off : m.error}</p>
          )}
          {/* prices change daily; nobody sent newer ones for over a day */}
          {data && status !== 'stale' && openedAt - data.checkedAt > OLD_MS && <p className={styles.status} data-warn>{m.old}</p>}
          <p className={`note ${styles.slipNote}`}>{m.source}</p>
        </div>

        <div className={styles.trade} role="group" aria-labelledby={ids.trade}>
          <button type="button" className="toggle" id={ids.trade} aria-pressed={trade.on} onClick={() => onTrade({ ...trade, on: !trade.on })}>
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

      <div className={styles.filters}>
        <button type="button" className="toggle" aria-pressed={filters.catchable} aria-describedby={ids.own}
          onClick={() => onFilters({ catchable: !filters.catchable })}>
          <span className="box" aria-hidden="true" />{t.catchable}
        </button>
        <AreaPicker areas={areas} selected={filters.areas} counts={counts} onChange={a => onFilters({ areas: a })} />
        <div className={styles.priceFilter} role="group" aria-labelledby={ids.price}>
          <span id={ids.price} className={styles.label}>{m.price}</span>
          <label className={filterStyles.sizeField}>
            <span>{m.from}</span>
            <input type="number" inputMode="numeric" min={0} max={PRICE_LIMIT} className={filterStyles.sizeInput}
              value={filters.min ?? ''} onChange={e => onFilters({ min: fbValue(e.target.value) })} />
          </label>
          <label className={filterStyles.sizeField}>
            <span>{m.to}</span>
            <input type="number" inputMode="numeric" min={0} max={PRICE_LIMIT} className={filterStyles.sizeInput}
              value={filters.max ?? ''} onChange={e => onFilters({ max: fbValue(e.target.value) })} />
            <span>FB</span>
          </label>
        </div>
        <p className={`note ${styles.filterNote}`} id={ids.own}>{t.catchableNote}</p>
      </div>

      <p className={styles.count}>{m.shown(rows.length, fish.length)}</p>

      {rows.length === 0 ? (
        <div className={styles.empty}>
          <p>{lockedOnly ? m.emptyLocked : m.empty}</p>
          {lockedOnly
            ? <button type="button" className="link" onClick={() => onFilters({ catchable: false })}>{m.showLocked}</button>
            : <button type="button" className="link" onClick={() => onFilters({ areas: [], min: null, max: null })}>{m.clear}</button>}
        </div>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              {sortHead('name', m.colFish, 'ascending', false)}
              {sortHead('price', m.colToday, 'descending')}
              {sortHead('change', m.colChange, 'descending')}
              <th scope="col" className={styles.num}>{m.colShiny}</th>
              {trade.on && <th scope="col" className={styles.num}>{m.colTrade(trade.pct)}</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ fish: f, today }) => (
              <tr key={f.id}>
                <th scope="row" className={styles.fishCell}>
                  <button type="button" className={styles.fishBtn} onClick={() => onOpen(f.id)}>
                    <img className={styles.img} src={fishImage(f.id)} alt="" width={f.img.w} height={f.img.h} loading="lazy" decoding="async" />
                    <span className={styles.who}>
                      <span className={styles.name}>{fishName(f, lang)}</span>
                      <span className={styles.meta}>
                        <Stars r={f.rarity} decorative /> {f.areas.map(a => areas.find(x => x.id === a)?.name ?? a).join(', ')}
                      </span>
                    </span>
                  </button>
                </th>
                <td className={styles.num} data-label={m.colToday}>
                  {today ? <b className={styles.price}>{fb(today.price)}</b> : <Estimate range={f.price} />}
                </td>
                <td className={styles.num} data-label={m.colChange}>{today ? <Change n={today.change} /> : <span className={styles.none}>—</span>}</td>
                <td className={styles.num} data-label={m.colShiny}>
                  {today ? fb(today.shiny) : <Estimate range={f.price && shinyRange(f.price)} />}
                </td>
                {trade.on && (
                  <td className={styles.num} data-label={m.colTrade(trade.pct)}>
                    <TradeCell today={today} est={f.price} pct={trade.pct} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Estimate({ range }: { range: { min: number; max: number } | undefined }) {
  const { lang, t } = useI18n();
  if (!range) return <span className={styles.none}>—</span>;
  return (
    <span className={styles.est} title={t.mkt.estimateTitle}>
      ~{fmtNum(range.min, lang)}–{fmtNum(range.max, lang)}<span className="visually-hidden"> FB, {t.mkt.estimate}</span>
    </span>
  );
}

function Change({ n }: { n: number }) {
  const { lang, t } = useI18n();
  const v = fmtNum(Math.abs(n), lang);
  const dir = n > 0 ? 'up' : n < 0 ? 'down' : 'flat';
  return (
    <span className={styles.change} data-dir={dir}>
      <span aria-hidden="true">{dir === 'up' ? '▲' : dir === 'down' ? '▼' : '='} {v} %</span>
      <span className="visually-hidden">{dir === 'up' ? t.mkt.up(v) : dir === 'down' ? t.mkt.down(v) : t.mkt.flat}</span>
    </span>
  );
}

function TradeCell({ today, est, pct }: { today: Today | null; est: Fish['price']; pct: number }) {
  const { lang, t } = useI18n();
  if (today) {
    return (
      <span className={styles.tradeVal}>
        <b>{fmtNum(tradePrice(today.price, pct), lang)} FB</b>
        <small>{t.mkt.detailShiny(`${fmtNum(tradePrice(today.shiny, pct), lang)} FB`)}</small>
      </span>
    );
  }
  return <Estimate range={est && { min: tradePrice(est.min, pct), max: tradePrice(est.max, pct) }} />;
}

