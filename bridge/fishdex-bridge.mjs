#!/usr/bin/env node
// Fishdex bridge: reads the log the Fishao client itself writes to disk and hands your catches to Fishdex.
//
//   node bridge/fishdex-bridge.mjs [--dir "<folder with packets.log>"] [--port 47613] [--from-start]
//
// Read-only: never talks to the game or its server, never touches the game files, reads only
// packets.log (+ packets.old.log after the game rotates it) in the game's own folder: on Windows
// %APPDATA%\net.fishao.game\Local Store, on macOS ~/Library/... (see paths.mjs).
// Fishdex (https://rountman.github.io or a localhost dev server) connects to http://127.0.0.1:<port>/events.
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { open, writeFile, mkdir, stat } from 'node:fs/promises';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { applyAlbum, applyInventory, inventoryKey, createParser } from './parse.mjs';
import { logDirs, pickLogDir, stateFile } from './paths.mjs';

// Built as fishdex-bridge.exe (Node SEA, see build-exe.mjs) the build injects the fish names and
// a double-clicked window must not vanish before the error can be read.
const IN_EXE = typeof globalThis.__FISHDEX_NAMES__ === 'object';
process.title = 'Fishdex most';
function fatal(msg) {
  console.error(msg);
  // only a double-clicked exe has its own console window to keep open
  if (!IN_EXE || !process.stdin.isTTY) process.exit(1);
  console.error('\nZavři okno, nebo stiskni Enter.');
  process.stdin.resume();
  process.stdin.once('data', () => process.exit(1));
}

const VERSION = 4; // 2: inventory, 3: album + pond, 4: Lucky Raft unlocks
const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const HOME = homedir();
const listDir = (dir) => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};
const DIR_ARG = arg('--dir');
// without --dir the folder is looked up again until the game has written its log (macOS has several candidates)
const findLogDir = () => DIR_ARG ?? pickLogDir(process.platform, logDirs(process.platform, process.env, HOME, listDir), existsSync);
let LOG_DIR = findLogDir();
const PORT = Number(arg('--port') ?? 47613);
const FROM_START = args.includes('--from-start');
const STATE_FILE = stateFile(process.platform, process.env, HOME);
let CURRENT = join(LOG_DIR, 'packets.log');
let OLD = join(LOG_DIR, 'packets.old.log');
function relocate() {
  const dir = findLogDir();
  if (dir === LOG_DIR) return false;
  LOG_DIR = dir;
  CURRENT = join(dir, 'packets.log');
  OLD = join(dir, 'packets.old.log');
  return true;
}
const HEAD_BYTES = 64; // identifies a log file: its first line starts with a timestamp
// only a hash of it is kept: the first line may be the login, and its session id must not end up in state.json
const HEAD_PREFIX = 'sha256:';
const headId = (latin1) => HEAD_PREFIX + createHash('sha256').update(latin1, 'latin1').digest('hex');
const QUEUE_MAX = 1000;
const ORIGINS = new Set(['https://rountman.github.io']);
const isAllowedOrigin = (o) => !!o && (ORIGINS.has(o) || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(o));

// Optional names for the console; the bridge works without them.
const names = (() => {
  if (IN_EXE) return globalThis.__FISHDEX_NAMES__;
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const net = JSON.parse(readFileSync(join(here, '..', 'data', 'fishao_net.json'), 'utf8'));
    return Object.fromEntries(net.fish.map((f) => [f.id, f.name]));
  } catch {
    return {};
  }
})();

// ---- persisted state: where we stopped in which file, and catches Fishdex has not confirmed yet ----
/**
 * @type {{ head: string | null, offset: number, seq: number, queue: any[], inventory: { at: number, items: any[] } | null,
 *   album: { at: number, caught: number[], glowing: number[] } | null, pond: { at: number, fish: number[] } | null,
 *   raft: { at: number, fish: number[] } | null }}
 */
let state = { head: null, offset: 0, seq: 0, queue: [], inventory: null, album: null, pond: null, raft: null };
try {
  state = { ...state, ...JSON.parse(readFileSync(STATE_FILE, 'utf8')) };
} catch {}
// a state from an older bridge holds the raw bytes: hash them, so reading goes on where it stopped
const rawHead = typeof state.head === 'string' && !state.head.startsWith(HEAD_PREFIX);
if (rawHead) state.head = headId(state.head);
let saveTimer = null;
const save = () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      await mkdir(dirname(STATE_FILE), { recursive: true });
      await writeFile(STATE_FILE, JSON.stringify(state));
    } catch (e) {
      console.error('Nejde uložit stav:', e.message);
    }
  }, 300);
};

// ---- reading the log ----
const parser = createParser();
let location = { locationId: null, sublocationId: null };
const clients = new Set();
// the inventory: what the player holds and what the game pays per piece today (null until a snapshot was seen)
let inventory = new Map((state.inventory?.items ?? []).map((it) => [inventoryKey(it), it]));
let inventoryTimer = null;
const fmt = (n) => n.toLocaleString('cs-CZ');
const inventorySummary = () => {
  const items = state.inventory?.items ?? [];
  return `${fmt(items.reduce((s, it) => s + it.count, 0))} ryb, ${fmt(items.reduce((s, it) => s + it.count * (it.worth ?? 0), 0))} FB`;
};
function setInventory(ev) {
  inventory = applyInventory(inventory, ev);
  state.inventory = { at: ev.at ?? Date.now(), items: [...inventory.values()] };
  save();
  // catching up on the log brings bursts of changes: one message for the lot
  clearTimeout(inventoryTimer);
  inventoryTimer = setTimeout(() => broadcast('inventory', state.inventory), 200);
}
// the album (every fish ever caught, normal and glowing) and the backyard pond, as the game last said
function setAlbum(ev) {
  state.album = { at: ev.at ?? Date.now(), ...applyAlbum(state.album, ev) };
  save();
  clearTimeout(albumTimer);
  albumTimer = setTimeout(() => broadcast('album', state.album), 200);
}
let albumTimer = null;
function setPond(ev) {
  state.pond = { at: ev.at ?? Date.now(), fish: ev.fish };
  save();
  broadcast('pond', state.pond);
}
function setRaft(ev) {
  state.raft = { at: ev.at ?? Date.now(), fish: ev.fish };
  save();
  broadcast('raft', state.raft);
}
const albumSummary = () => `${fmt(state.album?.caught.length ?? 0)} ulovených, ${fmt(state.album?.glowing.length ?? 0)} zářivých`;

/**
 * What is not known yet (first run, or a bridge from before the album): the last inventory, album and pond,
 * and the location, from the logs on disk.
 */
function initFromLogs() {
  const want = { inventory: !state.inventory, album: !state.album, pond: !state.pond, raft: !state.raft };
  const p = createParser();
  for (const file of [OLD, CURRENT]) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      for (const ev of p.push(line)) {
        if (ev.type === 'inventory') { if (want.inventory) setInventory(ev); }
        else if (ev.type === 'album') { if (want.album) setAlbum(ev); }
        else if (ev.type === 'pond') { if (want.pond) setPond(ev); }
        else if (ev.type === 'raft') { if (want.raft) setRaft(ev); }
        else if (ev.type === 'location') location = { locationId: ev.locationId, sublocationId: null };
        else if (ev.type === 'sublocation') location = { ...location, sublocationId: ev.sublocationId };
      }
    }
  }
  if (want.inventory && state.inventory) console.log(`Inventář podle logu: ${inventorySummary()}`);
  if (want.album && state.album) console.log(`Album podle logu: ${albumSummary()}`);
  if (want.pond && state.pond) console.log(`Za domem podle logu: ${fmt(state.pond.fish.length)} ryb`);
  if (want.raft && state.raft) console.log(`Lucky Raft podle logu: ${fmt(state.raft.fish.length)} odemčených ryb`);
}

async function headOf(file) {
  if (!existsSync(file)) return null;
  const fh = await open(file, 'r');
  try {
    const buf = Buffer.alloc(HEAD_BYTES);
    const { bytesRead } = await fh.read(buf, 0, HEAD_BYTES, 0);
    return bytesRead === HEAD_BYTES ? headId(buf.toString('latin1')) : null;
  } finally {
    await fh.close();
  }
}

const feed = (text) => {
  for (const line of text.split('\n')) for (const ev of parser.push(line)) onEvent(ev);
};

/**
 * Reads `file` from `from`, feeding whole lines to the parser, and returns the offset just after the last
 * complete line (so it never stops inside a line or a multi-byte character). With `final`, a last line
 * without a newline is fed too (the old file after rotation will not grow any more).
 */
async function readFrom(file, from, final = false) {
  const fh = await open(file, 'r');
  try {
    const { size } = await fh.stat();
    let pos = from;
    const buf = Buffer.alloc(1 << 20);
    while (pos < size) {
      const { bytesRead } = await fh.read(buf, 0, Math.min(buf.length, size - pos), pos);
      if (!bytesRead) break;
      const end = buf.lastIndexOf(0x0a, bytesRead - 1);
      if (end < 0) {
        if (final || bytesRead === buf.length) {
          feed(buf.toString('utf8', 0, bytesRead));
          pos += bytesRead;
          continue;
        }
        break; // a line still being written: wait for the rest
      }
      feed(buf.toString('utf8', 0, end));
      pos += end + 1;
    }
    return pos;
  } finally {
    await fh.close();
  }
}

function onEvent(ev) {
  if (ev.type === 'catch') {
    const item = { seq: ++state.seq, ...ev };
    state.queue.push(item);
    if (state.queue.length > QUEUE_MAX) state.queue.splice(0, state.queue.length - QUEUE_MAX);
    save();
    const name = names[ev.netId] ?? `ryba ${ev.netId}`;
    console.log(`${new Date(ev.at).toLocaleTimeString('cs-CZ')}  ✓ ${name}${ev.glowing ? ' ✦ zářivá' : ''}  ${ev.length} cm${ev.worth != null ? `, ${ev.worth} FB` : ''}`);
    broadcast('catch', item, item.seq);
  } else if (ev.type === 'inventory') {
    setInventory(ev);
    if (ev.snapshot) console.log(`Inventář: ${inventorySummary()}`);
  } else if (ev.type === 'album') {
    setAlbum(ev);
    if (ev.snapshot) console.log(`Album: ${albumSummary()}`);
  } else if (ev.type === 'pond') {
    setPond(ev);
    console.log(`Za domem: ${fmt(ev.fish.length)} ryb`);
  } else if (ev.type === 'raft') {
    setRaft(ev);
    console.log(`Lucky Raft: ${fmt(ev.fish.length)} odemčených ryb`);
  } else {
    if (ev.type === 'location') location = { locationId: ev.locationId, sublocationId: null };
    else location = { ...location, sublocationId: ev.sublocationId };
    broadcast('location', location);
  }
}

let busy = false;
async function tick() {
  if (busy) return;
  busy = true;
  try {
    if (!existsSync(CURRENT)) {
      if (!relocate() || !existsSync(CURRENT)) return;
      console.log(`Čtu ${CURRENT}`);
    }
    const head = await headOf(CURRENT);
    if (!head) return;
    if (state.head === null) {
      // First run: start at the end (or the beginning with --from-start), so old history does not flood in.
      state.head = head;
      state.offset = FROM_START ? 0 : (await stat(CURRENT)).size;
      save();
    } else if (head !== state.head) {
      // The game rotated the log (or it was replaced): finish the old file if it is ours, then start the new one.
      if ((await headOf(OLD)) === state.head) await readFrom(OLD, state.offset, true);
      state.head = head;
      state.offset = 0;
      save();
    }
    const { size } = await stat(CURRENT);
    if (size < state.offset) state.offset = 0;
    if (size > state.offset) {
      const next = await readFrom(CURRENT, state.offset);
      if (next !== state.offset) {
        state.offset = next;
        save();
      }
    }
  } catch (e) {
    console.error('Čtení logu selhalo:', e.message);
  } finally {
    busy = false;
  }
}

// ---- server for Fishdex: Server-Sent Events + acknowledgement ----
function broadcast(event, data, id) {
  const msg = `${id != null ? `id: ${id}\n` : ''}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) res.write(msg);
}

async function handle(req, res) {
  const origin = req.headers.origin;
  const host = req.headers.host ?? '';
  // DNS rebinding guard: only answer requests addressed to this machine.
  if (host !== `127.0.0.1:${PORT}` && host !== `localhost:${PORT}`) return void res.writeHead(421).end();
  if (!isAllowedOrigin(origin)) return void res.writeHead(403).end('Fishdex bridge: origin not allowed');
  const cors = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Private-Network': 'true',
    Vary: 'Origin',
  };
  const url = new URL(req.url ?? '/', `http://${host}`);

  if (req.method === 'OPTIONS') return void res.writeHead(204, cors).end();

  if (req.method === 'GET' && url.pathname === '/events') {
    res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write(`retry: 3000\nevent: hello\ndata: ${JSON.stringify({ version: VERSION, location, inventory: state.inventory, album: state.album, pond: state.pond, raft: state.raft })}\n\n`);
    for (const item of state.queue) res.write(`id: ${item.seq}\nevent: catch\ndata: ${JSON.stringify(item)}\n\n`);
    clients.add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    req.on('close', () => {
      clearInterval(ping);
      clients.delete(res);
    });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/ack') {
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 1000) return void res.writeHead(413, cors).end();
    }
    let upTo;
    try {
      upTo = JSON.parse(raw)?.upTo;
    } catch {}
    if (!Number.isFinite(upTo)) return void res.writeHead(400, cors).end();
    state.queue = state.queue.filter((it) => it.seq > upTo);
    save();
    return void res.writeHead(204, cors).end();
  }

  if (req.method === 'GET' && url.pathname === '/status') {
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
    return void res.end(JSON.stringify({ version: VERSION, logFound: existsSync(CURRENT), pending: state.queue.length, location, inventory: state.inventory ? state.inventory.items.length : null,
      album: state.album ? { caught: state.album.caught.length, glowing: state.album.glowing.length } : null, pond: state.pond ? state.pond.fish.length : null,
      raft: state.raft ? state.raft.fish.length : null }));
  }

  res.writeHead(404, cors).end();
}

// a broken or aborted request (a tab closed mid-send) must never end the bridge
const server = createServer((req, res) => {
  handle(req, res).catch(() => {
    if (res.headersSent) res.destroy();
    else res.writeHead(400).end();
  });
});

server.on('error', (e) => {
  fatal(e.code === 'EADDRINUSE' ? `Port ${PORT} je obsazený: most už nejspíš běží v jiném okně.` : e.message);
});
// the log is read only once the port is ours: a second copy must not write the same state file
server.listen(PORT, '127.0.0.1', () => {
  if (rawHead) save();
  console.log(`Fishdex most běží na http://127.0.0.1:${PORT}`);
  if (existsSync(CURRENT)) console.log(`Čtu ${CURRENT}`);
  else if (DIR_ARG || process.platform !== 'darwin') console.log(`Log zatím neexistuje: ${CURRENT} (spusť hru)`);
  else {
    // macOS: the folder is not verified yet, so say where we look
    console.log('Log hry zatím nevidím (spusť hru). Hledám packets.log v:');
    for (const d of logDirs(process.platform, process.env, HOME, listDir)) console.log(`  ${d}`);
    console.log('Je jinde? Spusť most s --dir "<složka s packets.log>".');
  }
  if (state.queue.length) console.log(`Ve frontě čeká ${state.queue.length} úlovků, pošlou se po připojení Fishdexu.`);
  console.log('Most jen čte log, který hra sama ukládá. Do hry nesahá a nic neposílá ven.');
  console.log('Nech okno otevřené. Ukončení: Ctrl+C nebo zavřít okno.\n');
  if (!state.inventory || !state.album || !state.pond || !state.raft) initFromLogs();
  tick().then(() => setInterval(tick, 1000));
});
