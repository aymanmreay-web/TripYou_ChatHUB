// مُشغِّل اختبارات LOCK-DB: يجمع test.ts بـ esbuild مع طبقات بديلة
// (next/server + pg + serverAuth + lib/access) ثم يشغّله.
// التشغيل من جذر المستودع: node tests/lockdb/run.mjs
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const outfile = join(here, '.bundle.mjs');

const shimPlugin = {
  name: 'lockdb-shims',
  setup(b) {
    b.onResolve({ filter: /^next\/server$/ }, () => ({ path: join(here, 'shim-next.mjs') }));
    b.onResolve({ filter: /serverAuth$/ }, () => ({ path: join(here, 'shim-auth.mjs') }));
    b.onResolve({ filter: /lib\/access$/ }, () => ({ path: join(here, 'shim-access.mjs') }));
    b.onResolve({ filter: /^\.\.?\/(?:.*\/)?pg$/ }, () => ({ path: join(here, 'mock-pg.mjs') }));
  },
};

await build({
  entryPoints: [join(here, 'test.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile,
  plugins: [shimPlugin],
  // حزم node_modules تبقى خارجية: ‏@simplewebauthn/server يعتمد
  // cross-fetch/node-fetch التي تنكسر عند تجميعها ESM (require ديناميكي).
  packages: 'external',
  logLevel: 'warning',
});

const res = spawnSync(process.execPath, [outfile], { stdio: 'inherit' });
process.exit(res.status ?? 1);
