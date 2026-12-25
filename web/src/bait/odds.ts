// Which bait gives a fish the best chance, per place. fishao.net only lists the baits a fish takes, no chances,
// so this is an ESTIMATE with the fishao-tracker.cz formula, the same one as "Kam dnes na ryby" (market/profit.ts):
//
//   chance per cast = STAR_WEIGHT[stars] × factor / max(1, Σ factors of the fish with the same stars biting in
//                     that water on that bait)
//
// The star weight is the same for every bait of one fish, so the ORDER of its baits comes from fishao.net data alone
// (who else with those stars takes the bait there); only the percentages depend on the tracker's weights.
// - Only fish in season count. A fish out of season is counted on the first day of its next season.
// - All fish count as unlocked / bred; time of day, rods and potions are not counted.
// - Rows are where the journal says the fish bites: its spots, or the open water of the area.
import { ZONES, isZonedArea, type Area, type Fish, type Zone } from '../data/types';
import type { Bait, Spot } from '../i18n/dictionaries';
import { inSeasonOn, mmdd } from '../current/current';
import { chances, waterFish } from '../market/profit';

export type BaitChance = { bait: Bait; chance: number };
/** One place; `spots` = null is open water, zones with the very same chances share a row. `odds`: best first. */
export type PlaceOdds = { area: string; spots: Spot[] | null; odds: BaitChance[] };
export type FishOdds = {
  /** Best place first. */
  places: PlaceOdds[];
  /** The fish is out of season: the chances are for this day ("MM-DD"), when it comes back. */
  from: string | null;
};
export type BestBait = { baits: Bait[]; chance: number; area: string; spots: Spot[] | null };
/** The part of the journal filters that says where I am. */
export type Place = { area: string; spot: string; zones: ReadonlySet<Zone> };

const DAY_MS = 86_400_000;
const same = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(a, b);

/** The day the odds are for: today, or the first day of the next season. */
export function oddsDay(f: Pick<Fish, 'season'>, now: number): string {
  for (let n = 0; n < 366; n++) {
    const day = mmdd(now + n * DAY_MS);
    if (inSeasonOn(f.season, day)) return day;
  }
  return mmdd(now);
}

export function baitOdds(fish: readonly Fish[], areas: readonly Area[], now: number): Map<string, FishOdds> {
  const areaById = new Map(areas.map(a => [a.id, a]));
  const pools = new Map<string, Fish[]>();
  // chance of every fish in one water on one bait that day
  const waters = new Map<string, Map<string, number>>();
  const water = (area: Area, spot: Spot | null, bait: Bait, day: string) => {
    const key = `${day}|${area.id}|${spot ?? ''}|${bait}`;
    let w = waters.get(key);
    if (!w) {
      let pool = pools.get(day);
      if (!pool) pools.set(day, (pool = fish.filter(f => inSeasonOn(f.season, day))));
      const biting = waterFish(pool, area, spot).filter(f => f.bait.includes(bait));
      const c = chances(biting);
      waters.set(key, (w = new Map(biting.map((f, i) => [f.id, c[i]]))));
    }
    return w;
  };

  const today = mmdd(now);
  const out = new Map<string, FishOdds>();
  for (const f of fish) {
    const day = oddsDay(f, now);
    const places: PlaceOdds[] = [];
    for (const id of f.areas) {
      const area = areaById.get(id);
      if (!area) continue;
      const groups = new Map<string, PlaceOdds>();
      for (const spot of f.spots[id]?.length ? f.spots[id] : [null]) {
        const odds = f.bait.map(bait => ({ bait, chance: water(area, spot, bait, day).get(f.id) ?? 0 }));
        // stable sort: baits with the same chance keep the order of the source
        odds.sort((a, b) => (same(a.chance, b.chance) ? 0 : b.chance - a.chance));
        const key = isZonedArea(id) ? odds.map(o => `${o.bait} ${o.chance.toPrecision(9)}`).join() : String(spot);
        const g = groups.get(key);
        if (g) g.spots!.push(spot!);
        else groups.set(key, { area: id, spots: spot === null ? null : [spot], odds });
      }
      places.push(...groups.values());
    }
    places.sort((a, b) => (same(a.odds[0].chance, b.odds[0].chance) ? 0 : b.odds[0].chance - a.odds[0].chance));
    out.set(f.id, { places, from: day === today ? null : day });
  }
  return out;
}

/** Zone letters of a row ("Zone B" → "B"), null = not a row of zones. */
export function rowZones(p: Pick<PlaceOdds, 'area' | 'spots'>): Zone[] | null {
  if (!isZonedArea(p.area) || !p.spots) return null;
  return ZONES.filter(z => p.spots!.includes(`Zone ${z}`));
}

/** The best chance in the picked place (nothing picked, or the fish is not there = anywhere); a tie keeps every bait. */
export function bestBait(odds: FishOdds, at?: Place): BestBait {
  const here = at?.area ? odds.places.filter(p => p.area === at.area
    && (!at.zones.size || !!rowZones(p)?.some(z => at.zones.has(z)))
    && (!at.spot || !!p.spots?.some(s => at.spot === `${at.area}:${s}`))) : [];
  const top = (here.length ? here : odds.places)[0];
  const { chance } = top.odds[0];
  return { area: top.area, spots: top.spots, chance, baits: top.odds.filter(o => same(o.chance, chance)).map(o => o.bait) };
}
