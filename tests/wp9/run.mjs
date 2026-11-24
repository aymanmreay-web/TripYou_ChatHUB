// يشغّل اختبارات WP9 (تحديد جماعي + محادثة جديدة): يبني ملف الاختبار
// بـ esbuild مع بدائل وهمية للقاعدة و next/server و serverAuth و access
// و evolution و trash/server، ثم ينفّذه بـ node — نفس نمط tests/wp8.
// التشغيل من جذر المستودع: node tests/wp9/run.mjs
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
  name: 'wp9-mocks',
  setup(b) {
    b.onResolve({ filter: /^next\/server$/ }, () => ({ path: mock('shim-next.mjs') }));
    b.onResolve({ filter: /^\.\.?\/(?:.*\/)?pg$/ }, () => ({ path: mock('mock-pg.mjs') }));
    b.onResolve({ filter: /serverAuth$/ }, () => ({ path: mock('shim-auth.mjs') }));
    b.onResolve({ filter: /lib\/access$/ }, () => ({ path: mock('shim-access.mjs') }));
    b.onResolve({ filter: /lib\/evolution$/ }, () => ({ path: mock('shim-evolution.mjs') }));
    b.onResolve({ filter: /trash\/server$/ }, () => ({ path: mock('shim-trash.mjs') }));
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
