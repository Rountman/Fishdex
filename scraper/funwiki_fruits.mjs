// Fruit combos and fruit pictures from the community wiki (fishaofunwiki.com, now served from fishaowiki.com)
// -> data/fruit_combos.json, images/fruits/<fruit>.webp, data/fruit-combos-report.md.
//
// Why: fishao.net lists only the combos that unlock a fish (`fruitCombos` per fish). The community wiki also has
// the combos with other rewards (energy, a lure, a rod, fishbucks) and a picture of every fruit (user decision
// 2026-12-25: shown in the Guides tab, labelled with the source). Fish combos stay from fishao.net; this script
// only lists where the two disagree.
//
// The combos are JSON.parse(`[...]`) in the lazy `fruit-combos-*.js` chunk: read as TEXT and parsed as JSON,
// never executed. Polite: max 1 request/s, every response cached in scraper/cache/funwiki/ (gitignored).
// Run: node scraper/funwiki_fruits.mjs   [--refresh = refetch the home page and its bundle]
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
  origin = new URL(res.url).origin; // the wiki redirects to its new domain; assets live there
  const body = binary ? Buffer.from(await res.arrayBuffer()) : await res.text();
  await writeFile(file, body);
  return body;
}

const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');

async function main() {
  await mkdir(CACHE, { recursive: true });
  const home = await get('/');
  const main = /src="(\/assets\/[^"]*index-[^"]+\.js)"/.exec(home)?.[1];
  if (!main) throw new Error('app bundle not found on the home page');
  const js = await get(main, { immutable: true });
  const chunk = /assets\/([^"'`]*fruit-combos-[^"'`]+\.js)/.exec(js)?.[1];
  if (!chunk) throw new Error('fruit-combos chunk not referenced from the app bundle');
  const src = await get(`/assets/${chunk}`, { immutable: true });
  const start = src.indexOf('JSON.parse(`[');
  if (start < 0) throw new Error('combo list not found in the fruit-combos chunk');
  const from = start + 'JSON.parse(`'.length;
  const rows = JSON.parse(src.slice(from, src.indexOf('`)', from)));

  // fruit pictures: one per fruit name
  const fruits = new Map();
  for (const r of rows) for (const f of r.fruits) if (!fruits.has(f.name)) fruits.set(f.name, f.image);
  await mkdir(join(REPO, 'images', 'fruits'), { recursive: true });
  const fruitList = [];
  for (const [name, image] of [...fruits].sort((a, b) => a[0].localeCompare(b[0]))) {
    const file = `images/fruits/${slug(name)}.webp`;
    await writeFile(join(REPO, file), await get(image, { binary: true, immutable: true }));
    fruitList.push({ name, image: file, source_image: origin + image });
  }

  const combos = rows.map(r => {
    const res = r.result;
    const result = { type: res.type, title: res.title };
    if (typeof res.amount === 'number') result.amount = res.amount;
    if (res.type === 'fish') result.fish_en = res.title;
    return { id: r.id, fruits: r.fruits.map(f => f.name), result };
  });

  // compare with fishao.net: fish combos come from there, this only reports differences
  const net = JSON.parse(await readFile(join(REPO, 'data', 'fishao_net.json'), 'utf8'));
  const netCombos = net.fish.flatMap(f => f.fruitCombos.map(c => ({ fish: f.name, fishdex_id: f.fishdex_id, fruits: c.split(', ') })));
  const lines = [];
  const ours = combos.filter(c => c.result.type === 'fish');
  for (const c of ours) {
    const n = netCombos.find(x => norm(x.fish) === norm(c.result.fish_en));
    if (!n) lines.push(`- ${c.result.fish_en}: ${c.fruits.join(', ')} — fishao.net tuhle rybu za ovoce nezná`);
    else if (n.fruits.join() !== c.fruits.join()) lines.push(`- ${c.result.fish_en}: funwiki ${c.fruits.join(', ')}, fishao.net ${n.fruits.join(', ')}`);
    else c.result.fishdex_id = n.fishdex_id;
  }
  for (const n of netCombos) if (!ours.some(c => norm(c.result.fish_en) === norm(n.fish))) lines.push(`- ${n.fish}: na fishao.net (${n.fruits.join(', ')}), na funwiki chybí`);

  const fetchedAt = new Date().toISOString();
  await writeFile(join(REPO, 'data', 'fruit_combos.json'), JSON.stringify({
    source: 'fishaofunwiki', source_url: origin + '/category/fruit-combos', bundle: `/assets/${chunk}`, fetched_at: fetchedAt,
    fruits: fruitList, combos,
  }, null, 2) + '\n');

  const other = combos.filter(c => c.result.type !== 'fish');
  await writeFile(join(REPO, 'data', 'fruit-combos-report.md'), [
    '# Ovocné kombinace: fishaofunwiki vs fishao.net', '',
    `Staženo ${fetchedAt.slice(0, 10)} z ${origin} (\`/assets/${chunk}\`), \`node scraper/funwiki_fruits.mjs\`.`, '',
    `- Kombinací celkem: ${combos.length}, z toho odemyká rybu ${ours.length} (fishao.net zná ${netCombos.length}).`,
    `- Jiná odměna (jen na funwiki, web ji ukazuje se štítkem zdroje): ${other.length}`,
    ...other.map(c => `  - ${c.fruits.join(' + ')} → ${c.result.title}`),
    `- Obrázky ovoce: ${fruitList.length} (\`images/fruits/\`).`, '',
    '## Rozdíly u ryb', '',
    'Web bere kombinace ryb z fishao.net. Tady jen pro kontrolu:', '',
    ...(lines.length ? lines : ['Žádné, všechny kombinace ryb se shodují.']), '',
  ].join('\n'));
  console.log(`fruit combos: ${combos.length} (${ours.length} fish, ${other.length} other), ${fruitList.length} fruit images, ${lines.length} differences`);
}

main().catch(e => { console.error(e); process.exit(1); });
