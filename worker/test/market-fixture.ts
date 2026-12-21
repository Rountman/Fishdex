// fishao.net/wiki/market/__data.json the way SvelteKit serves it (devalue: one flat array, objects
// hold indices, repeated numbers stored once), built from the real prices of 2026-12-03.
import snapshot from '../../web/src/market/fixtures/market-2026-12-03.json';
import current from '../../web/src/market/fixtures/market-api-2026-12-14.json';
import type { Prices } from '../src/market';

/** All 615 fish of the market on 2026-12-14 (after the smaller daily swings), as GET /market served them. */
export const CURRENT = current.prices as unknown as Prices;
/** Fish whose base we get wrong, off the formula on every day (web/src/market/estimate.test.ts). */
export const KNOWN_OFF = ['1000', '1001', '1002', '184'];
/**
 * Marshville fish whose 2026-12-14 price lay above today's range: the snapshot is from before the game
 * lowered Marshville from 4.0× to 3.7× (and Thombani Town from 3.0× to 2.7×) on 2026-12-21.
 */
export const BEFORE_CUT = ['129', '148', '69'];

/** The 100 fish read from the page on 2026-12-03: id -> [price, shiny, change]. */
export const REAL: Prices = Object.fromEntries(
  (snapshot.rows as [number, number, number, number][]).map(([id, price, change, shiny]) => [String(id), [price, shiny, change]]),
);

/** The real 100 plus made-up fish 5000…, so the page has as many fish as the wiki. */
export function fullMarket(extra = 520, shift = 0): Prices {
  const out: Prices = { ...REAL };
  for (let i = 0; i < extra; i++) {
    const price = 10 + ((i * 37 + shift) % 900);
    out[String(5000 + i)] = [price, price * 3, ((i * 13 + shift) % 200) - 60];
  }
  return out;
}

export function encodeMarket(prices: Prices): string {
  const map: Record<string, number> = {};
  const data: unknown[] = [{ prices: 1 }, map];
  const seen = new Map<number, number>();
  const ref = (v: number) => {
    if (Object.is(v, -0)) return -6;                  // devalue's NEGATIVE_ZERO, as fishao.net sends it
    if (!seen.has(v)) { seen.set(v, data.length); data.push(v); }
    return seen.get(v)!;
  };
  for (const [id, [price, shiny, change]] of Object.entries(prices)) {
    const rec = { price: 0, shiny: 0, change: 0 };
    map[id] = data.length;
    data.push(rec);
    rec.price = ref(price);
    rec.shiny = ref(shiny);
    rec.change = ref(change);
  }
  return JSON.stringify({
    type: 'data',
    nodes: [
      null,
      { type: 'data', data: [{ lang: 1, urlLang: 2, translated: 3 }, 'en', null, true], uses: { search_params: ['lang'] } },
      { type: 'data', data, uses: {} },
    ],
  });
}
