// Mockup „Můj inventář“. Inventář a ceny = ukázková data (inventory.js); odhad z fish.json.
import { INVENTORY, SNAP_AT } from './inventory.js';

const NAME = {
  laketown: 'Laketown', 'rio-tropical': 'Rio Tropical', 'little-rio': 'Little Rio', 'pinheira-beach': 'Pinheira Beach',
  'cool-mountain': 'Cool Mountain', 'mystic-desert': 'Mystic Desert', 'sibiri-city': 'Sibiri City', aquayama: 'Aquayama',
  'seagull-harbor': 'Seagull Harbor', 'thombani-town': 'Thombani Town', marshville: 'Marshville', 'lost-valley-1': 'Lost Valley 1',
  'lost-valley-2': 'Lost Valley 2', 'palm-island': 'Palm Island', 'pirate-cave': 'Pirate Cave', club: 'Club', 'lucky-raft': 'Lucky Raft',
  backyard: 'Backyard', 'boat-on-sea-tournament': 'Boat on Sea Tournament', 'lake-run-tournament': 'Lake Run Tournament',
  'race-magic-15-tournament': 'Race (Magic 15) Tournament', 'moray-tournament': 'Moray Tournament',
};
const q = new URLSearchParams(location.search);
const st = {
  view: q.get('view') || 'market', open: q.get('open') || '0', only: q.get('only') ?? '1',
  bridge: q.get('bridge') || 'on', theme: q.get('theme') || 'light',
};
const $ = id => document.getElementById(id);
const fb = n => n.toLocaleString('cs');
const img = id => `../../web/public/fish/${id}.webp`;
const hhmm = SNAP_AT.slice(11, 16);

// ---- the rule (same in Trh): colour = at least the trading price; text = today vs the fish's normal price
const good = r => r.w >= r.trade;
const pctOf = r => Math.round(r.w / r.normal * 100);
const mood = p => (p >= 110 ? 'draze' : p <= 90 ? 'levně' : 'běžně');
const rows = INVENTORY.map(r => ({ ...r, total: r.c * r.w })).sort((a, b) => b.total - a.total);
const sum = rows.reduce((s, r) => s + r.total, 0);
const count = rows.reduce((s, r) => s + r.c, 0);
const goodRows = rows.filter(good);
const goodSum = goodRows.reduce((s, r) => s + r.total, 0);
const last = rows.find(r => r.id === 'oscar') ?? rows[0];

const verdict = r => `<span class="visually-hidden">${good(r) ? 'prodej se vyplatí' : 'prodej se nevyplatí'}</span>`;
const pctText = r => `dnes ${pctOf(r)} % · ${mood(pctOf(r))}`;
const status = () => st.bridge === 'on'
  ? `<span class="bstat on"><i aria-hidden="true"></i>most propojen</span>`
  : `<span class="bstat off"><i aria-hidden="true"></i>most neběží · stav z ${hhmm}</span>`;

/** The inventory table: the same piece in Trh (unfolded) and in the overlay window. */
function table(compact) {
  return `<ol class="btable${compact ? ' compact' : ''}">${rows.map(r => `
    <li>
      <img src="${img(r.id)}" alt="" loading="lazy">
      <span class="bn">${r.n}${r.g ? ' <span class="glow" title="zářivá">✦</span>' : ''}</span>
      <span class="bc">×${r.c}</span>
      <span class="bp" data-sell="${good(r) ? 'good' : 'bad'}">${fb(r.w)}<small> FB</small>${verdict(r)}</span>
      <span class="bpct">${pctText(r)}</span>
      <span class="bt">${fb(r.total)}<small> FB</small></span>
    </li>`).join('')}
  </ol>`;
}

function inventoryBar() {
  const open = st.open === '1';
  return `<details class="best bestA inventory" ${open ? 'open' : ''}>
    <summary>
      <span class="k"><i class="chev" aria-hidden="true">›</i> Můj inventář</span>
      <span class="peek"><b>${count} ryb</b> <span class="sum">${fb(sum)} FB</span>
        <span class="of">prodej se vyplatí u</span> <span class="y">${goodRows.length} z ${rows.length}</span> <span class="of">(${fb(goodSum)} FB)</span></span>
      ${status()}
      <span class="open">${open ? 'sbalit' : 'rozbalit inventář'}</span>
    </summary>
    <div class="bestBody">
      ${table(false)}
      <p class="note">Ceny jsou přesně to, co ti hra dnes za kus zaplatí (z logu hry přes Fishdex most).
        <b class="g">Zelená</b> = aspoň obchodní cena (90 %), prodej na trhu se vyplatí; <b class="r">červená</b> = pod ní, víc dostaneš od hráče.
        „Dnes 124 %“ = proti normální ceně ryby, trh se denně hýbe mezi 80 a 130 %.</p>
      <div class="bactions"><button type="button" class="btn">Otevřít nad hrou</button>
        <span class="of">malé okno, které zůstane nad Fishao (Chrome / Edge)</span></div>
    </div>
  </details>`;
}

function card(r) {
  const p = pctOf(r);
  return `<li class="card">
    <div class="art"><img src="${img(r.id)}" alt="" loading="lazy"><span class="have" title="v inventáři">×${r.c}${r.g ? ' ✦' : ''}</span></div>
    <h3 class="name">${r.n}${r.g ? ' <span class="glow">✦ zářivá</span>' : ''}</h3>
    <p class="meta">${'★'.repeat(r.r)} ${r.a.map(a => NAME[a] || a).join(', ')}</p>
    <div class="prices">
      <span class="src">ze hry</span>
      <p class="price" data-sell="${good(r) ? 'good' : 'bad'}">${fb(r.w)}<small> FB</small>${verdict(r)}</p>
      <p class="ingame">dnes ${p} % · ${mood(p)}</p>
      <p class="t1"><span class="tag">90 %</span>${fb(r.trade)} FB</p>
      <p class="tot">celkem <b>${fb(r.total)} FB</b></p>
    </div></li>`;
}

function side() {
  const per = {};
  for (const r of rows) for (const a of r.a) per[a] = (per[a] ?? 0) + 1;
  const only = st.only === '1';
  const list = Object.keys(NAME).map(id => `<li><button type="button" aria-pressed="false"><span class="nm">${NAME[id]}</span><span class="ct">${only ? per[id] ?? 0 : '·'}</span></button></li>`).join('');
  return `<nav><h2 class="idxTitle">Lokace <small>${only ? `${rows.length} z inventáře` : '615 ryb'}</small></h2>
    <ul class="list"><li class="all"><button type="button" aria-pressed="true"><span class="nm">Všechny oblasti</span><span class="ct">${only ? rows.length : 615}</span></button></li>${list}</ul></nav>`;
}

function market() {
  const only = st.only === '1';
  $('side').innerHTML = side();
  $('log').innerHTML = `
    <details class="best bestA"><summary><span class="k"><i class="chev" aria-hidden="true">›</i> Kam dnes na ryby</span>
      <span class="peek"><span class="of">nejlépe</span> <b>Laketown › Farma</b> <span class="bait">Rostlinná</span> <span class="y">+288 %</span></span>
      <span class="open">rozbalit tipy</span></summary></details>
    ${inventoryBar()}
    <div class="head2">
      <div class="slip"><p class="k">Ceny ve Fish Marketu</p><p class="since">Ceny ze dne 25. 12. 2026</p>
        <p class="note">U ryb z inventáře cena přímo ze hry, u ostatních z fishao.net/wiki/market.</p></div>
      <div class="trade"><button type="button" class="toggle" aria-pressed="true"><span class="box" aria-hidden="true"></span>Obchodní cena</button>
        <label class="pct"><input type="number" value="90"> %</label></div>
    </div>
    <div class="controls">
      <label class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
        <input type="search" placeholder="Hledat rybu…"></label>
      <div class="fbar">
        <button type="button" class="toggle new" aria-pressed="${only}" data-only><span class="box" aria-hidden="true"></span>Jen co mám v inventáři</button>
        <button type="button" class="toggle" aria-pressed="true"><span class="box" aria-hidden="true"></span>Jen co můžu chytit</button>
        <button type="button" class="toggle" aria-pressed="false"><span class="box" aria-hidden="true"></span>Jen co teď bere</button>
        <button type="button" class="toggle" aria-pressed="false"><span class="box" aria-hidden="true"></span>Jen v plusu</button>
        <p class="count">${only ? `${rows.length} z 615 ryb` : '615 ryb'}</p>
      </div>
    </div>
    ${only ? `<ul class="grid">${rows.map(card).join('')}</ul>` : `<p class="note">(Bez filtru: běžné karty Trhu; ryby z inventáře mají navíc štítek ×počet a cenu ze hry.)</p><ul class="grid">${rows.slice(0, 8).map(card).join('')}</ul>`}`;
}

function overlay() {
  $('stage').innerHTML = `
    <div class="game" aria-label="Okno hry Fishao (zástupný obdélník)"><span>okno hry Fishao</span></div>
    <section class="pip" aria-label="Fishdex nad hrou">
      <header class="pbar"><span class="pt">Fishdex · inventář</span>${status()}</header>
      <div class="plast">
        <p class="k">Poslední úlovek</p>
        <div class="plrow">
          <img src="${img(last.id)}" alt="">
          <div><p class="pn">${last.n}${last.g ? ' <span class="glow">✦ zářivá</span>' : ''}</p>
            <p class="pv" data-sell="${good(last) ? 'good' : 'bad'}">${fb(last.w)} FB${verdict(last)}</p>
            <p class="bpct">${pctText(last)} · ${good(last) ? 'prodej se vyplatí' : 'radši hráči'}</p></div>
        </div>
      </div>
      <p class="psum"><b>${count} ryb · ${fb(sum)} FB</b><span>vyplatí se ${goodRows.length} z ${rows.length} · ${fb(goodSum)} FB</span></p>
      ${table(true)}
    </section>`;
}

function render() {
  document.documentElement.dataset.theme = st.theme;
  const ov = st.view === 'overlay';
  $('page').hidden = ov;
  $('stage').hidden = !ov;
  if (ov) overlay(); else market();
}
function sync() {
  history.replaceState(null, '', `?${new URLSearchParams(st)}`);
  for (const k of Object.keys(st)) $(`m-${k}`).value = st[k];
  render();
}
document.addEventListener('click', e => {
  const t = e.target.closest('summary,[data-only]');
  if (!t) return;
  e.preventDefault();
  if (t.matches('[data-only]')) st.only = st.only === '1' ? '0' : '1';
  else if (t.closest('.inventory')) st.open = st.open === '1' ? '0' : '1';
  else return;
  sync();
});
for (const k of Object.keys(st)) $(`m-${k}`).addEventListener('change', e => { st[k] = e.target.value; sync(); });
sync();
