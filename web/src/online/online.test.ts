import { describe, expect, it } from 'vitest';
import { zoneOffset } from '../time/zone';
import {
  axisTicks, bestWindow, HOUR, hourLabel, inSpan, isOnlineLog, onlineStats, parseRange, timeline, wallClock, type Cell, type Sample,
} from './online';

const DAY = 24 * HOUR;
const T0 = Date.parse('2026-12-07T00:00:00Z');   // a Monday
const UTC = wallClock('UTC');
/** `days` full days of hourly samples from `from`. */
const series = (from: number, days: number, value: (hourUtc: number, day: number) => number): Sample[] =>
  Array.from({ length: days * 24 }, (_, i) => [from + i * HOUR, value(i % 24, Math.floor(i / 24))]);
/** Quietest at 3:00 UTC, busiest at 19:00 UTC. */
const curve = (h: number) => Math.round(400 - 200 * Math.cos(((h - 3) / 24) * 2 * Math.PI) + (h > 15 ? 60 : 0));

describe('wallClock', () => {
  it('gives every hour the offset it really had, both clock changes included', () => {
    for (const zone of ['Europe/Prague', 'America/New_York', 'Australia/Lord_Howe', 'UTC+05:30']) {
      const wall = wallClock(zone);
      for (const from of ['2026-03-27T00:00:00Z', '2026-10-23T00:00:00Z', '2026-04-03T00:00:00Z', '2026-10-30T00:00:00Z']) {
        for (let i = 0; i < 96; i++) {
          const at = Date.parse(from) + i * HOUR;
          const want = zone === 'UTC+05:30' ? 330 : zoneOffset(zone, at);
          expect((wall(at) - at) / 60e3, `${zone} ${new Date(at).toISOString()}`).toBe(want);
        }
      }
    }
  });
});

describe('onlineStats', () => {
  it('averages by hour and finds the quiet and busy hours', () => {
    const s = onlineStats(series(T0, 14, (h, d) => curve(h) + (d % 2 ? 10 : -10)), UTC);
    expect(s.used).toBe(14 * 24);
    expect(s.days).toHaveLength(14);
    expect(s.hours[3]).toEqual({ avg: 200, min: 190, max: 210, n: 14 });
    expect(s.quiet).toMatchObject({ from: 2, to: 4 });
    expect(s.busy).toMatchObject({ from: 16, to: 18 });
    expect([1, 2, 4, 5].map(h => inSpan(h, s.quiet))).toEqual([false, true, true, false]);
  });

  it('moves the hours to the picked zone', () => {
    const samples = series(T0, 7, curve);
    expect(onlineStats(samples, wallClock('Europe/Prague')).quiet).toMatchObject({ from: 3, to: 5 });
    const india = onlineStats(samples, wallClock('UTC+05:30'));
    expect(india.minute).toBe(30);
    expect(india.quiet).toMatchObject({ from: 7, to: 9 });
    expect(hourLabel(india.quiet!.from, india.minute)).toBe('7:30');
  });

  it('a window can go over midnight', () => {
    const cells = Array.from({ length: 24 }, (_, h): Cell => ({ avg: [23, 0, 1].includes(h) ? 50 : 300, min: 0, max: 0, n: 1 }));
    const w = bestWindow(cells, 'min');
    expect(w).toEqual({ from: 23, to: 1, avg: 50 });
    expect([22, 23, 0, 1, 2].map(h => inSpan(h, w))).toEqual([false, true, true, true, false]);
  });

  it('leaves out hours when nobody was online: the server was down', () => {
    const samples = series(T0, 3, (h, d) => (d === 1 && h === 20 ? 0 : curve(h)));
    const s = onlineStats(samples, UTC);
    expect(s.zeros).toBe(1);
    expect(s.hours[20]).toMatchObject({ n: 2, min: curve(20) });
    expect(s.days[1].min).toBe(curve(3));
  });

  it('claims nothing before the data covers it', () => {
    expect(onlineStats([], UTC)).toMatchObject({ used: 0, days: [], quiet: null, busy: null, weekdays: null });
    const part = onlineStats(series(T0, 1, curve).slice(0, 23), UTC);
    expect(part.quiet).toBeNull();
    expect(part.hours[23]).toBeNull();
    expect(onlineStats(series(T0, 1, curve), UTC).quiet).not.toBeNull();
    // six days: Sunday is missing
    expect(onlineStats(series(T0, 6, curve), UTC).weekdays).toBeNull();
  });

  it('compares weekdays, Monday first', () => {
    const s = onlineStats(series(T0, 14, (h, d) => curve(h) + (d % 7) * 10), UTC);
    expect(s.weekdays!.map(v => Math.round(v - s.weekdays![0]))).toEqual([0, 10, 20, 30, 40, 50, 60]);
    expect(s.week[2][3]).toMatchObject({ avg: 220, n: 2 });
  });

  it('keeps the lowest and highest hour of each day', () => {
    const s = onlineStats(series(T0, 1, curve), UTC);
    expect(s.days[0]).toMatchObject({ day: T0, n: 24, min: 200, minAt: T0 + 3 * HOUR });
  });
});

describe('timeline', () => {
  it('is cut where measurements are missing', () => {
    const samples = series(T0, 2, curve).filter((_, i) => i < 10 || i > 14);
    const t = timeline(samples, onlineStats(samples, UTC), UTC);
    expect(t.unit).toBe('hour');
    expect(t.runs.map(r => r.length)).toEqual([10, 33]);
  });

  it('30 days stay hourly in any zone, longer periods have one point a day', () => {
    for (const zone of ['UTC', 'Europe/Prague', 'UTC-07:00']) {
      const wall = wallClock(zone);
      const month = series(T0 + 13 * HOUR, 30, curve);
      expect(timeline(month, onlineStats(month, wall), wall).unit, zone).toBe('hour');
    }
    const long = series(T0, 90, curve);
    const t = timeline(long, onlineStats(long, UTC), UTC);
    expect(t.unit).toBe('day');
    expect(t.runs.map(r => r.length)).toEqual([90]);
    expect(t.runs[0][1].at - t.runs[0][0].at).toBe(DAY);
  });
});

describe('small things', () => {
  it('axis ticks are round, start at 0 and reach the maximum', () => {
    expect(axisTicks(612)).toEqual([0, 200, 400, 600, 800]);
    expect(axisTicks(870)).toEqual([0, 250, 500, 750, 1000]);
    expect(axisTicks(3)).toEqual([0, 1, 2, 3]);
    for (const m of [1, 7, 44, 99, 101, 560, 1234, 9999]) expect(axisTicks(m).at(-1)).toBeGreaterThanOrEqual(m);
  });
  it('range comes from the link only when it is one we offer', () => {
    expect([null, '7', '0', '90', 'x', '', '31'].map(parseRange)).toEqual([30, 7, 0, 90, 30, 30, 30]);
  });
  it('checks the API answer', () => {
    expect(isOnlineLog({ samples: [[T0, 5]], failed: 0, last: { at: T0, players: 5, error: null } })).toBe(true);
    expect(isOnlineLog({ samples: [], failed: 0, last: null })).toBe(true);
    for (const bad of [null, {}, { samples: [[1]], failed: 0, last: null }, { samples: [['a', 1]], failed: 0, last: null }, { samples: [], failed: 0 }]) {
      expect(isOnlineLog(bad)).toBe(false);
    }
  });
});
