// يشغّل اختبارات قائمة المحادثات: يبني test.ts بـ esbuild ثم ينفّذه بـ node.
// نفس نمط tests/permissions و tests/tasks و tests/signatures في هذا المستودع.
import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'out');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

await build({
  entryPoints: [path.join(HERE, 'test.ts')],
  outfile: path.join(OUT, 'test.mjs'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  logLevel: 'error',
});

await import(pathToFileURL(path.join(OUT, 'test.mjs')).href);
