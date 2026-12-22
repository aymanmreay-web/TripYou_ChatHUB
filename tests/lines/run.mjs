// @task يجمع اختبارات إنشاء خط واتس (قلب نقي + مسار خادمي بمحاكاة
// القاعدة والمصادقة والمحرك) بـ esbuild ويشغّلها بـ node.
// التشغيل من جذر المستودع: node tests/lines/run.mjs
import { build } from 'esbuild';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(os.tmpdir(), `hub-lines-tests-${process.pid}.mjs`);
process.env.EVOLUTION_URL = 'https://evo.example.test';
process.env.EVOLUTION_API_KEY = 'test-key-not-real';

const plugin = {
  name: 'mocks',
  setup(b) {
    b.onResolve({ filter: /^next\/server$/ }, () => ({ path: path.join(HERE, '../permissions/shim-next.mjs') }));
    b.onResolve({ filter: /^\.\.?\/(?:.*\/)?pg$/ }, () => ({ path: path.join(HERE, 'mock-pg.mjs') }));
    b.onResolve({ filter: /^\.\.?\/(?:.*\/)?supabase$/ }, () => ({ path: path.join(HERE, '../permissions/mock-supabase.mjs') }));
  },
};

await build({
  entryPoints: [path.join(HERE, 'test.ts')],
  outfile: out,
  bundle: true,
  format: 'esm',
  platform: 'node',
  plugins: [plugin],
  logLevel: 'error',
});

try {
  await import(pathToFileURL(out).href);
} finally {
  fs.rmSync(out, { force: true });
}
