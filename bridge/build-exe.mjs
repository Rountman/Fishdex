// Builds bridge/dist/fishdex-bridge.exe: the bridge as one Windows program, no Node install needed.
// Node "single executable application": bundle -> SEA blob -> injected into a copy of this node.exe.
//   cd bridge && npm install && npm run build:exe
import { build } from 'esbuild';
import { inject } from 'postject';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, 'dist');
const bundle = join(dist, 'bundle.cjs');
const blob = join(dist, 'sea-prep.blob');
const config = join(dist, 'sea-config.json');
const exe = join(dist, 'fishdex-bridge.exe');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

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

copyFileSync(process.execPath, exe);
await inject(exe, 'NODE_SEA_BLOB', readFileSync(blob), { sentinelFuse: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2' });

console.log(`\n${exe}  (${(statSync(exe).size / 1e6).toFixed(0)} MB, Node ${process.versions.node})`);
