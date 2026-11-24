// يشغّل اختبارات WP8 (تثبيت/أرشفة المحادثات + chat.start): يبني ملف
// الاختبار بـ esbuild مع بدائل وهمية للقاعدة و next/server و serverAuth،
// ثم ينفّذه بـ node — نفس نمط tests/contacts في هذا المستودع.
// التشغيل من جذر المستودع: node tests/wp8/run.mjs
import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'out');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const mock = (n) => path.join(HERE, n);
const plugin = {
  name: 'wp8-mocks',
  setup(b) {
    b.onResolve({ filter: /^next\/server$/ }, () => ({ path: mock('shim-next.mjs') }));
    b.onResolve({ filter: /^\.\.?\/(?:.*\/)?pg$/ }, () => ({ path: mock('mock-pg.mjs') }));
    b.onResolve({ filter: /serverAuth$/ }, () => ({ path: mock('shim-auth.mjs') }));
  },
};

await build({
  entryPoints: [path.join(HERE, 'test.ts')],
  outfile: path.join(OUT, 'test.mjs'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  plugins: [plugin],
  logLevel: 'error',
});
await import(pathToFileURL(path.join(OUT, 'test.mjs')).href);
