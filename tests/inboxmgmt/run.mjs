// يشغّل اختبارات المرحلة 1 من إعادة هيكلة إدارة الصناديق: يبني ملفات
// الاختبار بـ esbuild ثم ينفّذها بـ node — نفس نمط tests/inbox.
import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'out');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

for (const entry of ['test.ts']) {
  const outName = entry.replace(/\.ts$/, '.mjs');
  const shimPlugin = {
    name: 'inboxmgmt-shims',
    setup(b) {
      // next/server (يصل عبر serverAuth من inboxPolicy) ينكسر عند تجميعه
      // ESM — بديل شكلي بنمط tests/lockdb.
      b.onResolve({ filter: /^next\/server$/ }, () => ({ path: path.join(HERE, 'shim-next.mjs') }));
    },
  };
  await build({
    entryPoints: [path.join(HERE, entry)],
    outfile: path.join(OUT, outName),
    bundle: true,
    format: 'esm',
    platform: 'node',
    plugins: [shimPlugin],
    logLevel: 'error',
  });
  await import(pathToFileURL(path.join(OUT, outName)).href);
}
