// بوابة الفصل البنيوي (المرحلة صفر): صفر استيراد مرئي عابر بين
// شجرة الجوال وشجرة اللابتوب، وسقوف ملفات بقائمة استثناءات موثقة
// تنقص ولا تزيد. الاستثناء الوحيد ملف نقطة القرار InboxRoot.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = path.join(ROOT, 'apps/hub-web/src');
const MOBILE = path.join(SRC, 'components/mobile');
const DESKTOP = path.join(SRC, 'components/desktop/inbox');
const DECISION_FILE = path.join(DESKTOP, 'InboxRoot.tsx');
let failures = 0;
function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}
function importsOf(file) {
  const t = readFileSync(file, 'utf8');
  return [...t.matchAll(/(?:from|import\()\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
}
function resolvesInto(file, spec, targetDir) {
  if (!spec.startsWith('.')) return false;
  const abs = path.resolve(path.dirname(file), spec);
  return abs === targetDir || abs.startsWith(targetDir + path.sep);
}
for (const f of walk(MOBILE)) {
  for (const s of importsOf(f)) if (resolvesInto(f, s, DESKTOP)) {
    console.error(`CROSS mobile->desktop ${path.relative(ROOT, f)} -> ${s}`); failures++;
  }
}
for (const f of walk(DESKTOP)) {
  if (f === DECISION_FILE) continue;
  for (const s of importsOf(f)) if (resolvesInto(f, s, MOBILE)) {
    console.error(`CROSS desktop->mobile ${path.relative(ROOT, f)} -> ${s}`); failures++;
  }
}
// سقوف: لا ملف جديد فوق 400 في الشجرتين، والعملاقة القائمة في
// قائمة استثناءات بحدها الحالي فلا تكبر، وتقسم في مراحل لاحقة.
const excFile = path.join(ROOT, 'tests/tree-separation/cap-exceptions.json');
const exceptions = existsSync(excFile) ? JSON.parse(readFileSync(excFile, 'utf8')) : {};
for (const f of [...walk(MOBILE), ...walk(DESKTOP)]) {
  const rel = path.relative(ROOT, f);
  const lines = readFileSync(f, 'utf8').split('\n').length;
  const cap = exceptions[rel] ?? 400;
  if (lines > cap) { console.error(`CAP ${rel} ${lines} > ${cap}`); failures++; }
}
if (failures) { console.error(`tree-separation: ${failures} failure(s)`); process.exit(1); }
console.log('tree-separation: zero cross-tree visual imports, caps held');
