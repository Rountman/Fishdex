// The running bridge from the outside: who may talk to it, what it gives away, and that bad requests do not end it.
// Runs the real program on a free port over a made-up log, with its state in a temporary folder.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { connect, createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stateFile } from './paths.mjs';

const WEB = 'https://rountman.github.io';
const here = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'fishdex-bridge-'));
const env = { ...process.env, APPDATA: dir, HOME: dir, XDG_CONFIG_HOME: dir };
const STATE = stateFile(process.platform, env, process.platform === 'win32' ? homedir() : dir);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// the first line is a login: its session id sits within the first 64 bytes
const line = (s, way, o) => `2026-12-25 10:00:0${s}.000 ${way} ${JSON.stringify(o)}\n`;
const LOG =
  line(0, '-->', { reqId: 1, d: { sid: 'SECRET-sid' }, t: 'protocol.cr.LoginReq' }) +
  line(1, '<--', {
    t: 'protocol.sr.UpdateResp',
    d: {
      data: { charView: '{"n":"SECRET-other"}', email: 'SECRET-mail', inventory: '[{"qualityLeft":2,"resourceId":400,"resourceType":5,"worth":4,"x":"SECRET-item"}]' },
      login: 'SECRET-login',
    },
  }) +
  line(2, '-->', { reqId: 2, d: { protect_key: 'SECRET-key' }, t: 'protocol.cr.FishingRsltReq' });

let port;
let bridge;

async function start() {
  bridge = spawn(process.execPath, [join(here, 'fishdex-bridge.mjs'), '--dir', dir, '--port', String(port)], { env });
  for (let i = 0; i < 100; i++) {
    await sleep(50);
    if ((await call('/status')).status === 200) return;
  }
  throw new Error('the bridge did not start');
}

async function stop() {
  if (bridge.exitCode !== null) return;
  const gone = new Promise((r) => bridge.once('exit', r));
  bridge.kill();
  await gone;
}

/** One request; an event stream is cut after a moment, `body` is what came until then. */
function call(path, { method = 'GET', origin = WEB, host = `127.0.0.1:${port}`, body } = {}) {
  return new Promise((resolve) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers: { Host: host, ...(origin && { Origin: origin }) } }, (res) => {
      let text = '';
      const done = () => {
        resolve({ status: res.statusCode, cors: res.headers['access-control-allow-origin'], body: text });
        req.destroy();
      };
      res.on('data', (d) => (text += d));
      res.on('end', done);
      setTimeout(done, 300);
    });
    req.on('error', (e) => resolve({ status: 0, error: e.code }));
    req.end(body);
  });
}

before(async () => {
  writeFileSync(join(dir, 'packets.log'), LOG);
  port = await new Promise((r) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => r(p));
    });
  });
  await start();
});
after(async () => {
  await stop();
  rmSync(dir, { recursive: true, force: true });
});

test('only Fishdex and local dev servers get an answer', async () => {
  for (const origin of [null, 'null', 'https://evil.com', `${WEB}.evil.com`, 'http://rountman.github.io', 'http://localhost.evil.com:80', 'http://localhost:1@evil.com']) {
    const r = await call('/events', { origin });
    assert.equal(r.status, 403, String(origin));
    assert.equal(r.cors, undefined);
  }
  assert.equal((await call('/events', { host: `evil.com:${port}` })).status, 421); // DNS rebinding
  assert.equal((await call('/status')).cors, WEB);
  assert.equal((await call('/status', { origin: 'http://localhost:5173' })).status, 200);
});

test('nothing private from the log is sent or stored', async () => {
  const { body } = await call('/events');
  assert.match(body, /"netId":400/);
  assert.doesNotMatch(body, /SECRET/);
  await sleep(1500); // the state is written shortly after the log is read
  const state = readFileSync(STATE, 'utf8');
  assert.doesNotMatch(state, /SECRET/);
  assert.match(JSON.parse(state).head, /^sha256:[0-9a-f]{64}$/);
});

test('broken requests are refused and the bridge keeps running', async () => {
  for (const body of ['xx', 'null', '', '{}', '{"upTo":"x"}']) assert.equal((await call('/ack', { method: 'POST', body })).status, 400, body);
  assert.equal((await call('//')).status, 400);
  assert.equal((await call('/ack', { method: 'POST', body: 'x'.repeat(2000) })).status, 413);
  // a tab closed in the middle of sending
  await new Promise((resolve) => {
    const s = connect(port, '127.0.0.1', () => {
      s.write(`POST /ack HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nOrigin: ${WEB}\r\nContent-Length: 50\r\n\r\n{"up`);
      setTimeout(() => resolve(s.destroy()), 100);
    });
  });
  await sleep(200);
  assert.equal(bridge.exitCode, null);
  assert.equal((await call('/ack', { method: 'POST', body: '{"upTo":0}' })).status, 204);
});

test('the state of an older bridge (raw first bytes) goes on where it stopped', async () => {
  await stop();
  const raw = Buffer.from(LOG).toString('latin1', 0, 64);
  const offset = Buffer.byteLength(LOG);
  mkdirSync(dirname(STATE), { recursive: true });
  writeFileSync(STATE, JSON.stringify({ head: raw, offset, seq: 7, queue: [{ seq: 7, type: 'catch', netId: 400 }] }));
  await start();
  await sleep(1500);
  const state = JSON.parse(readFileSync(STATE, 'utf8'));
  assert.equal(state.head, `sha256:${createHash('sha256').update(raw, 'latin1').digest('hex')}`);
  assert.equal(state.offset, offset);
  assert.equal(state.seq, 7);
  assert.equal(state.queue.length, 1);
});
