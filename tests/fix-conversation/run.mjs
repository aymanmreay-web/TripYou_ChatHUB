// يجمع اختبارات tests/fix-conversation/test.ts بـ esbuild (متوفر في جذر مساحة العمل) ويشغّلها بـ node.
// التشغيل من جذر المستودع: node tests/fix-conversation/run.mjs
import { build } from 'esbuild';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(os.tmpdir(), `hub-fix-conversation-tests-${process.pid}.mjs`);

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
