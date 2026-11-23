// يجمع اختبارات tests/inbox-appearance/test.ts بـ esbuild ويشغّلها بـ node.
// التشغيل من جذر المستودع: node tests/inbox-appearance/run.mjs
import { build } from 'esbuild';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(os.tmpdir(), `hub-wpia-inbox-appearance-tests-${process.pid}.mjs`);

await build({
  entryPoints: [path.join(HERE, 'test.ts')],
  outfile: out,
  bundle: true,
  format: 'esm',
  platform: 'node',
  logLevel: 'error',
});

try {
  await import(pathToFileURL(out).href);
} finally {
  fs.rmSync(out, { force: true });
}
