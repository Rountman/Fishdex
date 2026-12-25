// Builds the bridge as one program, no Node install needed:
//   Windows -> bridge/dist/fishdex-bridge.exe
//   macOS   -> bridge/dist/fishdex-bridge (+ fishdex-bridge-macos.zip for the release), ad-hoc signed
// Node "single executable application": bundle -> SEA blob -> injected into a copy of this node binary,
// so build on the system (and CPU) the program is for.
//   cd bridge && npm install && npm run build:exe
import { build } from 'esbuild';
import { inject } from 'postject';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAC = process.platform === 'darwin';
const WIN = process.platform === 'win32';
if (!MAC && !WIN) throw new Error('fishdex-bridge se staví jen na Windows nebo macOS.');
const name = WIN ? 'fishdex-bridge.exe' : 'fishdex-bridge';

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, 'dist');
// everything is built aside first: the old exe may be running (Windows locks it), it is replaced only at the end
const work = join(dist, '.build');
const bundle = join(work, 'bundle.cjs');
const blob = join(work, 'sea-prep.blob');
const config = join(work, 'sea-config.json');
const built = join(work, name);
const exe = join(dist, name);

rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });

// fish names for the console window, from data/ (the exe has no repo next to it)
const net = JSON.parse(readFileSync(join(here, '..', 'data', 'fishao_net.json'), 'utf8'));
const names = Object.fromEntries(net.fish.map((f) => [f.id, f.name]));

await build({
  entryPoints: [join(here, 'fishdex-bridge.mjs')],
  bundle: true,
  platform: 'node',
  format: 'cjs', // a SEA main script is CommonJS
  target: `node${process.versions.node.split('.')[0]}`,
  outfile: bundle,
  banner: { js: `globalThis.__FISHDEX_NAMES__ = ${JSON.stringify(names)};` },
  logOverride: { 'empty-import-meta': 'silent' }, // import.meta.url is only used outside the exe
});

writeFileSync(config, JSON.stringify({ main: bundle, output: blob, disableExperimentalSEAWarning: true, useSnapshot: false, useCodeCache: false }));
execFileSync(process.execPath, ['--experimental-sea-config', config], { stdio: 'inherit' });

copyFileSync(process.execPath, built);
// macOS runs only signed code on Apple Silicon: drop Node's signature, inject, then sign ad hoc (no Apple ID)
if (MAC) execFileSync('codesign', ['--remove-signature', built], { stdio: 'inherit' });
await inject(built, 'NODE_SEA_BLOB', readFileSync(blob), {
  sentinelFuse: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
  ...(MAC && { machoSegmentName: 'NODE_SEA' }),
});
if (MAC) execFileSync('codesign', ['--sign', '-', built], { stdio: 'inherit' });

try {
  // macOS: a new file, not new bytes in a running program's file (that would break its signature)
  if (MAC) rmSync(exe, { force: true });
  copyFileSync(built, exe);
} catch (e) {
  if (e.code !== 'EBUSY' && e.code !== 'EPERM') throw e;
  console.error(`\n${name} právě běží: zavři jeho okno a spusť build znovu.\nNový most je zatím tady: ${built}`);
  process.exit(1);
}
rmSync(work, { recursive: true, force: true });

// a zip keeps the executable bit (a bare download would lose it); ditto is what Finder itself uses
if (MAC) {
  const zip = join(dist, 'fishdex-bridge-macos.zip');
  rmSync(zip, { force: true });
  execFileSync('ditto', ['-c', '-k', '--keepParent', exe, zip], { stdio: 'inherit' });
  console.log(`\n${zip}`);
}

console.log(`\n${exe}  (${(statSync(exe).size / 1e6).toFixed(0)} MB, Node ${process.versions.node})`);
