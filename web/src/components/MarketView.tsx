import { useId, useState } from 'react';
import { fishImage } from '../data';
import type { Area } from '../data/types';
import { useI18n } from '../i18n/context';
import { baitLabel, fishName, fmtNum, spotLabel } from '../i18n/format';
import type { Lang } from '../i18n/strings';
import type { MarketFilters, Row } from '../market/market';
import { isTradePct, TRADE_MAX, TRADE_MIN, tradeOf, type Trade } from '../market/trade';
import type { MarketState } from '../market/useMarket';
import type { Facets } from '../state/filters';
import type { Profit } from '../market/profit';
import type { GameInventoryView } from '../game/view';
import type { InvRow } from '../market/inventory';
import { BestSpots } from './BestSpots';
import { InventoryStrip } from './InventoryStrip';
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
  /** "Kam dnes na ryby", best yield first; null = no prices. */
  best: readonly Profit[] | null;
  filters: MarketFilters;
  trade: { on: boolean; pct: number };
  /** "Kam dnes na ryby" unfolded (remembered in prefs). */
  bestOpen: boolean;
  /** What I hold in the game, from its log (`rows` null = no log read yet). */
  inv: GameInventoryView;
  /** Opens "Načíst ze hry". */
  onImport: () => void;
  onForget: () => void;
  /** "Můj inventář" unfolded (remembered in prefs). */
  invOpen: boolean;
  onInvOpen: (open: boolean) => void;
  /** Phones: no location index column, a select above the cards instead. */
  mobile: boolean;
  areaName: (id: string) => string;
  onFilters: (patch: Partial<MarketFilters>) => void;
  onTrade: (trade: { on: boolean; pct: number }) => void;
  onBestOpen: (open: boolean) => void;
  onOpen: (id: string) => void;
};

/** Prices change once a day: only the day matters, no time. */
const day = (ms: number, lang: Lang) => new Date(ms).toLocaleDateString(lang, { day: 'numeric', month: 'numeric', year: 'numeric' });

export function MarketView({ rows, total, areas, facets, market, best, filters, trade, bestOpen, inv, invOpen, onInvOpen, onImport, onForget, mobile, areaName, onFilters, onTrade, onBestOpen, onOpen }: Props) {
  const { lang, t } = useI18n();
  const m = t.mkt;
  const v = t.game.inv;
  const ids = { search: useId(), place: useId(), pct: useId(), own: useId(), now: useId() };
  const { data, status } = market;
  // the percent field may be mid-edit ("", "1"); the saved value changes only when it is valid
  const [draft, setDraft] = useState<string | null>(null);
  const [openedAt] = useState(Date.now);
  const fb = (n: number) => fmtNum(n, lang);
  // what I hold can be sold even when I cannot catch it now: "Jen co můžu chytit" has no say then
  const byInv = filters.inv && inv.rows !== null;
  const placeName = (v: string) => {
    if (!v) return t.allAreas;
    const [a, sp] = v.split(':');
    return sp ? `${areaName(a)} › ${spotLabel(sp as Area['spots'][number], lang).text}` : areaName(a);
  };
  // today's price against the trading price: green = selling on the market pays, red = it is below
  // (colour only on screen, by the user's choice; screen readers get the words)
  const verdict = (today: number, tradeAt: number | undefined) => tradeAt === undefined ? null
    : <span className="visually-hidden"> {today >= tradeAt ? m.sellGood : m.sellBad}</span>;
  const sell = (today: number, tradeAt: number | undefined) => tradeAt === undefined ? undefined : today >= tradeAt ? 'good' : 'bad';
  // trading price from the top of our estimate, a right-hand column beside the price and the shiny one
  const tradeRow = (tp: Trade | null) => {
    return tp && <>
      <p className={styles.trade1}><span className={styles.tag}>{trade.pct} %</span> {fb(tp.price)} FB</p>
      <p className={styles.trade2}>{fb(tp.shiny)} FB</p>
    </>;
  };

  return (
    <div className={styles.view}>
      <h2 className="visually-hidden">{m.title}</h2>

      <BestSpots
        list={best} areaName={areaName} picked={filters.bait ? { place: filters.place, bait: filters.bait } : null}
        onPick={tile => onFilters(tile ? { place: tile.place, bait: tile.bait } : { place: '', bait: '' })}
        open={bestOpen} onToggle={onBestOpen}
      />

      <InventoryStrip inv={inv} tradePct={trade.on ? trade.pct : null} open={invOpen} onToggle={onInvOpen} onOpen={onOpen} onImport={onImport} onForget={onForget} />

      <div className={styles.head}>
        <div className={styles.slip} aria-live="polite">
          <p className={styles.k}>{m.title}</p>
          {/* the last day someone sent prices; checkedAt moves on even when they did not change */}
          {data && <p className={styles.since}>{m.since(day(data.checkedAt, lang))}</p>}
          {status === 'loading' && <p className={styles.status}>{m.loading}</p>}
          {status === 'none' && <p className={styles.status}>{m.none}</p>}
          {(status === 'off' || status === 'error' || status === 'stale') && (
            <p className={styles.status} data-warn>{status === 'stale' ? m.stale : status === 'off' ? m.off : m.error}</p>
          )}
          {/* prices change daily; nobody sent today's yet */}
          {data && status !== 'stale' && day(data.checkedAt, lang) !== day(openedAt, lang) && <p className={styles.status} data-warn>{m.old}</p>}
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
          {inv.rows && (
            <button type="button" className="toggle" aria-pressed={filters.inv} onClick={() => onFilters({ inv: !filters.inv })}>
              <span className="box" aria-hidden="true" />{v.filter}
            </button>
          )}
          <button type="button" className="toggle" aria-pressed={filters.catchable && !byInv} aria-describedby={ids.own} disabled={byInv}
            onClick={() => onFilters({ catchable: !filters.catchable })}>
            <span className="box" aria-hidden="true" />{t.catchable}
          </button>
          <button type="button" className="toggle" aria-pressed={filters.now} aria-describedby={filters.now ? ids.now : undefined}
            onClick={() => onFilters({ now: !filters.now })}>
            <span className="box" aria-hidden="true" />{m.now}
          </button>
          {trade.on && (
            <button type="button" className="toggle" aria-pressed={filters.plus} onClick={() => onFilters({ plus: !filters.plus })}>
              <span className="box" aria-hidden="true" />{m.plus}
            </button>
          )}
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
          <p className={styles.count}>{m.shown(rows.length, total)}</p>
        </div>
        <p className={`note ${styles.ownNote}`} id={ids.own}>{byInv ? v.filterNote : t.catchableNote}</p>
        {filters.now && <p className={`note ${styles.ownNote}`} id={ids.now}>{m.nowNote(new Date().toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }))}</p>}
        {filters.bait && (
          <p className={styles.picked}>
            <span>{m.bestPicked(placeName(filters.place), baitLabel(filters.bait, lang).text)}</span>
            <button type="button" className="link" onClick={() => onFilters({ place: '', bait: '' })}>{m.bestClear}</button>
          </p>
        )}
      </div>

      {rows.length === 0 ? (
        <div className={styles.empty}>
          <p>{m.empty}</p>
          {filters.bait
            ? <button type="button" className="link" onClick={() => onFilters({ bait: '' })}>{m.bestClear}</button>
            : filters.inv && inv.rows
            ? <button type="button" className="link" onClick={() => onFilters({ inv: false })}>{m.showAll}</button>
            : filters.now
            ? <button type="button" className="link" onClick={() => onFilters({ now: false })}>{m.showLater}</button>
            : filters.plus && trade.on
            ? <button type="button" className="link" onClick={() => onFilters({ plus: false })}>{m.showAll}</button>
            : filters.catchable
            ? <button type="button" className="link" onClick={() => onFilters({ catchable: false })}>{m.showLocked}</button>
            : <button type="button" className="link" onClick={() => onFilters({ place: '', q: '' })}>{m.clear}</button>}
        </div>
      ) : (
        <ul className={styles.grid}>
          {rows.map(({ fish: f, today }) => {
            const name = fishName(f, lang);
            const tp = trade.on ? tradeOf(f, trade.pct) : null;
            // what I hold carries its own price: the game's or the market's, whichever is newer (the same market, to the coin)
            const h = inv.held.get(f.id);
            const price = h?.plain?.worth ?? today?.price ?? null;
            const shiny = h?.glow?.worth ?? today?.shiny ?? null;
            const main: InvRow | null = h?.plain ?? h?.glow ?? null;
            const n = h?.plain?.count ?? 0;
            const g = h?.glow?.count ?? 0;
            const heldText = h ? `, ${v.held(n, g)}` : '';
            return (
              <li key={f.id} className={styles.card} data-priced={price !== null || shiny !== null}>
                <button type="button" className={styles.hit} onClick={() => onOpen(f.id)}>
                  <span className="visually-hidden">{price !== null ? m.cardSpoken(name, fb(price)) : `${name}: ${m.noPrice}`}{heldText}</span>
                </button>
                <div className={styles.art}>
                  <img src={fishImage(f.id)} alt="" width={f.img.w} height={f.img.h} loading="lazy" decoding="async" />
                  {h && <span className={styles.have} aria-hidden="true">{n ? `×${n}` : ''}{n && g ? ' ' : ''}{g ? `✦×${g}` : ''}</span>}
                </div>
                <h3 className={styles.name}>{name}</h3>
                <p className={styles.meta}><Stars r={f.rarity} decorative /> <span>{f.areas.map(areaName).join(', ')}</span></p>
                <div className={styles.prices}>
                  {h && <span className={styles.src}>{main?.src === 'log' ? v.from : v.mine}</span>}
                  {price !== null && (
                    <p className={styles.price} data-sell={sell(price, tp?.price)}>
                      {fb(price)}<small> FB</small>{verdict(price, tp?.price)}
                    </p>
                  )}
                  {shiny !== null && (
                    <p className={styles.shiny} data-sell={sell(shiny, tp?.shiny)}>
                      {m.shinyPrice(`${fb(shiny)} FB`)}{verdict(shiny, tp?.shiny)}
                    </p>
                  )}
                  {price === null && shiny === null && <p className={styles.noPrice}>{m.noPrice}</p>}
                  {tradeRow(tp)}
                  {h && (
                    <p className={styles.held}>
                      <span>{main?.pct != null && main.mood ? v.pct(main.pct, main.mood, main.today) : ''}</span>
                      <span>{v.total(`${fb((h.plain?.total ?? 0) + (h.glow?.total ?? 0))} FB`)}</span>
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
