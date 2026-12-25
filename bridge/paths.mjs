// Where the Fishao client keeps packets.log and where the bridge keeps its own state, per system.
// Pure functions (the file system comes in as arguments) so they can be tested on any machine.
import { posix, win32 } from 'node:path';

// paths are built for the target system, not the one running the tests
const joinFor = (platform) => (platform === 'win32' ? win32.join : posix.join);

const APP_ID = 'net.fishao.game';
const STORE = 'Local Store';

/**
 * Folders that may hold packets.log, most likely first.
 * Windows: the AIR application storage directory, %APPDATA%\net.fishao.game\Local Store (verified).
 * macOS (not verified on a real Mac yet): AIR 3.3+ uses ~/Library/Application Support/<app id>/Local Store,
 * older AIR ~/Library/Preferences/<app id>/Local Store, a sandboxed app its container. `list(dir)` returns
 * the folder names inside dir (or []), so a differently named Fishao folder is found too.
 * @param {string} platform process.platform
 * @param {Record<string, string | undefined>} env
 * @param {string} home
 * @param {(dir: string) => string[]} [list]
 */
export function logDirs(platform, env, home, list = () => []) {
  const join = joinFor(platform);
  if (platform === 'win32') return [join(env.APPDATA ?? join(home, 'AppData', 'Roaming'), APP_ID, STORE)];
  if (platform === 'darwin') {
    const support = join(home, 'Library', 'Application Support');
    const prefs = join(home, 'Library', 'Preferences');
    const dirs = [
      join(support, APP_ID, STORE),
      join(prefs, APP_ID, STORE),
      join(home, 'Library', 'Containers', APP_ID, 'Data', 'Library', 'Application Support', APP_ID, STORE),
    ];
    for (const base of [support, prefs]) {
      for (const name of list(base)) if (/fishao/i.test(name)) dirs.push(join(base, name, STORE));
    }
    return [...new Set(dirs)];
  }
  // Linux and others: no official client, kept for development
  return [join(env.XDG_CONFIG_HOME ?? join(home, '.config'), APP_ID, STORE)];
}

/** The first folder that already has packets.log, else the most likely one. */
export function pickLogDir(platform, dirs, exists) {
  const join = joinFor(platform);
  return dirs.find((d) => exists(join(d, 'packets.log'))) ?? dirs[0];
}

/** The bridge's own state.json: next to the game's data, outside it. */
export function stateFile(platform, env, home) {
  const join = joinFor(platform);
  const base =
    platform === 'win32' ? (env.APPDATA ?? join(home, 'AppData', 'Roaming'))
    : platform === 'darwin' ? join(home, 'Library', 'Application Support')
    : (env.XDG_CONFIG_HOME ?? join(home, '.config'));
  return join(base, 'fishdex-bridge', 'state.json');
}
