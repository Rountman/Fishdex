// Which bait gives a fish the best chance, per place: the "Catch chance" of the official wiki (fishao.net/wiki/fish/<id>),
// worked out with its formula instead of being copied, because fishao.net refuses our scraper (HTTP 403):
//
//   chance per cast = STAR_WEIGHT[stars] × factor / max(1, Σ factors of the fish with the same stars biting in
//                     that water on that bait)                                       (`chances` in market/profit.ts)
//
// Checked against the wiki on 2026-12-25 on six fish of all five star ratings (odds.test.ts): all 18 numbers agree.
// - The wiki counts every fish of the water. Cards and the fish detail leave out the fish that do not bite for this
//   player yet (`locked`: not unlocked, not bred; user decision 2027-01-01), so there the numbers differ from the wiki.
//   That the game itself leaves them out too is an assumption nobody has checked. A locked fish gets the chance it would
//   have once unlocked.
// - In season or not, all year round, as on the wiki; time of day, rods and potions are not counted. ("Kam dnes na ryby"
//   is about today, so there only fish in season count.)
// - A pier, boat, raft or enclosure = its own fish + the open water of the area (checked on the pier and the boat).
// - Rows are where the journal says the fish bites: its spots, or the open water of the area.
import { ZONES, isZonedArea, type Area, type Fish, type Zone } from '../data/types';
import type { Bait, Spot } from '../i18n/dictionaries';
import { chances, waterFish } from '../market/profit';
import { lockKey } from '../state/catchable';

export type BaitChance = { bait: Bait; chance: number };
/** One place; `spots` = null is open water, zones with the very same chances share a row. `odds`: best first. */
export type PlaceOdds = {
  area: string;
  spots: Spot[] | null;
  odds: BaitChance[];
  /** The fish does not bite for me here yet: the chances hold once it is unlocked (or bred). */
  locked?: true;
};
export type FishOdds = {
  /** Best place first, places where the fish is still locked last. */
  places: PlaceOdds[];
};
export type BestBait = { baits: Bait[]; chance: number; area: string; spots: Spot[] | null };
/** The part of the journal filters that says where I am. */
export type Place = { area: string; spot: string; zone: Zone | null };

const same = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(a, b);

/** `locked` (`lockedFish`) = fish that do not bite for me yet; without it every fish counts, as on the wiki. */
export function baitOdds(fish: readonly Fish[], areas: readonly Area[], locked: ReadonlySet<string> = new Set()): Map<string, FishOdds> {
  const areaById = new Map(areas.map(a => [a.id, a]));
  // chance of every fish in one water on one bait
  const waters = new Map<string, Map<string, number>>();
  const water = (area: Area, spot: Spot | null, bait: Bait) => {
    const key = `${area.id}|${spot ?? ''}|${bait}`;
    let w = waters.get(key);
    if (!w) {
      const biting = waterFish(fish, area, spot).filter(f => f.bait.includes(bait));
      const isLocked = (f: Fish) => locked.has(lockKey(area.id, f.id));
      const mine = biting.filter(f => !isLocked(f));
      const c = chances(mine);
      w = new Map(mine.map((f, i) => [f.id, c[i]]));
      // a locked fish: what it would have next to the fish I can catch
      for (const f of biting.filter(isLocked)) w.set(f.id, chances([f, ...mine])[0]);
      waters.set(key, w);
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
        else groups.set(key, { area: id, spots: spot === null ? null : [spot], odds, ...(locked.has(lockKey(id, f.id)) ? { locked: true } : {}) });
      }
      places.push(...groups.values());
    }
    places.sort((a, b) => Number(!!a.locked) - Number(!!b.locked)
      || (same(a.odds[0].chance, b.odds[0].chance) ? 0 : b.odds[0].chance - a.odds[0].chance));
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
