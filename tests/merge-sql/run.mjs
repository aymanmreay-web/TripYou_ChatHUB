// يشغّل اختبارات P17 (عقد SQL الدمج + مخطط Realtime):
// يبني ملف الاختبار بـ esbuild ثم ينفّذه بـ node — نفس نمط tests/quiet-hours:
// الحزمة تُكتب داخل مجلد الاختبارات نفسه حتى يعمل حلّ SRC المعتمد على
// import.meta.url في test.ts على جذر المستودع.
import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
fs.rmSync(path.join(HERE, 'test.bundle.mjs'), { force: true });

await build({
  entryPoints: [path.join(HERE, 'test.ts')],
  outfile: path.join(HERE, 'test.bundle.mjs'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  logLevel: 'error',
});
await import(pathToFileURL(path.join(HERE, 'test.bundle.mjs')).href);
