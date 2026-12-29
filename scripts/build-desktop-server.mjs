import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'dist-server');

fs.mkdirSync(outDir, { recursive: true });

await build({
  entryPoints: [path.join(rootDir, 'server.ts')],
  outfile: path.join(outDir, 'server.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  packages: 'external',
  sourcemap: false,
  logLevel: 'info',
});

console.log('Desktop server bundled to dist-server/server.mjs');

await build({
  entryPoints: [path.join(rootDir, 'src/main/omt/omtWorker.ts')],
  outfile: path.join(outDir, 'omtWorker.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['electron', 'koffi'],
  sourcemap: false,
  logLevel: 'info',
  logOverride: { 'empty-import-meta': 'silent' },
});

await build({
  entryPoints: [path.join(rootDir, 'src/main/omt/omtManager.ts')],
  outfile: path.join(outDir, 'omtManager.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['electron', 'koffi'],
  sourcemap: false,
  logLevel: 'info',
  logOverride: { 'empty-import-meta': 'silent' },
});

console.log('OMT worker & manager bundled to dist-server/omtWorker.cjs & dist-server/omtManager.cjs');

await build({
  entryPoints: [path.join(rootDir, 'src/main/bible/bibleManager.ts')],
  outfile: path.join(outDir, 'bibleManager.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['electron', 'sql.js'],
  sourcemap: false,
  logLevel: 'info',
  logOverride: { 'empty-import-meta': 'silent' },
});

console.log('Bible manager bundled to dist-server/bibleManager.cjs');


