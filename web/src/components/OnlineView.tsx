import { useMemo, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useI18n } from '../i18n/context';
import { fmtDay, fmtNum } from '../i18n/format';
import type { Lang } from '../i18n/strings';
import {
  axisTicks, HOUR, hourLabel, inSpan, onlineStats, RANGES, timeline, wallClock,
  type Cell, type OnlineLog, type OnlineStats, type Range, type Span,
} from '../online/online';
import { useOnline } from '../online/useOnline';
import type { ZonePref } from '../time/zone';
import styles from './OnlineView.module.css';

type Props = {
  token: string | null;
  /** The login is still being checked, or could not be. */
  access: 'ok' | 'checking' | 'error';
  onRetryAccess: () => void;
  range: Range;
  onRange: (r: Range) => void;
  zone: ZonePref;
  zoneName: string;
  mobile: boolean;
  dark: boolean;
};

/** Hráči online (admin only): which hours are the quietest, from the hourly counts of our bot. */
export function OnlineView({ token, access, onRetryAccess, range, onRange, zone, zoneName, mobile, dark }: Props) {
  const { t } = useI18n();
  const data = useOnline(access === 'ok' ? token : null, range);
  const { log } = data;
  const retry = access === 'error' ? onRetryAccess : data.retry;
  const failed = access === 'error' || data.status === 'error';

  return (
    <section aria-labelledby="onl-title">
      <header className={styles.head}>
        <h2 id="onl-title" className={styles.title}>{t.onl.title}</h2>
        <p className={styles.private}>{t.onl.private}</p>
        <div className={styles.ranges} role="group" aria-label={t.onl.range}>
          {RANGES.map(r => (
            <button key={r} type="button" className="chip" aria-pressed={range === r} onClick={() => onRange(r)}>{t.onl.ranges[r]}</button>
          ))}
        </div>
      </header>
      {failed && <p className={styles.warn} role="alert">{t.onl.loadError} <button type="button" className="link" onClick={retry}>{t.br.retry}</button></p>}
      {log ? <Report log={log} zone={zone} zoneName={zoneName} mobile={mobile} dark={dark} busy={data.status === 'loading'} />
        : !failed && <p className={styles.loading}>{t.br.loading}</p>}
    </section>
  );
}

type ReportProps = Pick<Props, 'zone' | 'zoneName' | 'mobile' | 'dark'> & { log: OnlineLog; busy: boolean };

function Report({ log, zone, zoneName, mobile, dark, busy }: ReportProps) {
  const { lang, t } = useI18n();
  const wall = useMemo(() => wallClock(zone), [zone]);
  const stats = useMemo(() => onlineStats(log.samples, wall), [log, wall]);
  const [openedAt] = useState(Date.now);
  const { last } = log;
  // the bot measures every full hour: two hours of silence means it does not run
  const silent = !!last && openedAt - last.at > 2.5 * HOUR;
  const when = (at: number) => `${dayLabel(wall(at), lang)} ${clock(wall(at))}`;

  const problem = last?.error ? t.onl.lastFailed(when(last.at), last.error) : silent ? t.onl.silent(when(last.at)) : null;
  if (!stats.used) return problem ? <p className={styles.warn}>{problem}</p> : <p className={styles.empty}>{t.onl.empty}</p>;
  const covered = stats.hours.filter(Boolean).length;
  return (
    <div className={styles.report} data-busy={busy || undefined}>
      {problem && <p className={styles.warn}>{problem}</p>}
      <Summary stats={stats} log={log} covered={covered} wall={wall} />
      <p className={styles.basis}>
        {t.onl.basis(stats.used, stats.days.length, zoneName)}
        {stats.days.length < 14 && <> {t.onl.early}</>}
        {log.failed > 0 && <> {t.onl.failed(log.failed)}</>}
        {stats.zeros > 0 && <> {t.onl.zeros(stats.zeros)}</>}
      </p>
      <Hours stats={stats} mobile={mobile} />
      <Week stats={stats} mobile={mobile} dark={dark} />
      <Course log={log} stats={stats} wall={wall} mobile={mobile} />
    </div>
  );
}

// ---- formatting (values are wall-clock ms: read as UTC)
const clock = (wall: number) => hourLabel(new Date(wall).getUTCHours(), new Date(wall).getUTCMinutes());
const dayLabel = (wall: number, lang: Lang, weekday = false) => {
  const day = fmtDay(new Date(wall).toISOString().slice(5, 10), lang);
  return weekday ? `${new Intl.DateTimeFormat(lang, { timeZone: 'UTC', weekday: 'short' }).format(wall)} ${day}` : day;
};
const round = (n: number, lang: Lang) => fmtNum(Math.round(n), lang);

// ---- what it says in words
function Summary({ stats, log, covered, wall }: { stats: OnlineStats; log: OnlineLog; covered: number; wall: (at: number) => number }) {
  const { lang, t } = useI18n();
  const span = (s: Span) => `${hourLabel(s.from, stats.minute)}–${hourLabel(s.to, stats.minute)}`;
  const latest = log.samples.at(-1)!;
  const usual = stats.hours[new Date(wall(latest[0])).getUTCHours()];
  const low = stats.days.reduce((a, b) => (b.min < a.min ? b : a)), high = stats.days.reduce((a, b) => (b.max > a.max ? b : a));
  const wd = stats.weekdays;
  const calm = wd && wd.indexOf(Math.min(...wd)), full = wd && wd.indexOf(Math.max(...wd));
  const facts: [string, string, string][] = [
    [t.onl.busiest, stats.busy ? span(stats.busy) : '–', stats.busy ? t.onl.avgPlayers(Math.round(stats.busy.avg)) : ''],
    [t.onl.calmDay, calm === null ? '–' : t.onl.days[calm], calm === null ? t.onl.calmDayLater : t.onl.dayVs(Math.round(wd![calm]), t.onl.days[full!], Math.round(wd![full!]))],
    [t.onl.latest, round(latest[1], lang), `${dayLabel(wall(latest[0]), lang)} ${clock(wall(latest[0]))}${usual && usual.n > 1 ? ` · ${t.onl.usual(Math.round(usual.avg))}` : ''}`],
    [t.onl.lowest, round(low.min, lang), `${dayLabel(low.day, lang, true)} ${clock(low.minAt)}`],
    [t.onl.highest, round(high.max, lang), `${dayLabel(high.day, lang, true)} ${clock(high.maxAt)}`],
  ];
  return (
    <div className={styles.summary}>
      <div className={styles.quiet}>
        <h3>{t.onl.quietest}</h3>
        {stats.quiet ? (
          <>
            <p className={styles.hero}>{span(stats.quiet)}</p>
            <p className={styles.heroSub}>{t.onl.avgPlayers(Math.round(stats.quiet.avg))}{stats.busy && <>, {t.onl.share(Math.round(stats.quiet.avg / stats.busy.avg * 100))}</>}</p>
          </>
        ) : <p className={styles.heroSub}>{t.onl.quietLater(covered)}</p>}
      </div>
      <dl className={styles.facts}>
        {facts.map(([name, value, note]) => (
          <div key={name}><dt>{name}</dt><dd><b>{value}</b> <span>{note}</span></dd></div>
        ))}
      </dl>
    </div>
  );
}

// ---- shared: the marked item of a chart, by mouse, finger or arrow keys
function useCursor(count: number, locate: (e: PointerEvent<HTMLElement>) => number | null, row = 0) {
  const [at, setAt] = useState<{ i: number; key: boolean } | null>(null);
  const active = at && at.i < count ? at.i : null;
  const move = (e: PointerEvent<HTMLElement>) => {
    const i = locate(e);
    setAt(i === null ? null : { i, key: false });
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -row, ArrowDown: row }[e.key];
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? count - 1 : step ? (active ?? (step > 0 ? -step : count)) + step : null;
    if (e.key === 'Escape') setAt(null);
    if (next === null || next < 0 || next >= count) return;
    e.preventDefault();
    setAt({ i: next, key: true });
  };
  return {
    active, byKey: !!at?.key,
    props: {
      tabIndex: 0, role: 'group', onPointerMove: move, onPointerDown: move, onKeyDown,
      // a finger lifting off keeps the reading on screen
      onPointerLeave: (e: PointerEvent) => { if (e.pointerType === 'mouse') setAt(null); },
      onBlur: () => setAt(null),
    },
  };
}
const fraction = (e: PointerEvent<HTMLElement>) => {
  const r = e.currentTarget.getBoundingClientRect();
  return Math.min(0.999999, Math.max(0, (e.clientX - r.left) / r.width));
};

/** The reading next to the mark; slides so that it never leaves the chart sideways. `x` 0–1. */
function Tip({ x, value, label, note, left, bottom }: { x: number; value: string; label: string; note?: string; left?: string; bottom?: string }) {
  return (
    <div className={styles.tip} style={{ left: left ?? `${x * 100}%`, bottom, transform: `translateX(${-x * 100}%)` }} aria-hidden="true">
      <b>{value}</b><span>{label}</span>{note && <small>{note}</small>}
    </div>
  );
}

function Panel({ title, sub, action, children }: { title: string; sub: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className={styles.panel}>
      <header><h3>{title}</h3>{action}<p>{sub}</p></header>
      {children}
    </section>
  );
}

function Axis({ ticks }: { ticks: number[] }) {
  const { lang } = useI18n();
  const max = ticks.at(-1)!;
  return <div className={styles.axis} aria-hidden="true">{ticks.map(v => <span key={v} style={{ bottom: `${v / max * 100}%` }}><i>{fmtNum(v, lang)}</i></span>)}</div>;
}

// ---- average by hour of the day
function Hours({ stats, mobile }: { stats: OnlineStats; mobile: boolean }) {
  const { lang, t } = useI18n();
  const { hours, minute, quiet } = stats;
  const ranked = useMemo(() => hours.flatMap((c, h) => (c ? [{ h, c }] : [])).sort((a, b) => a.c.avg - b.c.avg || a.h - b.h), [hours]);
  const ticks = axisTicks(ranked.at(-1)!.c.avg);
  const max = ticks.at(-1)!;
  const lowest = ranked[0].h, highest = ranked.at(-1)!.h;
  const cur = useCursor(24, e => Math.floor(fraction(e) * 24));
  const cell = cur.active === null ? null : hours[cur.active];
  const note = (c: Cell) => (c.n > 1 ? `${t.onl.between(c.min, c.max)} · ${t.onl.measured(c.n)}` : t.onl.measured(c.n));

  return (
    <Panel title={t.onl.byHour} sub={quiet ? t.onl.byHourSub : t.onl.byHourPart}>
      <div className={styles.plotRow}>
        <Axis ticks={ticks} />
        <div className={styles.plotCol}>
          <div className={styles.plot} {...cur.props} aria-label={t.onl.byHourAria}>
            <div className={styles.bars}>
              {hours.map((c, h) => (
                <span key={h} className={styles.band} data-on={cur.active === h || undefined}>
                  {c && (
                    <span className={styles.bar} data-quiet={inSpan(h, quiet) || undefined} style={{ height: `${c.avg / max * 100}%` }}>
                      {cur.active === null && (h === lowest || h === highest) && <em>{round(c.avg, lang)}</em>}
                    </span>
                  )}
                </span>
              ))}
            </div>
            {cur.active !== null && (
              <Tip
                x={(cur.active + 0.5) / 24} value={cell ? round(cell.avg, lang) : '–'} label={hourLabel(cur.active, minute)}
                note={cell ? note(cell) : t.onl.noData} bottom={`calc(${(cell?.avg ?? 0) / max * 100}% + 8px)`}
              />
            )}
          </div>
          <div className={styles.hourLabels} aria-hidden="true">
            {hours.map((_, h) => <span key={h}>{h % (mobile ? 6 : 2) === 0 ? hourLabel(h, minute) : ''}</span>)}
          </div>
        </div>
      </div>
      <Live on={cur.byKey}>{cur.active !== null && `${hourLabel(cur.active, minute)}: ${cell ? `${t.onl.avgPlayers(Math.round(cell.avg))}, ${note(cell)}` : t.onl.noData}`}</Live>
      <details className={styles.table}>
        <summary>{t.onl.rankTitle}</summary>
        <div className={styles.scroll}>
          <table>
            <thead><tr><th scope="col">{t.onl.colHour}</th><th scope="col">{t.onl.colAvg}</th><th scope="col">{t.onl.colMin}</th><th scope="col">{t.onl.colMax}</th><th scope="col">{t.onl.colN}</th></tr></thead>
            <tbody>
              {ranked.map(({ h, c }) => (
                <tr key={h}><th scope="row">{hourLabel(h, minute)}</th><td><b>{round(c.avg, lang)}</b></td><td>{fmtNum(c.min, lang)}</td><td>{fmtNum(c.max, lang)}</td><td>{c.n}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </Panel>
  );
}

const Live = ({ on, children }: { on: boolean; children: ReactNode }) => <p className="visually-hidden" aria-live="polite">{on && children}</p>;

// ---- weekday × hour
function Week({ stats, mobile, dark }: { stats: OnlineStats; mobile: boolean; dark: boolean }) {
  const { lang, t } = useI18n();
  const { week, minute } = stats;
  const [numbers, setNumbers] = useState(false);
  const all = week.flat().flatMap(c => (c ? [c.avg] : []));
  const lo = Math.min(...all), hi = Math.max(...all);
  // the cell under the pointer (a finger keeps its first target, so ask the page)
  const cur = useCursor(7 * 24, e => {
    const i = document.elementFromPoint(e.clientX, e.clientY)?.closest('td')?.dataset.i;
    return i === undefined || !e.currentTarget.contains(document.elementFromPoint(e.clientX, e.clientY)) ? null : Number(i);
  }, 24);
  const [d, h] = cur.active === null ? [0, 0] : [Math.floor(cur.active / 24), cur.active % 24];
  const cell = cur.active === null ? null : week[d][h];
  const label = `${t.onl.days[d]} ${hourLabel(h, minute)}`;

  return (
    <Panel
      title={t.onl.byWeek} sub={dark ? t.onl.byWeekSubDark : t.onl.byWeekSub}
      action={<button type="button" className="chip" aria-pressed={numbers} onClick={() => setNumbers(v => !v)}>{t.onl.numbers}</button>}
    >
      <div className={styles.heatWrap} data-numbers={numbers || undefined} {...cur.props} aria-label={t.onl.byWeekAria}>
        <table className={styles.heat}>
          <tbody>
            {week.map((row, wd) => (
              <tr key={wd}>
                <th scope="row"><abbr title={t.onl.days[wd]}>{t.onl.daysShort[wd]}</abbr></th>
                {row.map((c, hour) => {
                  const f = c ? (hi > lo ? (c.avg - lo) / (hi - lo) : 0.5) : 0;
                  return (
                    <td
                      key={hour} data-i={wd * 24 + hour} data-none={!c || undefined}
                      data-on={(!numbers && cur.active === wd * 24 + hour) || undefined}
                      style={c ? { '--f': f.toFixed(3) } as CSSProperties : undefined}
                    >
                      <span>{c ? round(c.avg, lang) : '–'}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td />{Array.from({ length: 24 }, (_, hour) => (
              <th key={hour} scope="col"><span className={hour % (mobile && !numbers ? 6 : 2) ? 'visually-hidden' : undefined}>{hourLabel(hour, minute)}</span></th>
            ))}</tr>
          </tfoot>
        </table>
        {cur.active !== null && !numbers && (
          <Tip
            x={(h + 0.5) / 24} value={cell ? round(cell.avg, lang) : '–'} label={label} note={cell ? t.onl.measured(cell.n) : t.onl.noData}
            left={`calc(var(--lab) + (100% - var(--lab)) * ${(h + 0.5) / 24})`} bottom={`calc(100% - ${d} * var(--row) + 4px)`}
          />
        )}
      </div>
      <Live on={cur.byKey}>{cur.active !== null && `${label}: ${cell ? t.onl.avgPlayers(Math.round(cell.avg)) : t.onl.noData}`}</Live>
      {!numbers && <p className={styles.scale} aria-hidden="true"><span>{round(lo, lang)}</span><i /><span>{round(hi, lang)}</span> {t.onl.scale}</p>}
    </Panel>
  );
}

// ---- the whole period, hour by hour (or day by day)
function Course({ log, stats, wall, mobile }: { log: OnlineLog; stats: OnlineStats; wall: (at: number) => number; mobile: boolean }) {
  const { lang, t } = useI18n();
  const { unit, runs } = useMemo(() => timeline(log.samples, stats, wall), [log, stats, wall]);
  const points = useMemo(() => runs.flat(), [runs]);
  const from = points[0].at, to = Math.max(points.at(-1)!.at, from + HOUR);
  const ticks = axisTicks(Math.max(...points.map(p => p.value)));
  const max = ticks.at(-1)!;
  const X = (at: number) => (at - from) / (to - from);
  const cur = useCursor(points.length, e => {
    const at = from + fraction(e) * (to - from);
    let best = 0;
    points.forEach((p, i) => { if (Math.abs(p.at - at) < Math.abs(points[best].at - at)) best = i; });
    return best;
  });
  const p = cur.active === null ? null : points[cur.active];
  const read = (at: number) => (unit === 'day' ? dayLabel(at, lang, true) : `${dayLabel(at, lang, true)} ${clock(at)}`);
  const xy = (q: { at: number; value: number }) => `${(X(q.at) * 1000).toFixed(2)} ${(100 - q.value / max * 100).toFixed(2)}`;
  // a date under every n-th day, at most as many as fit
  const every = Math.ceil(stats.days.length / (mobile ? 4 : 10));
  const dates = stats.days.map(d => ({ x: X(unit === 'day' ? d.day + 12 * HOUR : d.day), text: dayLabel(d.day, lang) }))
    .filter((d, i) => i % every === 0 && d.x >= 0 && d.x <= 0.97);
  // the first hours have no midnight to mark yet: say where the line starts
  if (!dates.length || dates[0].x > 0.4) dates.unshift({ x: 0, text: `${dayLabel(from, lang)} ${clock(from)}` });

  return (
    <Panel title={t.onl.course} sub={unit === 'day' ? t.onl.courseDay : t.onl.courseHour}>
      <div className={styles.plotRow}>
        <Axis ticks={ticks} />
        <div className={styles.plotCol}>
          <div className={styles.plot} {...cur.props} aria-label={t.onl.courseAria}>
            <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
              {runs.filter(r => r.length > 1).map(r => (
                <g key={r[0].at}>
                  <path className={styles.wash} d={`M${(X(r[0].at) * 1000).toFixed(2)} 100L${r.map(xy).join('L')}L${(X(r.at(-1)!.at) * 1000).toFixed(2)} 100Z`} />
                  <path className={styles.line} d={`M${r.map(xy).join('L')}`} vectorEffect="non-scaling-stroke" />
                </g>
              ))}
            </svg>
            {runs.filter(r => r.length === 1).map(([q]) => <i key={q.at} className={styles.dot} style={{ left: `${X(q.at) * 100}%`, bottom: `${q.value / max * 100}%` }} />)}
            {p && (
              <>
                <i className={styles.cross} style={{ left: `${X(p.at) * 100}%` }} />
                <i className={styles.dot} style={{ left: `${X(p.at) * 100}%`, bottom: `${p.value / max * 100}%` }} />
                <Tip x={X(p.at)} value={round(p.value, lang)} label={read(p.at)} bottom={`calc(${p.value / max * 100}% + 12px)`} />
              </>
            )}
          </div>
          <div className={styles.dates} aria-hidden="true">
            {dates.map(d => <span key={d.x} style={{ left: `${d.x * 100}%` }}>{d.text}</span>)}
          </div>
        </div>
      </div>
      <Live on={cur.byKey}>{p && `${read(p.at)}: ${t.onl.players(Math.round(p.value))}`}</Live>
      <details className={styles.table}>
        <summary>{t.onl.daysTitle}</summary>
        <div className={styles.scroll}>
          <table>
            <thead><tr><th scope="col">{t.onl.colDay}</th><th scope="col">{t.onl.colAvg}</th><th scope="col">{t.onl.colMin}</th><th scope="col">{t.onl.colMax}</th><th scope="col">{t.onl.colN}</th></tr></thead>
            <tbody>
              {[...stats.days].reverse().map(x => (
                <tr key={x.day}>
                  <th scope="row">{dayLabel(x.day, lang, true)}</th><td><b>{round(x.avg, lang)}</b></td>
                  <td>{fmtNum(x.min, lang)} <small>{clock(x.minAt)}</small></td><td>{fmtNum(x.max, lang)} <small>{clock(x.maxAt)}</small></td><td>{x.n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </Panel>
  );
}
