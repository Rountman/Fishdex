// ==UserScript==
// @name         Fishdex – ceny z trhu
// @namespace    https://rountman.github.io/Fishdex/
// @version      1.2.0
// @description  Když otevřeš trh na fishao.net, pošle ceny do Fishdexu a pak každou hodinu znovu, dokud je stránka otevřená. V záložce Trh je pak uvidí všichni.
// @match        https://www.fishao.net/wiki/market*
// @match        https://fishao.net/wiki/market*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @connect      fishdex-api.entonypecka.workers.dev
// @run-at       document-idle
// @downloadURL  https://rountman.github.io/Fishdex/fishdex-market.user.js
// @updateURL    https://rountman.github.io/Fishdex/fishdex-market.user.js
// ==/UserScript==

// Runs only while you have the market page open yourself: it takes the data your browser loads for
// that page anyway (/wiki/market/__data.json) and sends it to the Fishdex API with your key, then again
// every hour while the page stays open. Nothing runs once the page is closed.
(function () {
  'use strict';
  const API = 'https://fishdex-api.entonypecka.workers.dev/market/submit';
  /** Prices can change during the day: send every hour while the page is open (the API keeps a new snapshot only when they changed). */
  const HOUR = 3600e3;
  /** Opening the page again soon after a send does not send again (the menu command "poslat teď" always sends). */
  const GAP = 55 * 60e3;

  function key(ask) {
    let k = GM_getValue('key', '');
    if (!k || ask) {
      const v = window.prompt('Fishdex: vlož klíč pro posílání cen (MARKET_SUBMIT_KEY).', k);
      if (v === null) return k;
      k = v.trim();
      GM_setValue('key', k);
    }
    return k;
  }

  function note(text, ok) {
    const el = document.createElement('div');
    el.textContent = text;
    el.setAttribute('role', 'status');
    Object.assign(el.style, {
      position: 'fixed', right: '16px', bottom: '16px', zIndex: 2147483647, maxWidth: '360px', padding: '10px 14px',
      font: '14px/1.4 system-ui, sans-serif', color: '#fff', background: ok ? '#1f5c3d' : '#7a1f1f',
      borderRadius: '4px', boxShadow: '0 6px 20px rgba(0,0,0,.35)',
    });
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 9000);
  }

  async function send(force) {
    if (!force && Date.now() - GM_getValue('sentAt', 0) < GAP) return;
    const k = key(false);
    if (!k) { note('Fishdex: chybí klíč (menu Tampermonkey → Fishdex: změnit klíč).', false); return; }
    let body;
    try {
      const res = await fetch('/wiki/market/__data.json', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      body = await res.text();
    } catch (e) {
      note('Fishdex: data trhu se nepodařilo načíst (' + e.message + ').', false);
      return;
    }
    GM_xmlhttpRequest({
      method: 'POST', url: API, data: body,
      headers: { Authorization: 'Bearer ' + k, 'Content-Type': 'application/json' },
      onload(r) {
        let j = {};
        try { j = JSON.parse(r.responseText); } catch { /* not JSON */ }
        if (r.status === 200) {
          GM_setValue('sentAt', Date.now());
          note('Fishdex: ceny odeslány (' + j.fish + ' ryb, ' + (j.result === 'new' ? 'nové' : 'beze změny') + ')'
            + (j.outOfRangeCount ? ', mimo náš odhad: ' + j.outOfRangeCount + ' (detail v konzoli)' : '') + '.', true);
          if (j.outOfRangeCount) console.info('Fishdex: ceny mimo náš odhad', j.outOfRange);
        } else if (r.status === 401) {
          note('Fishdex: špatný klíč (menu Tampermonkey → Fishdex: změnit klíč).', false);
        } else {
          note('Fishdex: odeslání selhalo (' + r.status + ' ' + (j.reason || j.error || '') + ').', false);
        }
      },
      onerror() { note('Fishdex: API Fishdexu není dostupné.', false); },
    });
  }

  GM_registerMenuCommand('Fishdex: poslat ceny teď', () => send(true));
  GM_registerMenuCommand('Fishdex: změnit klíč', () => key(true));
  send(false);
  setInterval(() => send(false), HOUR);
})();
