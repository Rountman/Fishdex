import { test } from 'node:test';
import assert from 'node:assert/strict';
import { logDirs, pickLogDir, stateFile } from './paths.mjs';

test('Windows keeps the verified AIR folder', () => {
  const env = { APPDATA: 'C:\\Users\\a\\AppData\\Roaming' };
  assert.deepEqual(logDirs('win32', env, 'C:\\Users\\a'), ['C:\\Users\\a\\AppData\\Roaming\\net.fishao.game\\Local Store']);
  assert.equal(stateFile('win32', env, 'C:\\Users\\a'), 'C:\\Users\\a\\AppData\\Roaming\\fishdex-bridge\\state.json');
});

test('macOS tries Application Support, Preferences, the container, then any Fishao folder', () => {
  const list = (dir) => (dir.endsWith('Application Support') ? ['Adobe', 'net.fishao.game', 'Fishao.12AB'] : dir.endsWith('Preferences') ? ['com.apple.x'] : []);
  assert.deepEqual(logDirs('darwin', {}, '/Users/a', list), [
    '/Users/a/Library/Application Support/net.fishao.game/Local Store',
    '/Users/a/Library/Preferences/net.fishao.game/Local Store',
    '/Users/a/Library/Containers/net.fishao.game/Data/Library/Application Support/net.fishao.game/Local Store',
    '/Users/a/Library/Application Support/Fishao.12AB/Local Store',
  ]);
  assert.equal(stateFile('darwin', {}, '/Users/a'), '/Users/a/Library/Application Support/fishdex-bridge/state.json');
});

test('the folder that already has packets.log wins, else the most likely one', () => {
  const dirs = logDirs('darwin', {}, '/Users/a');
  assert.equal(pickLogDir('darwin', dirs, (f) => f === '/Users/a/Library/Preferences/net.fishao.game/Local Store/packets.log'), dirs[1]);
  assert.equal(pickLogDir('darwin', dirs, () => false), dirs[0]);
});
