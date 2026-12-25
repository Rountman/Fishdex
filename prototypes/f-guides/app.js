// Mockup Guides. Ryby, kombinace a sety skutečné (data.js z web/src/data), stav deníku UKÁZKOVÝ.
import { FRUIT_FISH, FOSSIL_FISH, SET_FISH } from './data.js';

// jen na fishaofunwiki.com, na fishao.net nejsou (fishao.net zná jen kombinace, které odemykají rybu)
const OTHER_COMBOS = [
  [['Coconut', 'Coconut', 'Coconut'], 'Energie', '5 energie'],
  [['Lemon', 'Orange', 'Lemon'], 'Energie', '10 energie'],
  [['Papaya', 'Papaya', 'Mango'], 'Nástraha', 'Frog Lure'],
  [['Coconut', 'Banana', 'Banana'], 'Prut', 'Brown Simple Rod'],
  [['Kiwi', 'Kiwi', 'Kiwi'], 'Fishbucks', '500 FB'],
];
const FRUITS = ['Banana', 'Coconut', 'Kiwi', 'Lemon', 'Mango', 'Orange', 'Papaya', 'Pineapple', 'Pitaya'];
const PIECES = ['A', 'B', 'C', 'D', 'E'];
const SECTIONS = [['fruits', 'Ovocné kombinace'], ['fossils', 'Fosilie'], ['sets', 'Sety z továrny']];

const q = new URLSearchParams(location.search);
const st = { sec: q.get('sec') || 'fruits', demo: q.get('demo') || 'some', theme: q.get('theme') || 'light', fruit: '', hideDone: false, fstate: 'all' };
const $ = id => document.getElementById(id);
const byRarity = (a, b) => b.r - a.r || a.n.localeCompare(b.n, 'cs');

// ---------- ukázkový deník (stabilní, ne náhodný) ----------
const h = s => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 1009, 7);
const log = { unlocked: {}, caught: {}, pieces: {}, owned: {} };
function seed() {
  for (const k of Object.keys(log)) log[k] = {};
  if (st.demo === 'empty') return;
  const full = st.demo === 'full';
  for (const f of FRUIT_FISH) { log.unlocked[f.id] = full || h(f.id) % 3 === 0; log.caught[f.id] = full || (log.unlocked[f.id] && h(f.id) % 2 === 0); }
  for (const f of FOSSIL_FISH) {
    const n = full ? 5 : [0, 0, 1, 2, 3, 4, 5, 5][h(f.id) % 8];
    log.pieces[f.id] = new Set(PIECES.filter((_, i) => full || (h(f.id + i) % 5 < n)));
    log.caught[f.id] = log.pieces[f.id].size === 5 && (full || h(f.id) % 2 === 0);
  }
  for (const s of SET_FISH) {
    const n = full ? 12 : [12, 9, 4, 0, 11][SET_FISH.indexOf(s)];
    s.items.forEach((it, i) => { log.owned[it.id] = i < n; });
    log.caught[s.id] = full || (n === 12 && h(s.id) % 2 === 0);
  }
}

// ---------- kousky ----------
const stars = r => `<span class="stars" aria-label="${r} z 5 hvězd">${'★'.repeat(r)}<span class="off">${'★'.repeat(5 - r)}</span></span>`;
const fruit = f => `<span class="fruit" data-f="${f}"><i aria-hidden="true"></i>${f}</span>`;
const combo = fr => `<ol class="combo" aria-label="${fr.join(', ')}">${fr.map((f, i) => `<li>${fruit(f)}</li>${i < 2 ? '<li class="plus" aria-hidden="true">+</li>' : ''}`).join('')}</ol>`;
const stamp = (on, text = 'ULOVENO') => `<span class="stamp" data-on="${on}">${text}</span>`;
const bar = (n, of) => `<span class="bar" aria-hidden="true"><span style="width:${(n / of) * 100}%"></span></span>`;
const count = (n, of) => `<span class="ct"><b>${n}</b>/${of}</span>`;

function totals() {
  return {
    fruits: [FRUIT_FISH.filter(f => log.unlocked[f.id]).length, FRUIT_FISH.length, 'odemčeno'],
    fossils: [FOSSIL_FISH.filter(f => log.pieces[f.id]?.size === 5).length, FOSSIL_FISH.length, 'kompletních'],
    sets: [SET_FISH.filter(s => s.items.every(i => log.owned[i.id])).length, SET_FISH.length, 'kompletních setů'],
  };
}

function index() {
  const t = totals();
  return `<nav aria-labelledby="idx"><h2 class="idxTitle" id="idx">Guides</h2><ul class="list">${SECTIONS.map(([id, name]) => `
    <li><button type="button" data-sec="${id}" aria-pressed="${st.sec === id}">
      <span class="nm">${name}</span>${count(t[id][0], t[id][1])}
      <span class="sub2">${t[id][2]}</span>${bar(t[id][0], t[id][1])}</button></li>`).join('')}</ul></nav>`;
}
function mobileSwitch() {
  return `<div class="seg" role="group" aria-label="Část">${SECTIONS.map(([id, name]) =>
    `<button type="button" data-sec="${id}" aria-pressed="${st.sec === id}">${name}</button>`).join('')}</div>`;
}

// ---------- Ovocné kombinace ----------
function fruits() {
  const has = fr => !st.fruit || fr.includes(st.fruit);
  const fish = FRUIT_FISH.filter(f => has(f.fr) && !(st.hideDone && log.unlocked[f.id])).sort(byRarity);
  const other = OTHER_COMBOS.filter(c => has(c[0]));
  const done = FRUIT_FISH.filter(f => log.unlocked[f.id]).length;
  return `
    <div class="slip">
      <p class="k">Ovocné kombinace · Palm Island</p>
      <h2 class="title">Tři ovoce, v tomhle pořadí</h2>
      <p class="note">Jahni na Palm Islandu rozmačká tři ovoce. Správná kombinace odemkne rybu, která pak bere na Palm Islandu.
        Odemčeno je totéž jako přepínač v detailu ryby a v Rybách › Palm Island.</p>
      <p class="tally">${count(done, FRUIT_FISH.length)} ryb odemčeno ${bar(done, FRUIT_FISH.length)}</p>
    </div>
    <div class="controls">
      <div class="fruitpick" role="group" aria-label="Jen kombinace s ovocem">
        <span class="lbl">Obsahuje</span>
        <button type="button" class="chip" data-fruit="" aria-pressed="${!st.fruit}">Vše</button>
        ${FRUITS.map(f => `<button type="button" class="chip fchip" data-fruit="${f}" aria-pressed="${st.fruit === f}">${fruit(f)}</button>`).join('')}
      </div>
      <button type="button" class="toggle" data-hide aria-pressed="${st.hideDone}"><span class="box" aria-hidden="true"></span>Skrýt odemčené</button>
    </div>
    <h3 class="group">Odemyká rybu <small>${fish.length}</small></h3>
    ${fish.length ? `<ul class="rows">${fish.map(f => `
      <li class="row" data-caught="${!!log.caught[f.id]}">
        ${combo(f.fr)}
        <span class="arrow" aria-hidden="true">→</span>
        <button type="button" class="res fishres" aria-label="Detail: ${f.n}">
          <span class="thumb"><img src="../../web/public/fish/${f.id}.webp" alt="" loading="lazy"></span>
          <span class="rtext"><span class="rname">${f.n}</span>${stars(f.r)}</span>
          ${stamp(!!log.caught[f.id])}
        </button>
        <button type="button" class="icon-btn icon-btn--unlocked lockbtn" data-unlock="${f.id}" aria-pressed="${!!log.unlocked[f.id]}" title="Odemčeno">
          <svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="${log.unlocked[f.id] ? 'M8 11V7a4 4 0 0 1 7.5-2' : 'M8 11V7a4 4 0 0 1 8 0v4'}"/></svg>
        </button>
      </li>`).join('')}</ul>` : `<p class="empty">${st.hideDone ? 'Všechny ryby s tímhle ovocem máš odemčené.' : 'Žádná kombinace s tímhle ovocem neodemyká rybu.'}</p>`}
    <h3 class="group">Ostatní odměny <small>${other.length}</small></h3>
    ${other.length ? `<ul class="rows">${other.map(([fr, kind, what]) => `
      <li class="row other">${combo(fr)}<span class="arrow" aria-hidden="true">→</span>
        <span class="res"><span class="rtext"><span class="kind">${kind}</span><span class="rname">${what}</span></span></span></li>`).join('')}</ul>` : '<p class="empty">S tímhle ovocem žádná.</p>'}
    <p class="src">Ryby: fishao.net. Ostatní odměny jen podle fishaofunwiki.com, na oficiální wiki nejsou.</p>`;
}

// ---------- Fosilie ----------
function fossilState(f) { const n = log.pieces[f.id]?.size ?? 0; return n === 5 ? 'done' : n ? 'started' : 'none'; }
function fossils() {
  const groups = { all: 'Všechny', none: 'Nezačaté', started: 'Rozpracované', done: 'Kompletní' };
  const n = k => k === 'all' ? FOSSIL_FISH.length : FOSSIL_FISH.filter(f => fossilState(f) === k).length;
  const list = FOSSIL_FISH.filter(f => st.fstate === 'all' || fossilState(f) === st.fstate).sort(byRarity);
  const pieces = FOSSIL_FISH.reduce((s, f) => s + (log.pieces[f.id]?.size ?? 0), 0);
  return `
    <div class="slip">
      <p class="k">Fosilie · Lost Valley 2</p>
      <h2 class="title">Pět fosilií, jedna ryba</h2>
      <p class="note">Každou z 45 pravěkých ryb odemknou fosilie A, B, C, D a E. S kompletní sadou ryba bere v Lost Valley 2
        (na pravěkou návnadu). Kde se jednotlivé fosilie hledají, neuvádí ani jedna wiki.</p>
      <p class="tally">${count(n('done'), 45)} ryb odemčeno · ${count(pieces, 225)} fosilií ${bar(pieces, 225)}</p>
    </div>
    <div class="controls">
      <div class="seg seg--state" role="group" aria-label="Stav sady">${Object.entries(groups).map(([k, l]) =>
        `<button type="button" data-fstate="${k}" aria-pressed="${st.fstate === k}">${l} <small>${n(k)}</small></button>`).join('')}</div>
    </div>
    ${list.length ? `<ul class="grid">${list.map(f => {
      const have = log.pieces[f.id] ?? new Set(); const done = have.size === 5;
      return `<li class="card fossil" data-done="${done}" data-caught="${!!log.caught[f.id]}">
        <button type="button" class="art" aria-label="Detail: ${f.n}"><img src="../../web/public/fish/${f.id}.webp" alt="" loading="lazy">
          ${stamp(done, 'ODEMČENO')}</button>
        <h3 class="name">${f.n}</h3>
        <p class="meta">${stars(f.r)}<span>${done ? (log.caught[f.id] ? 'ulovená' : 'ještě neulovená') : `${have.size}/5`}</span></p>
        <div class="pieces" role="group" aria-label="Fosilie ${f.n}">${PIECES.map(p =>
          `<button type="button" data-piece="${f.id}:${p}" aria-pressed="${have.has(p)}" aria-label="Fosilie ${p}">${p}</button>`).join('')}</div>
      </li>`; }).join('')}</ul>`
      : `<p class="empty">${st.fstate === 'done' ? 'Zatím žádná kompletní sada. Odškrtni fosilie A–E u ryby.' : st.fstate === 'started' ? 'Nic rozpracovaného.' : 'Všechny sady máš kompletní.'}</p>`}
    <p class="src">Ryby a sady: fishao.net. Kousky A–E podle fishaofunwiki.com.</p>`;
}

// ---------- Sety z továrny ----------
function sets() {
  const done = SET_FISH.filter(s => s.items.every(i => log.owned[i.id])).length;
  return `
    <div class="slip">
      <p class="k">Továrna na nábytek</p>
      <h2 class="title">Celý set, nová ryba</h2>
      <p class="note">Pět ryb bere v továrně na nábytek jen tomu, kdo má kompletní set. Kusy se počítají z tvé záložky Nábytek,
        tady se nic zvlášť neodškrtává.</p>
      <p class="tally">${count(done, SET_FISH.length)} setů kompletních ${bar(done, SET_FISH.length)}</p>
    </div>
    <ul class="sets">${[...SET_FISH].sort(byRarity).map(s => {
      const own = s.items.filter(i => log.owned[i.id]).length; const full = own === s.items.length;
      return `<li class="setrow" data-done="${full}">
        <div class="setinfo">
          <h3 class="setname">${s.setName}</h3>
          <p class="setct">${count(own, s.items.length)} kusů ${full ? '<span class="okay">set kompletní</span>' : `<span class="miss">chybí ${s.items.length - own}</span>`}</p>
          ${bar(own, s.items.length)}
          <ul class="items">${s.items.map(i => `<li data-own="${!!log.owned[i.id]}" title="${i.n}${log.owned[i.id] ? '' : ' · chybí'}">
            <img src="../../web/public/furniture/${i.id}.webp" alt="${i.n}${log.owned[i.id] ? '' : ', chybí'}" loading="lazy"></li>`).join('')}</ul>
          <button type="button" class="link">Otevřít set v Nábytku →</button>
        </div>
        <span class="arrow" aria-hidden="true">→</span>
        <button type="button" class="card setfish" data-caught="${!!log.caught[s.id]}" data-locked="${!full}" aria-label="Detail: ${s.n}">
          <span class="art"><img src="../../web/public/fish/${s.id}.webp" alt="" loading="lazy">${stamp(!!log.caught[s.id])}</span>
          <span class="name">${s.n}</span><span class="meta">${stars(s.r)}<span>${full ? 'bere' : 'zamčeno'}</span></span>
        </button>
      </li>`; }).join('')}</ul>
    <p class="src">Ryby a sety: fishao.net, kusy setů: záložka Nábytek (fishaofunwiki.com).</p>`;
}

function render() {
  document.documentElement.dataset.theme = st.theme;
  $('side').innerHTML = index();
  $('log').innerHTML = mobileSwitch() + ({ fruits, fossils, sets })[st.sec]();
}
function sync() {
  history.replaceState(null, '', `?${new URLSearchParams({ sec: st.sec, demo: st.demo, theme: st.theme })}`);
  $('m-demo').value = st.demo; $('m-theme').value = st.theme;
  render();
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-sec],[data-fruit],[data-hide],[data-unlock],[data-piece],[data-fstate]');
  if (!t) return;
  const d = t.dataset;
  if (d.sec) { st.sec = d.sec; return sync(); }
  if (d.fruit !== undefined) st.fruit = st.fruit === d.fruit ? '' : d.fruit;
  else if (d.hide !== undefined) st.hideDone = !st.hideDone;
  else if (d.unlock) log.unlocked[d.unlock] = !log.unlocked[d.unlock];
  else if (d.fstate) st.fstate = d.fstate;
  else if (d.piece) {
    const [id, p] = d.piece.split(':'); const s = log.pieces[id] ??= new Set();
    s.has(p) ? s.delete(p) : s.add(p);
  }
  render();
});
$('m-demo').addEventListener('change', e => { st.demo = e.target.value; seed(); sync(); });
$('m-theme').addEventListener('change', e => { st.theme = e.target.value; sync(); });
seed(); sync();
