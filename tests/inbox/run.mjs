// يشغّل اختبارات صندوق المحادثات: يبني ملفات الاختبار بـ esbuild ثم ينفّذها بـ node.
// نفس نمط tests/permissions و tests/tasks و tests/signatures في هذا المستودع.
// test.ts = المرحلة 6 (قائمة المحادثات) — test-p89.ts = المرحلتان 8 و9
// (تحويل الرسائل، التجميع، فصل التوقيع للعرض، حسم نص الإرسال).
import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'out');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

for (const entry of ['test.ts', 'test-p89.ts', 'test-wp6.ts', 'test-fixinbox2.ts']) {
  const outName = entry.replace(/\.ts$/, '.mjs');
  await build({
    entryPoints: [path.join(HERE, entry)],
    outfile: path.join(OUT, outName),
    bundle: true,
    format: 'esm',
    platform: 'node',
    logLevel: 'error',
  });
  await import(pathToFileURL(path.join(OUT, outName)).href);
}
