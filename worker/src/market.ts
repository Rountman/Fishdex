// Fish Market prices from the official wiki (www.fishao.net/wiki/market), kept as snapshots in D1.
// fishao.net blocks automated requests (also from Workers), so the prices arrive from the admin's
// browser: a userscript sends the page data when the admin opens the market (POST /market/submit).
// The cron fetch stays in the code, switched off in wrangler.toml, for the day the wiki allows it.
// The page's SvelteKit data endpoint is JSON in the "devalue" layout: one flat array in which objects
// hold indices into the same array. It is parsed as JSON and walked as data, never evaluated.
import type { Db } from './app';
import BASE from './market-base.json';

export const MARKET_URL = 'https://www.fishao.net/wiki/market/__data.json';
/** The cron that would run refreshMarket; not in wrangler.toml while the wiki blocks Workers. */
export const MARKET_CRON = '17 * * * *';
export const MARKET_UA = 'FishdexBot/1.0 (fan project https://rountman.github.io/Fishdex/; 1 request per hour)';
/** Fewer fish than this = the page changed or broke; the last good snapshot stays. */
export const MIN_FISH = 300;
/** Snapshots older than this are deleted. */
export const KEEP_MS = 90 * 24 * 3600e3;

/** fishao.net fish id -> [price today, shiny price, % change since yesterday]. */
export type Prices = Record<string, [number, number, number]>;

export class MarketError extends Error {}

/** devalue's index for -0 (e.g. a "since yesterday" of -0 %). */
const NEGATIVE_ZERO = -6;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function decodeMarket(text: string): Prices {
  let doc: unknown;
  try { doc = JSON.parse(text); } catch { throw new MarketError('not JSON'); }
  const nodes = isObj(doc) ? doc.nodes : null;
  if (!Array.isArray(nodes)) throw new MarketError('no nodes');
  for (const node of nodes) {
    const data = isObj(node) && node.type === 'data' ? node.data : null;
    if (!Array.isArray(data) || !isObj(data[0]) || typeof data[0].prices !== 'number') continue;
    const at = (i: unknown): unknown => {
      // devalue writes a few values as negative "indices"; -0 is the only one a price or a change can be
      // (-1 undefined, -2 hole, -3 NaN, -4/-5 ±Infinity stay errors)
      if (i === NEGATIVE_ZERO) return 0;
      if (typeof i !== 'number' || !Number.isInteger(i) || i < 0 || i >= data.length) throw new MarketError(`bad index ${String(i)}`);
      return data[i];
    };
    const map = at(data[0].prices);
    if (!isObj(map)) throw new MarketError('prices is not an object');
    const out: Prices = {};
    for (const [id, idx] of Object.entries(map)) {
      if (!/^\d{1,6}$/.test(id)) throw new MarketError(`bad fish id ${id}`);
      const rec = at(idx);
      if (!isObj(rec)) throw new MarketError(`fish ${id}: not an object`);
      const [price, shiny, change] = [at(rec.price), at(rec.shiny), at(rec.change)];
      const fb = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e9;
      if (!fb(price) || !fb(shiny) || typeof change !== 'number' || !Number.isFinite(change)) throw new MarketError(`fish ${id}: bad numbers`);
      out[id] = [Math.round(price as number), Math.round(shiny as number), Math.round(change * 10) / 10];
    }
    const n = Object.keys(out).length;
    if (n < MIN_FISH) throw new MarketError(`only ${n} fish`);
    return out;
  }
  throw new MarketError('no prices in the page data');
}

/** Same prices always serialize the same, so an unchanged market is recognised. */
const serialize = (p: Prices) =>
  JSON.stringify(Object.fromEntries(Object.keys(p).sort((a, b) => Number(a) - Number(b)).map(k => [k, p[k]])));

type MarketRow = { id: number; seen_at: number; checked_at: number; prices: string };

export const latestMarket = (db: Db) =>
  db.prepare('SELECT id, seen_at, checked_at, prices FROM market ORDER BY id DESC LIMIT 1').first<MarketRow>();

/** Fetches the wiki once; a new snapshot only when the prices changed. Throws on any problem. */
export async function refreshMarket(db: Db, fetchFn: typeof fetch, now: number): Promise<'new' | 'same'> {
  const res = await fetchFn(MARKET_URL, { headers: { 'User-Agent': MARKET_UA, Accept: 'application/json' } });
  if (!res.ok) throw new MarketError(`HTTP ${res.status}`);
  return storeMarket(db, decodeMarket(await res.text()), now);
}

/** A new snapshot only when the prices changed, otherwise the last one is marked as still current. */
export async function storeMarket(db: Db, decoded: Prices, now: number): Promise<'new' | 'same'> {
  const prices = serialize(decoded);
  const last = await latestMarket(db);
  if (last?.prices === prices) {
    await db.prepare('UPDATE market SET checked_at = ? WHERE id = ?').bind(now, last.id).run();
    return 'same';
  }
  await db.batch([
    db.prepare('INSERT INTO market (seen_at, checked_at, prices) VALUES (?, ?, ?)').bind(now, now, prices),
    db.prepare('DELETE FROM market WHERE seen_at < ?').bind(now - KEEP_MS),
  ]);
  return 'new';
}

/** Base price per fishao.net id (web/src/market/estimate.ts, generated by build-data.ts). */
const BASES = BASE as Record<string, number>;
/** The market's daily range × base (MARKET_LOW/HIGH in web/src/market/estimate.ts): 0.8–1.3 × the normal value. */
export const LOW = 1.2;
export const HIGH = 1.95;

/**
 * Prices outside 1.2–1.95 × our base (with rounding slack) and ids we do not know. Only reported back to
 * the sender: it checks our formula on every fish, and a page that broke shows up as a flood of them.
 */
export function checkPrices(p: Prices) {
  const outOfRange: { id: string; price: number; low: number; high: number }[] = [];
  const unknown: string[] = [];
  for (const [id, [price]] of Object.entries(p)) {
    const base = BASES[id];
    if (base === undefined) { unknown.push(id); continue; }
    const low = Math.floor(base * LOW - 0.5), high = Math.ceil(base * HIGH + 0.5);
    if (price < low || price > high) outOfRange.push({ id, price, low, high });
  }
  return { outOfRange, unknown };
}
