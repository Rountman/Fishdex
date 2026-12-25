// Bait category icons from the community wiki (fishaofunwiki.com, now served from fishaowiki.com)
// -> images/baits/<bait>.webp, data/bait_icons.json.
//
// Why: the official wiki has the same icons, but it answers scripts with HTTP 403 and we do not work around that.
// Only the pictures come from here; which fish takes which bait stays from fishao.net.
//
// The icon list is an object literal in the lazy `App-*.js` chunk: read as TEXT, never executed.
// Polite: max 1 request/s, every response cached in scraper/cache/funwiki/ (gitignored).
// Run: node scraper/funwiki_baits.mjs   [--refresh = refetch the home page and its bundle]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..');
const CACHE = join(HERE, 'cache', 'funwiki');
const BASE = 'https://www.fishaofunwiki.com';
const UA = 'FishdexScraper/1.0 (fan project; polite, cached, 1 req/s)';
const REFRESH = process.argv.includes('--refresh');

let last = 0;
let origin = BASE;
/** Cached GET; hashed (immutable) assets are never refetched. */
async function get(path, { immutable = false, binary = false } = {}) {
  const file = join(CACHE, createHash('sha1').update(path).digest('hex').slice(0, 16) + (binary ? '.bin' : '.txt'));
  if (existsSync(file) && (immutable || !REFRESH)) return binary ? readFile(file) : readFile(file, 'utf8');
  const wait = last + 1000 - Date.now();
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  last = Date.now();
  const res = await fetch(origin + path, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  // a missing asset comes back as the app's HTML page with status 200
  if (path !== '/' && (res.headers.get('content-type') ?? '').includes('text/html')) throw new Error(`${path}: got a page, not a file`);
  origin = new URL(res.url).origin; // the wiki redirects to its new domain; assets live there
  const body = binary ? Buffer.from(await res.arrayBuffer()) : await res.text();
  await writeFile(file, body);
  return body;
}

const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function main() {
  await mkdir(CACHE, { recursive: true });
  const home = await get('/');
  const main = /src="(\/assets\/[^"]*index-[^"]+\.js)"/.exec(home)?.[1];
  if (!main) throw new Error('app bundle not found on the home page');
  const js = await get(main, { immutable: true });
  const chunk = /assets\/((?:v\d+-)?App-[^"'`]+\.js)/.exec(js)?.[1];
  if (!chunk) throw new Error('App chunk not referenced from the app bundle');
  const src = await get(`/assets/${chunk}`, { immutable: true });

  // `"Shark Bait":`/baits/shark-lure.webp`` pairs
  const icons = new Map();
  for (const m of src.matchAll(/(?:"([^"]+)"|([A-Za-z]+)):[`"'](\/baits\/[a-z0-9-]+\.webp)[`"']/g)) icons.set(m[1] ?? m[2], m[3]);
  if (!icons.size) throw new Error('bait icon list not found in the App chunk');

  await mkdir(join(REPO, 'images', 'baits'), { recursive: true });
  const seen = new Set();
  const baits = [];
  for (const [name, image] of [...icons].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (seen.has(image)) continue; // "Shark Bait" and "Shark Lure" are one bait under two names
    seen.add(image);
    const file = `images/baits/${slug(name)}.webp`;
    await writeFile(join(REPO, file), await get(image, { binary: true, immutable: true }));
    baits.push({ name, image: file, source_image: origin + image });
  }
  await writeFile(join(REPO, 'data', 'bait_icons.json'), JSON.stringify({
    source: 'fishaofunwiki', bundle: `/assets/${chunk}`, fetched_at: new Date().toISOString(), baits,
  }, null, 2) + '\n');
  console.log(`bait icons: ${baits.length} (${baits.map(b => b.name).join(', ')})`);
}

main().catch(e => { console.error(e); process.exit(1); });
