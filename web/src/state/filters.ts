// Filter state, its URL form (shareable links) and how it applies to the fish list.
import { AREAS } from '../data';
import { isUnlockArea, isZonedArea, locksIn, ZONES, type Fish, type Schedule, type Zone } from '../data/types';
import { BAITS, SPOTS, type Bait, type Spot } from '../i18n/dictionaries';
import type { FishProgress, Progress } from '../progress/schema';
import { matches, type SearchIndex } from './search';

export type Status = 'all' | 'uncaught' | 'caught' | 'noglow';
export type Bred = '' | 'yes' | 'no';
export type View = 'grid' | 'progress';
/**
 * How picked zones of Palm Island / Moray turnaj combine: `any` = fish biting in at least one of them,
 * `all` = in every one of them (the overlap), `only` = in none outside them ("Jen tady").
 */
export type ZoneMode = 'any' | 'all' | 'only';
export const ZONE_MODES: readonly ZoneMode[] = ['any', 'all', 'only'];
/** List order, not a filter: "Zrušit vše" keeps it. `rarity` = 1★ → 5★, rarer (×n) later within a star count, then by name. */
export type Sort = 'rarity' | 'name';

export const parseSort = (params: URLSearchParams): Sort => (params.get('sort') === 'name' ? 'name' : 'rarity');
/** Default order stays out of the URL. */
export const serializeSort = (s: Sort) => (s === 'name' ? 'name' : null);

const collators = new Map<string, Intl.Collator>();
const collator = (lang: string) => {
  let c = collators.get(lang);
  if (!c) collators.set(lang, (c = new Intl.Collator(lang, { sensitivity: 'base', numeric: true })));
  return c;
};

/** New array; names compare in the page language (Czech alphabet for cs: "ch" after "h"). */
export function sortFish(fish: readonly Fish[], sort: Sort, lang: 'cs' | 'en'): Fish[] {
  const c = collator(lang);
  const byName = (a: Fish, b: Fish) => c.compare(a.names[lang], b.names[lang]);
  return [...fish].sort(sort === 'rarity' ? (a, b) => a.rarity - b.rarity || (a.rarer ?? 1) - (b.rarer ?? 1) || byName(a, b) : byName);
}

export type Filters = {
  q: string;
  area: string;                 // '' = all areas
  spot: string;                 // '' = any, else '<area>:<Spot>' (a spot belongs to one area); never a zone
  zones: ReadonlySet<Zone>;     // zoned area only (Palm Island, Moray turnaj): empty = the whole area
  zoneMode: ZoneMode;           // how the picked zones combine
  rarity: ReadonlySet<number>;  // empty = any
  bait: ReadonlySet<Bait>;      // empty = any; otherwise fish takes at least one
  status: Status;
  bred: Bred;                   // only applies while area = backyard; kept when the area changes (remembered in prefs)
  unlocked: Bred;               // "Odemčeno: mám / nemám", only applies in UNLOCK_AREAS; kept like `bred`
  breeder: number | null;       // Chovatelé entry no.: only that player's backyard fish (area = backyard)
  hour: number | null;          // 0–23: catchable during that hour
  month: number | null;         // 1–12: in season during that month
  sizeMin: number | null;       // cm; fish can reach at least this
  sizeMax: number | null;       // cm; fish can stay at or under this
};

export const EMPTY_FILTERS: Filters = {
  q: '', area: '', spot: '', zones: new Set(), zoneMode: 'any', rarity: new Set(), bait: new Set(), status: 'all', bred: '', unlocked: '', breeder: null, hour: null, month: null, sizeMin: null, sizeMax: null,
};

const STATUSES: Status[] = ['all', 'uncaught', 'caught', 'noglow'];
export const SIZE_LIMIT = 99999;
const int = (s: string | null, min: number, max: number) => {
  if (s === null || !/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n >= min && n <= max ? n : null;
};

/** Reads filters from the query string; unknown values are ignored, never guessed. */
export function parseFilters(params: URLSearchParams, areaIds: ReadonlySet<string>): Filters {
  const area = params.get('area') ?? '';
  const status = params.get('status') as Status;
  const bred = params.get('bred');
  const unl = params.get('unl');
  const parsed = parseSpot(params.get('spot'), areaIds);
  const spot = parsed && (!areaIds.has(area) || parsed.area === area) ? parsed : null;
  // a zone used to be a spot ('palm-island:Zone B', "Jen odsud" = only=1): old links still work
  const oldZone = spot && isZonedArea(spot.area) ? zoneOf(spot.spot) : null;
  const zoned = oldZone ? spot!.area : areaIds.has(area) && isZonedArea(area) ? area : '';
  const zones = new Set<Zone>(oldZone ? [oldZone] : zoned ? (params.get('zone') ?? '').split(',').filter(isZone) : []);
  const zmode = params.get('zmode');
  return {
    q: params.get('q') ?? '',
    area: zoned || (areaIds.has(area) ? area : ''),
    spot: spot && !oldZone ? `${spot.area}:${spot.spot}` : '',
    zones,
    zoneMode: !zones.size ? 'any' : oldZone ? (params.get('only') === '1' ? 'only' : 'any') : zmode === 'all' || zmode === 'only' ? zmode : 'any',
    rarity: new Set((params.get('rarity') ?? '').split(',').map(r => int(r, 1, 5)).filter((r): r is number => r !== null)),
    bait: new Set((params.get('bait') ?? '').split(',').filter((b): b is Bait => b in BAITS)),
    status: STATUSES.includes(status) ? status : 'all',
    bred: bred === 'yes' || bred === 'no' ? bred : '',
    unlocked: unl === 'yes' || unl === 'no' ? unl : '',
    breeder: area === 'backyard' ? int(params.get('breeder'), 1, 999999999) : null,
    hour: int(params.get('hour'), 0, 23),
    month: int(params.get('month'), 1, 12),
    sizeMin: int(params.get('sizemin'), 0, SIZE_LIMIT),
    sizeMax: int(params.get('sizemax'), 0, SIZE_LIMIT),
  };
}

/** Query-string values for writeParams(); empty filters remove their key. */
export function serializeFilters(f: Filters): Record<string, string | null> {
  return {
    q: f.q.trim() || null,
    area: f.area || null,
    spot: f.spot || null,
    zone: isZonedArea(f.area) && f.zones.size ? ZONES.filter(z => f.zones.has(z)).join(',') : null,
    zmode: isZonedArea(f.area) && f.zones.size && f.zoneMode !== 'any' ? f.zoneMode : null,
    only: null,                 // old "Jen odsud" key, read by parseFilters only
    rarity: f.rarity.size ? [...f.rarity].sort().join(',') : null,
    bait: f.bait.size ? [...f.bait].join(',') : null,
    status: f.status === 'all' ? null : f.status,
    bred: f.area === 'backyard' && f.bred ? f.bred : null,
    unl: isUnlockArea(f.area) && f.unlocked ? f.unlocked : null,
    breeder: f.area === 'backyard' && f.breeder !== null ? String(f.breeder) : null,
    hour: f.hour === null ? null : String(f.hour),
    month: f.month === null ? null : String(f.month),
    sizemin: f.sizeMin === null ? null : String(f.sizeMin),
    sizemax: f.sizeMax === null ? null : String(f.sizeMax),
  };
}

/** '<area>:<Spot>' → parts. Spots are only those listed in the data (area_spots). */
export const splitSpot = (v: string) => {
  const i = v.indexOf(':');
  return { area: v.slice(0, i), spot: v.slice(i + 1) as Spot };
};
function parseSpot(v: string | null, areaIds: ReadonlySet<string>) {
  if (!v || !v.includes(':')) return null;
  const s = splitSpot(v);
  return areaIds.has(s.area) && s.spot in SPOTS ? s : null;
}

const isZone = (v: string): v is Zone => (ZONES as readonly string[]).includes(v);
/** 'Zone B' → 'B', any other spot → null. */
export const zoneOf = (spot: string): Zone | null => {
  const z = spot.startsWith('Zone ') ? spot.slice(5) : '';
  return isZone(z) ? z : null;
};

/**
 * Picking an area (or "all") clears the spot and zones; picking '<area>:<Spot>' sets both, '<area>:Zone B' that one zone.
 * With `toggle` (zone map, index) a zone of the area already picked is added to / taken from the picked ones instead.
 * "Za domem" and "Odemčeno: mám / nemám" stay as they are: they are remembered, and apply only where they belong.
 */
export function locationPatch(value: string, current?: Pick<Filters, 'area' | 'zones' | 'zoneMode'>, toggle = false): Partial<Filters> {
  if (!value.includes(':')) return { area: value, spot: '', zones: new Set(), breeder: null };
  const { area, spot } = splitSpot(value);
  const zone = isZonedArea(area) ? zoneOf(spot) : null;
  if (!zone) return { area, spot: value, zones: new Set(), breeder: null };
  if (!toggle || !current || current.area !== area) return { area, spot: '', zones: new Set([zone]), breeder: null };
  const zones = new Set(current.zones);
  if (zones.has(zone)) zones.delete(zone); else zones.add(zone);
  // "ve všech" needs two zones; with fewer it would equal "v kterékoli"
  return { area, spot: '', zones, ...(zones.size < 2 && current.zoneMode === 'all' ? { zoneMode: 'any' as const } : {}) };
}

/** Areas without open water (Palm Island, Club): picking one shows every fish of all its spots. */
const HEADING_AREAS: ReadonlySet<string> = new Set(AREAS.filter(a => !a.open).map(a => a.id));

/**
 * Does fish `x` count for area `area` (without a spot selected)? Fish with a spot there bite only at
 * the spot, so they are left out, except in areas that are nothing but spots.
 */
export const inArea = (x: Fish, area: string) =>
  x.areas.includes(area) && (HEADING_AREAS.has(area) || !x.spots[area]?.length);

/** Fish zones in its zoned area (all eight when the source lists none). */
const zonesOf = (x: Fish): readonly Zone[] => x.zones ?? ZONES;

/** Does the fish fit the picked zones (non-empty) in this mode? Other areas don't matter. */
export function zoneMatches(x: Fish, zones: ReadonlySet<Zone>, mode: ZoneMode): boolean {
  const own = zonesOf(x);
  if (mode === 'all') return [...zones].every(z => own.includes(z));
  if (mode === 'only') return own.every(z => zones.has(z));
  return own.some(z => zones.has(z));
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

/** Known to bite at some minute of hour `h`? `'always'` yes, `null` (unknown) no. */
export function bitesAtHour(time: Schedule, h: number): boolean {
  if (time === 'always') return true;
  if (time === null) return false;
  const start = h * 60, end = start + 59;
  return time.some(w => {
    const a = minutes(w.from);
    const b = w.to === '00:00' ? 24 * 60 : minutes(w.to);  // "until midnight"
    const inside = (m: number) => (a < b ? m >= a && m < b : m >= a || m < b);
    return inside(start) || inside(end) || (a > start && a <= end);
  });
}

const ord = (mmdd: string) => Number(mmdd.slice(0, 2)) * 100 + Number(mmdd.slice(3));

/** In season during some day of month `m`? `'always'` yes, `null` (unknown) no. */
export function inSeasonMonth(season: Schedule, m: number): boolean {
  if (season === 'always') return true;
  if (season === null) return false;
  const first = m * 100 + 1, last = m * 100 + 31;
  return season.some(w => {
    const a = ord(w.from), b = ord(w.to);
    return a <= b ? a <= last && b >= first : a <= last || b >= first; // wraps over New Year
  });
}

const NONE: FishProgress = { caught: false, caughtGlowing: false };

/** Filter groups that show counts; a facet's counts ignore its own selection. */
type FacetKey = 'location' | 'rarity' | 'bait' | 'status';

/** Fish of the picked breeder; null = not known yet (register still loading), no narrowing. */
export type BreederFish = ReadonlySet<string> | null;

function predicate(f: Filters, progress: Progress, index: SearchIndex, skip?: FacetKey, breederFish: BreederFish = null) {
  const spot = f.spot ? splitSpot(f.spot) : null;
  return (x: Fish) => {
    const s = progress.fish[x.id] ?? NONE;
    if (skip !== 'location') {
      if (spot ? !x.spots[spot.area]?.includes(spot.spot) : f.area && !inArea(x, f.area)) return false;
      if (!spot && isZonedArea(f.area) && f.zones.size && !zoneMatches(x, f.zones, f.zoneMode)) return false;
      if (f.area === 'backyard' && f.bred === 'yes' && !s.bred) return false;
      if (f.area === 'backyard' && f.bred === 'no' && s.bred) return false;
      // "mám" = can catch it here (locked and unlocked, or not locked at all: most Palm Island fish), "nemám" = still locked
      if (isUnlockArea(f.area) && f.unlocked === 'yes' && locksIn(x, f.area) && !s.unlocked) return false;
      if (isUnlockArea(f.area) && f.unlocked === 'no' && (!locksIn(x, f.area) || s.unlocked)) return false;
      if (f.area === 'backyard' && f.breeder !== null && breederFish && !breederFish.has(x.id)) return false;
    }
    if (skip !== 'rarity' && f.rarity.size && !f.rarity.has(x.rarity)) return false;
    if (skip !== 'bait' && f.bait.size && !x.bait.some(b => f.bait.has(b))) return false;
    if (skip !== 'status' && !statusMatches(f.status, s)) return false;
    if (f.hour !== null && !bitesAtHour(x.time, f.hour)) return false;
    if (f.month !== null && !inSeasonMonth(x.season, f.month)) return false;
    if (!sizeMatches(x, f.sizeMin, f.sizeMax)) return false;
    return matches(index, x.id, f.q);
  };
}

/** Can the fish's catch length fall inside the asked range? Unknown size never matches an active filter. */
function sizeMatches(x: Fish, min: number | null, max: number | null) {
  if (min === null && max === null) return true;
  if (min !== null && max !== null && min > max) return false;
  return !!x.size && (min === null || x.size.max >= min) && (max === null || x.size.min <= max);
}

const statusMatches = (status: Status, s: FishProgress) =>
  status === 'caught' ? s.caught : status === 'uncaught' ? !s.caught : status === 'noglow' ? !s.caughtGlowing : true;

export function applyFilters(fish: readonly Fish[], f: Filters, progress: Progress, index: SearchIndex, breederFish: BreederFish = null): Fish[] {
  return fish.filter(predicate(f, progress, index, undefined, breederFish));
}

/** `locked` = fish needing the "Odemčeno" mark there, `unlocked` = of those marked. */
export type Tally = { total: number; caught: number; glow: number; bred: number; locked: number; unlocked: number };
export const tally = (): Tally => ({ total: 0, caught: 0, glow: 0, bred: 0, locked: 0, unlocked: 0 });

export type Facets = {
  /** Fish matching every filter except area / spot ("Všechny oblasti"). */
  all: Tally;
  /** Per area, as picking it would show (Palm Island, Club: every fish once, all spots included). */
  areas: Map<string, Tally>;
  /** Keyed '<area>:<Spot>'. */
  spots: Map<string, Tally>;
  /** Fish of the picked zones per zone mode (0 each without picked zones). */
  zoneModes: Record<ZoneMode, number>;
  rarity: Map<number, number>;
  bait: Map<Bait, number>;
  status: Record<Status, number>;
};

/**
 * Counts shown next to each filter option: how many fish that option would
 * give together with all the *other* active filters (its own group ignored).
 */
export function facets(fish: readonly Fish[], f: Filters, progress: Progress, index: SearchIndex, breederFish: BreederFish = null): Facets {
  const out: Facets = { all: tally(), areas: new Map(), spots: new Map(), zoneModes: { any: 0, all: 0, only: 0 }, rarity: new Map(), bait: new Map(), status: { all: 0, uncaught: 0, caught: 0, noglow: 0 } };
  const count = (t: Tally, s: FishProgress, locked: boolean) => {
    t.total++;
    if (s.caught) t.caught++;
    if (s.caughtGlowing) t.glow++;
    if (s.bred) t.bred++;
    if (locked) { t.locked++; if (s.unlocked) t.unlocked++; }
  };
  const add = (map: Map<string, Tally>, key: string, s: FishProgress, locked: boolean) => {
    let t = map.get(key);
    if (!t) map.set(key, (t = tally()));
    count(t, s, locked);
  };
  const zoned = !f.spot && isZonedArea(f.area) && f.zones.size ? f.area : null;
  const loc = predicate(f, progress, index, 'location'), rar = predicate(f, progress, index, 'rarity', breederFish);
  const bai = predicate(f, progress, index, 'bait', breederFish), sta = predicate(f, progress, index, 'status', breederFish);
  for (const x of fish) {
    const s = progress.fish[x.id] ?? NONE;
    if (loc(x)) {
      count(out.all, s, x.areas.some(a => locksIn(x, a)));
      for (const a of x.areas) if (inArea(x, a)) add(out.areas, a, s, locksIn(x, a));
      for (const [a, list] of Object.entries(x.spots)) for (const sp of list) add(out.spots, `${a}:${sp}`, s, locksIn(x, a));
      if (zoned && x.areas.includes(zoned)) for (const m of ZONE_MODES) if (zoneMatches(x, f.zones, m)) out.zoneModes[m]++;
    }
    if (rar(x)) out.rarity.set(x.rarity, (out.rarity.get(x.rarity) ?? 0) + 1);
    if (bai(x)) for (const b of x.bait) out.bait.set(b, (out.bait.get(b) ?? 0) + 1);
    if (sta(x)) for (const st of STATUSES) if (statusMatches(st, s)) out.status[st]++;
  }
  return out;
}

/** Number of active filters, search excluded (shown on the mobile "Filtry (n)" button). */
export const activeFilterCount = (f: Filters) =>
  (f.area ? 1 : 0) + (f.spot ? 1 : 0) + zoneFilterCount(f) + f.rarity.size + f.bait.size + (f.status !== 'all' ? 1 : 0) +
  (f.area === 'backyard' && f.bred ? 1 : 0) + (f.area === 'backyard' && f.breeder !== null ? 1 : 0) + (isUnlockArea(f.area) && f.unlocked ? 1 : 0) + (f.hour !== null ? 1 : 0) + (f.month !== null ? 1 : 0) +
  (f.sizeMin !== null || f.sizeMax !== null ? 1 : 0);

/** Picked zones count as one filter, a mode other than "any" as another. */
export const zoneFilterCount = (f: Pick<Filters, 'area' | 'zones' | 'zoneMode'>) =>
  isZonedArea(f.area) && f.zones.size ? 1 + (f.zoneMode !== 'any' ? 1 : 0) : 0;
