// Mockup Trh: sticky Lokace + sbalitelné „Kam dnes na ryby“. Ceny a výnosnosti UKÁZKOVÉ.
import { FISH } from './fish.js';

const AREAS = [
  ['laketown', 'Laketown', 'area', ['Farma']], ['rio-tropical', 'Rio Tropical', 'area', []], ['little-rio', 'Little Rio', 'area', []],
  ['pinheira-beach', 'Pinheira Beach', 'area', ['Z mola']], ['cool-mountain', 'Cool Mountain', 'area', ['Z voru']],
  ['mystic-desert', 'Mystic Desert', 'area', ['V pyramidě', 'Továrna na nábytek']], ['sibiri-city', 'Sibiri City', 'area', []],
  ['aquayama', 'Aquayama', 'area', []], ['seagull-harbor', 'Seagull Harbor', 'area', ['Z člunu']],
  ['thombani-town', 'Thombani Town', 'area', ['Za plotem']], ['marshville', 'Marshville', 'area', []],
  ['lost-valley-1', 'Lost Valley 1', 'area', []], ['lost-valley-2', 'Lost Valley 2', 'area', []],
  ['palm-island', 'Palm Island', 'area', 'ABCDEFGH'.split('').map(z => `Zóna ${z}`)], ['pirate-cave', 'Pirate Cave', 'area', []],
  ['club', 'Club', 'area', ['Levá slaná nádrž', 'Pravá sladká nádrž']], ['lucky-raft', 'Lucky Raft', 'area', []],
  ['boat-on-sea-tournament', 'Boat on Sea Tournament', 'tournament', []], ['lake-run-tournament', 'Lake Run Tournament', 'tournament', []],
  ['race-magic-15-tournament', 'Race (Magic 15) Tournament', 'tournament', []],
  ['moray-tournament', 'Moray Tournament', 'tournament', 'ABCDEFGH'.split('').map(z => `Zóna ${z}`)], ['backyard', 'Backyard', 'backyard', []],
];
const KINDS = { area: 'Oblasti', tournament: 'Turnaje', backyard: 'Za domem' };
const NAME = Object.fromEntries(AREAS.map(a => [a[0], a[1]]));
// ukázkové počty a výnosnosti (stabilní, ne náhodné při každém překreslení)
const count = s => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 97, 7) % 40 + 3;
const BEST = [
  ['Laketown › Farma', 'Rostlinná', '+288 %', '+11,40 FB'], ['Cool Mountain › Z voru', 'Hmyz', '+214 %', '+7,22 FB'],
  ['Palm Island › Zóna C', 'Nástraha', '+176 %', '+6,03 FB'], ['Seagull Harbor › Z člunu', 'Těsto', '+150 %', '+7,88 FB'],
];

const q = new URLSearchParams(location.search);
const st = { v: q.get('v') || 'a', best: q.get('best') || 'closed', zones: q.get('zones') || 'all', theme: q.get('theme') || 'light', place: 'laketown:Farma', tile: -1 };
const $ = id => document.getElementById(id);
const mobile = () => matchMedia('(max-width: 760px)').matches;
const fb = n => n.toLocaleString('cs');

function bestA() {
  const [p, b, y] = BEST[0];
  return `<details class="best bestA" ${st.best === 'open' ? 'open' : ''} data-best>
    <summary>
      <span class="k"><i class="chev" aria-hidden="true">›</i> Kam dnes na ryby</span>
      <span class="peek"><span class="of">nejlépe</span> <b>${p}</b> <span class="bait">${b}</span> <span class="y">${y}</span> <span class="of">+ 3 další</span></span>
      <span class="open">${st.best === 'open' ? 'sbalit' : 'rozbalit tipy'}</span>
    </summary>
    <div class="bestBody">
      <ol class="tiles">${BEST.map(([p, b, y, per], i) => `
        <li class="tile" ${st.tile === i ? 'style="box-shadow: inset 0 0 0 1.5px var(--color-ink)"' : ''}>
          <span class="rank">${i + 1}</span><p class="place">${p}</p><p class="bait">${b}</p>
          <p class="yield">${y}</p><p class="per">${per} na nához</p></li>`).join('')}
      </ol>
      <p class="note">Výnosnost: kolik jeden nához vynese po odečtení ceny návnady (+5,25 FB), v poměru k té ceně. …</p>
      <button type="button" class="link">Zobrazit všechny</button>
    </div>
  </details>`;
}

function bestB() {
  const [p, , y] = BEST[0];
  return `<details class="best bestB" ${st.best === 'open' ? 'open' : ''} data-best>
    <summary>
      <span class="head"><span class="k"><i class="chev" aria-hidden="true">›</i> Kam dnes na ryby</span></span>
      <span class="peek"><b>${p}</b><span class="y">${y}</span></span>
    </summary>
    <div class="lines">${BEST.map(([p, b, y], i) => `
      <button type="button" data-tile="${i}" aria-pressed="${st.tile === i}"><span class="r">${i + 1}</span><span class="p">${p}</span><span class="v">${y}</span><span class="b">${b}</span></button>`).join('')}
      <button type="button" class="link">Zobrazit všechny</button>
    </div>
  </details>`;
}

function index() {
  const [selArea] = st.place.split(':');
  const row = (val, label, n, sub) => `<li><button type="button" data-place="${val}" aria-pressed="${st.place === val}"${sub ? ' class="sub"' : ''}>
    <span class="nm">${label}</span><span class="ct">${n}</span></button></li>`;
  const kinds = Object.entries(KINDS).map(([k, title]) => `<li><h3 class="kind">${title}</h3><ul class="list">${
    AREAS.filter(a => a[2] === k).map(([id, name, , spots]) => {
      const zoned = spots.length && spots[0].startsWith('Zóna');
      const show = !zoned || st.zones === 'all' || selArea === id;
      return row(id, name, count(id)) + (spots.length ? (show
        ? `<li><ul class="list spots">${spots.map(sp => row(`${id}:${sp}`, sp, count(id + sp), true)).join('')}</ul></li>`
        : `<li class="more">zóny A–H po výběru</li>`) : '');
    }).join('')}</ul></li>`).join('');
  return `<nav aria-labelledby="idx"><h2 class="idxTitle" id="idx">Lokace <small>${FISH.length} ryb</small></h2>
    <ul class="list"><li class="all"><button type="button" data-place="" aria-pressed="${st.place === ''}"><span class="nm">Všechny oblasti</span><span class="ct">615</span></button></li>${kinds}</ul></nav>`;
}

function cards() {
  // 24 vzorových ryb × 2, ať je co scrollovat
  return [...FISH, ...FISH].map((f, i) => {
    const today = Math.round((f.p.min + f.p.max) / 2 * (0.85 + (i % 5) * 0.08));
    const trade = Math.round(f.p.max * 0.9);
    return `<li class="card">
      <div class="art"><img src="../../web/public/fish/${f.id}.webp" alt="" loading="lazy"></div>
      <h3 class="name">${f.n}</h3>
      <p class="meta">${'★'.repeat(f.r)} ${f.a.map(a => NAME[a] || a).join(', ')}</p>
      <div class="prices">
        <p class="price" data-sell="${today >= trade ? 'good' : 'bad'}">${fb(today)}<small> FB</small></p>
        <p class="shiny">zářivá ${fb(today * 3)} FB</p>
        <p class="t1"><span class="tag">90 %</span>${fb(trade)} FB</p><p class="t2">${fb(trade * 3)} FB</p>
      </div></li>`;
  }).join('');
}

function render() {
  document.documentElement.dataset.theme = st.theme;
  const inSide = st.v === 'b' && !mobile();
  $('side').innerHTML = (inSide ? bestB() : '') + index();
  $('log').innerHTML = `
    ${inSide ? '' : bestA()}
    <div class="head2">
      <div class="slip"><p class="k">Ceny ve Fish Marketu</p><p class="since">Ceny ze dne 22. 12. 2026</p>
        <p class="note">Zdroj: fishao.net/wiki/market, ceny nahrává správce Fishdexu.</p></div>
      <div class="trade"><button type="button" class="toggle" aria-pressed="true"><span class="box" aria-hidden="true"></span>Obchodní cena</button>
        <label class="pct"><input type="number" value="90"> %</label>
        <p class="note">Pro obchod mezi hráči: podíl z nejvyšší ceny, na kterou se ryba na trhu dostane (náš odhad).</p></div>
    </div>
    <div class="controls">
      <label class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
        <input type="search" placeholder="Hledat rybu…"></label>
      <div class="fbar">
        <button type="button" class="toggle" aria-pressed="true"><span class="box" aria-hidden="true"></span>Jen co můžu chytit</button>
        <button type="button" class="toggle" aria-pressed="false"><span class="box" aria-hidden="true"></span>Jen co teď bere</button>
        <button type="button" class="toggle" aria-pressed="false"><span class="box" aria-hidden="true"></span>Jen v plusu</button>
        <p class="count">${FISH.length * 2} z 615 ryb</p>
      </div>
      ${st.tile >= 0 ? `<p class="picked"><span>${BEST[st.tile][0]} · ${BEST[st.tile][1]}: jen ryby, ze kterých se počítá výnosnost</span><button type="button" class="link" data-clear>Zrušit výběr dlaždice</button></p>` : ''}
    </div>
    <ul class="grid">${cards()}</ul>`;
  const sel = $('side').querySelector('[aria-pressed="true"]');
  sel?.scrollIntoView({ block: 'nearest' });
}

function sync() {
  const p = new URLSearchParams({ v: st.v, best: st.best, zones: st.zones, theme: st.theme });
  history.replaceState(null, '', `?${p}`);
  for (const k of ['v', 'best', 'zones', 'theme']) $(`m-${k}`).value = st[k];
  render();
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-place],[data-tile],[data-clear],summary');
  if (!t) return;
  if (t.matches('summary')) { e.preventDefault(); st.best = st.best === 'open' ? 'closed' : 'open'; return sync(); }
  if (t.dataset.clear !== undefined) st.tile = -1;
  else if (t.dataset.tile) st.tile = st.tile === +t.dataset.tile ? -1 : +t.dataset.tile;
  else st.place = t.dataset.place;
  render();
});
for (const k of ['v', 'best', 'zones', 'theme']) $(`m-${k}`).addEventListener('change', e => { st[k] = e.target.value; sync(); });
matchMedia('(max-width: 760px)').addEventListener('change', render);
sync();
// jen pro screenshoty: ?scroll=1400 posune stránku, ať je vidět, že Lokace drží
if (q.get('scroll')) requestAnimationFrame(() => scrollTo(0, +q.get('scroll')));
