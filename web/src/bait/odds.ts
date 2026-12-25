// Which bait gives a fish the best chance, per place: the "Catch chance" of the official wiki (fishao.net/wiki/fish/<id>),
// worked out with its formula instead of being copied, because fishao.net refuses our scraper (HTTP 403):
//
//   chance per cast = STAR_WEIGHT[stars] × factor / max(1, Σ factors of the fish with the same stars biting in
//                     that water on that bait)                                       (`chances` in market/profit.ts)
//
// Checked against the wiki on 2026-12-25 on six fish of all five star ratings (odds.test.ts): all 18 numbers agree.
// - Like the wiki it counts every fish of the water all year round, in season or not, unlocked or not; time of day,
//   rods and potions are not counted. ("Kam dnes na ryby" is about today, so there only fish in season count.)
// - A pier, boat, raft or enclosure = its own fish + the open water of the area (checked on the pier and the boat).
// - Rows are where the journal says the fish bites: its spots, or the open water of the area.
import { ZONES, isZonedArea, type Area, type Fish, type Zone } from '../data/types';
import type { Bait, Spot } from '../i18n/dictionaries';
import { chances, waterFish } from '../market/profit';

export type BaitChance = { bait: Bait; chance: number };
/** One place; `spots` = null is open water, zones with the very same chances share a row. `odds`: best first. */
export type PlaceOdds = { area: string; spots: Spot[] | null; odds: BaitChance[] };
export type FishOdds = {
  /** Best place first. */
  places: PlaceOdds[];
};
export type BestBait = { baits: Bait[]; chance: number; area: string; spots: Spot[] | null };
/** The part of the journal filters that says where I am. */
export type Place = { area: string; spot: string; zone: Zone | null };

const same = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(a, b);

export function baitOdds(fish: readonly Fish[], areas: readonly Area[]): Map<string, FishOdds> {
  const areaById = new Map(areas.map(a => [a.id, a]));
  // chance of every fish in one water on one bait
  const waters = new Map<string, Map<string, number>>();
  const water = (area: Area, spot: Spot | null, bait: Bait) => {
    const key = `${area.id}|${spot ?? ''}|${bait}`;
    let w = waters.get(key);
    if (!w) {
      const biting = waterFish(fish, area, spot).filter(f => f.bait.includes(bait));
      const c = chances(biting);
      waters.set(key, (w = new Map(biting.map((f, i) => [f.id, c[i]]))));
    }
    return w;
  };

  const out = new Map<string, FishOdds>();
  for (const f of fish) {
    const places: PlaceOdds[] = [];
    for (const id of f.areas) {
      const area = areaById.get(id);
      if (!area) continue;
      const groups = new Map<string, PlaceOdds>();
      for (const spot of f.spots[id]?.length ? f.spots[id] : [null]) {
        const odds = f.bait.map(bait => ({ bait, chance: water(area, spot, bait).get(f.id) ?? 0 }));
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
    out.set(f.id, { places });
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
    && (!at.zone || !!rowZones(p)?.includes(at.zone))
    && (!at.spot || !!p.spots?.some(s => at.spot === `${at.area}:${s}`))) : [];
  const top = (here.length ? here : odds.places)[0];
  const { chance } = top.odds[0];
  return { area: top.area, spots: top.spots, chance, baits: top.odds.filter(o => same(o.chance, chance)).map(o => o.bait) };
}
