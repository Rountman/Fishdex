// Fish Market prices from the official wiki (www.fishao.net/wiki/market), fetched by the cron trigger
// once an hour and kept as snapshots in D1. The page's SvelteKit data endpoint is JSON in the
// "devalue" layout: one flat array in which objects hold indices into the same array. It is parsed
// as JSON and walked as data, never evaluated.
import type { Db } from './app';

export const MARKET_URL = 'https://www.fishao.net/wiki/market/__data.json';
export const MARKET_UA = 'FishdexBot/1.0 (fan project https://rountman.github.io/Fishdex/; 1 request per hour)';
/** Fewer fish than this = the page changed or broke; the last good snapshot stays. */
export const MIN_FISH = 300;
/** Snapshots older than this are deleted. */
export const KEEP_MS = 90 * 24 * 3600e3;

/** fishao.net fish id -> [price today, shiny price, % change since yesterday]. */
export type Prices = Record<string, [number, number, number]>;

export class MarketError extends Error {}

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
  const prices = serialize(decodeMarket(await res.text()));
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
