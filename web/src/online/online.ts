// Hráči online tab (admin only): when is the server quiet? Pure maths over the hourly counts our Worker keeps.
// Hours and weekdays are those of the zone picked in the masthead, each sample with the offset it had then (summer time).
import { prefOffset, toHHMM, type ZonePref } from '../time/zone';

/** [full hour in epoch ms, players online]. */
export type Sample = [number, number];
/** Answer of GET /admin/online. */
export type OnlineLog = {
  samples: Sample[];
  /** Hours the bot could not read. */
  failed: number;
  last: { at: number; players: number | null; error: string | null } | null;
};

export const HOUR = 3600e3;
const DAY = 24 * HOUR;
/** Periods offered above the charts, in days; 0 = everything. */
export const RANGES = [7, 30, 90, 0] as const;
export type Range = typeof RANGES[number];
export const DEFAULT_RANGE: Range = 30;
export const parseRange = (v: string | null): Range =>
  (v === null ? DEFAULT_RANGE : RANGES.find(r => String(r) === v) ?? DEFAULT_RANGE);
/** What the API is asked for (its MAX_DAYS). */
export const rangeDays = (r: Range) => r || 3660;

const isLast = (v: unknown): v is OnlineLog['last'] => {
  const l = v as NonNullable<OnlineLog['last']> | null;
  return l === null || (!!l && Number.isFinite(l.at) && (l.players === null || Number.isFinite(l.players)));
};
export const isOnlineLog = (v: unknown): v is OnlineLog => {
  const d = v as OnlineLog | null;
  return !!d && typeof d === 'object' && Number.isFinite(d.failed) && isLast(d.last) && Array.isArray(d.samples)
    && d.samples.every(s => Array.isArray(s) && s.length === 2 && s.every(Number.isFinite));
};

/**
 * Epoch ms → the same moment as wall-clock ms: read it with getUTC*. A zone's offset is looked up twice per UTC day
 * (Intl is slow, a year has 8 760 samples) and by the hour only on the days it changes.
 */
export function wallClock(zone: ZonePref): (at: number) => number {
  const midnight = new Map<number, number>();
  const offsetAt = (day: number) => {
    let o = midnight.get(day);
    if (o === undefined) midnight.set(day, o = prefOffset(zone, day * DAY));
    return o;
  };
  return at => {
    const day = Math.floor(at / DAY);
    const a = offsetAt(day), b = offsetAt(day + 1);
    return at + (a === b ? a : prefOffset(zone, at)) * 60e3;
  };
}

export type Cell = { avg: number; min: number; max: number; n: number };

function cellOf(values: number[]): Cell | null {
  if (!values.length) return null;
  return { avg: values.reduce((s, v) => s + v, 0) / values.length, min: Math.min(...values), max: Math.max(...values), n: values.length };
}
/** Monday = 0. */
const weekday = (wall: number) => (new Date(wall).getUTCDay() + 6) % 7;

export type Span = { from: number; to: number; avg: number };
export type DayRow = { day: number; avg: number; n: number; min: number; minAt: number; max: number; maxAt: number };
export type Point = { at: number; value: number };

export type OnlineStats = {
  /** Samples used, and the ones left out because nobody was online (the server was down). */
  used: number;
  zeros: number;
  /** Calendar days with at least one sample. */
  days: DayRow[];
  /** Average by hour of the day; null = no sample at that hour. */
  hours: (Cell | null)[];
  /** [Monday…Sunday][hour]. */
  week: (Cell | null)[][];
  /** Minutes past the hour the samples fall on: 0, or 30 / 45 in half-hour zones. */
  minute: number;
  /** The quietest and the busiest WINDOW hours in a row; null until every hour of the day has a sample. */
  quiet: Span | null;
  busy: Span | null;
  /** Average of each weekday; null until all seven are covered. */
  weekdays: number[] | null;
};

/** "Quiet hours" are this many measurements in a row: one hour alone would be mostly chance. */
export const WINDOW = 3;
/** Hours a weekday needs before it is compared with the others. */
const DAY_COVER = 20;

/** The WINDOW hours in a row (over midnight too) with the lowest or highest average. */
export function bestWindow(hours: readonly (Cell | null)[], which: 'min' | 'max'): Span | null {
  if (hours.length !== 24 || hours.some(h => !h)) return null;
  let best: Span | null = null;
  for (let from = 0; from < 24; from++) {
    let sum = 0;
    for (let i = 0; i < WINDOW; i++) sum += hours[(from + i) % 24]!.avg;
    const avg = sum / WINDOW;
    if (!best || (which === 'min' ? avg < best.avg : avg > best.avg)) best = { from, to: (from + WINDOW - 1) % 24, avg };
  }
  return best;
}
export const inSpan = (h: number, s: Span | null) => !!s && (h - s.from + 24) % 24 <= (s.to - s.from + 24) % 24;

export function onlineStats(samples: readonly Sample[], wall: (at: number) => number): OnlineStats {
  const byHour: number[][] = Array.from({ length: 24 }, () => []);
  const byWeek: number[][][] = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => []));
  const byDay = new Map<number, Point[]>();
  let used = 0;
  for (const [at, value] of samples) {
    // nobody at all = the game was down, not a quiet hour
    if (value <= 0) continue;
    used++;
    const w = wall(at), h = new Date(w).getUTCHours(), day = Math.floor(w / DAY) * DAY;
    byHour[h].push(value);
    byWeek[weekday(w)][h].push(value);
    const list = byDay.get(day);
    if (list) list.push({ at: w, value });
    else byDay.set(day, [{ at: w, value }]);
  }
  const hours = byHour.map(cellOf);
  const week = byWeek.map(d => d.map(cellOf));
  const covered = week.map(d => d.filter(c => c !== null));
  const days = [...byDay].sort((a, b) => a[0] - b[0]).map(([day, list]): DayRow => {
    const lo = list.reduce((a, b) => (b.value < a.value ? b : a)), hi = list.reduce((a, b) => (b.value > a.value ? b : a));
    return { day, avg: list.reduce((s, p) => s + p.value, 0) / list.length, n: list.length, min: lo.value, minAt: lo.at, max: hi.value, maxAt: hi.at };
  });
  const last = samples.at(-1);
  return {
    used, zeros: samples.length - used, days, hours, week,
    minute: last ? new Date(wall(last[0])).getUTCMinutes() : 0,
    quiet: bestWindow(hours, 'min'), busy: bestWindow(hours, 'max'),
    weekdays: covered.every(d => d.length >= DAY_COVER) ? covered.map(d => d.reduce((s, c) => s + c.avg, 0) / d.length) : null,
  };
}

/** Longer periods than this show one point a day: thousands of hourly points would be a solid block. */
export const HOURLY_DAYS = 31;

/** The curve over time, cut into pieces where measurements are missing (a line across a gap would be made up). */
export function timeline(samples: readonly Sample[], stats: OnlineStats, wall: (at: number) => number): { unit: 'hour' | 'day'; runs: Point[][] } {
  const span = stats.days.length ? (stats.days.at(-1)!.day - stats.days[0].day) / DAY + 1 : 0;
  const unit = span > HOURLY_DAYS + 1 ? 'day' : 'hour';
  const points: Point[] = unit === 'day' ? stats.days.map(d => ({ at: d.day + DAY / 2, value: d.avg }))
    : samples.filter(s => s[1] > 0).map(([at, value]) => ({ at: wall(at), value }));
  const step = unit === 'day' ? DAY : HOUR;
  const runs: Point[][] = [];
  for (const p of points) {
    const run = runs.at(-1);
    // clocks going forward skip an hour, that is no gap
    if (run && p.at - run.at(-1)!.at <= 2 * step) run.push(p);
    else runs.push([p]);
  }
  return { unit, runs };
}

/** Round axis from 0: about four steps of 1, 2, 2.5 or 5 × 10ⁿ. */
export function axisTicks(max: number): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / 4, pow = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, ([1, 2, 2.5, 5, 10].find(k => k * pow >= raw) ?? 10) * pow);
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

/** Hour of the day as the samples have it: "4:00", "4:30" in half-hour zones. */
export const hourLabel = (h: number, minute = 0) => toHHMM(h * 60 + minute).replace(/^0/, '');
