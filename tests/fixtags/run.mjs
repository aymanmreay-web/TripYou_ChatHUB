// يجمع اختبارات tests/fixtags/test.ts بـ esbuild ويشغّلها بـ node.
// بديل supabase الوهمي (mock-supabase.ts) يحلّ محل lib/supabase ليسجّل الاستعلامات.
// التشغيل من جذر المستودع: node tests/fixtags/run.mjs
import { build } from 'esbuild';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(os.tmpdir(), `fixtags-tests-${process.pid}.mjs`);

const mockSupabase = {
  name: 'mock-supabase',
  setup(b) {
    b.onResolve({ filter: /(^|\/)supabase$/ }, () => ({ path: path.join(HERE, 'mock-supabase.ts') }));
  },
};

await build({
  entryPoints: [path.join(HERE, 'test.ts')],
  outfile: out,
  bundle: true,
  format: 'esm',
  platform: 'node',
  plugins: [mockSupabase],
  logLevel: 'error',
});

try {
  await import(pathToFileURL(out).href);
} finally {
  fs.rmSync(out, { force: true });
}
