// @task اختبارات بوابة نظام التصميم للحزمة الثانية: رفض التجاوز والألوان الصلبة
// وغياب توثيق المهمة، قبول السليم، قائمة الاستثناء، تباين الثيم، الأرقام
// الغربية، وعزل bdi. تعمل بـ node دون اعتماديات وتنجح قبل وجود design-system وبعده.
// التشغيل: node tests/design-system/test.mjs
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const GATE = path.join(ROOT, 'scripts/design-gate/check.mjs');
const DESIGN_SYSTEM = path.join(ROOT, 'apps/hub-web/src/design-system');
let passed = 0, failed = 0, skipped = 0;

function ok(condition, label, detail = '') {
  if (condition) { passed++; console.log(`✓ ${label}`); }
  else { failed++; console.log(`✗ ${label}${detail ? `\n  ${detail}` : ''}`); }
}
function skip(label) { skipped++; console.log(`- تخطّي: ${label}`); }
function runGate(args) {
  const r = spawnSync(process.execPath, [GATE, ...args], { cwd: ROOT, encoding: 'utf8' });
  return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}
function countLines(src) {
  return !src ? 0 : src.split('\n').length - (src.endsWith('\n') ? 1 : 0);
}
function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir).sort()) {
    const abs = path.join(dir, name);
    if (statSync(abs).isDirectory()) { if (name !== 'node_modules') walk(abs, out); }
    else out.push(abs);
  }
  return out;
}

// --- سلوك البوابة على ملفات مؤقتة ---
const tmp = mkdtempSync(path.join(tmpdir(), 'design-gate-test-'));
try {
  const dsDir = path.join(tmp, 'design-system');
  mkdirSync(path.join(dsDir, 'themes'), { recursive: true });
  const write = (rel, content) => {
    const abs = path.join(tmp, rel);
    writeFileSync(abs, content);
    return abs;
  };

  const filler = (n) => Array.from({ length: n }, (_, i) => `// سطر حشو ${i + 1}`).join('\n');
  const big = write('design-system/Big.tsx',
    `// @task مكون مؤقت متجاوز للسقف عمداً\nexport const Big = () => null;\n${filler(260)}\n`);
  let r = runGate([big]);
  ok(r.code === 1 && r.out.includes('تجاوز سقف الأسطر'), 'البوابة ترفض ملفاً متجاوزاً لسقف المكون 250', r.out);

  const hard = write('design-system/Hard.tsx',
    `// @task مكون مؤقت بقيم صلبة عمداً\nexport const Hard = () => (\n  <div className="bg-red-500 text-white" style={{ color: '#ff0000', background: 'rgb(0, 128, 255)' }} />\n);\n`);
  r = runGate([hard]);
  ok(r.code === 1 && r.out.includes('قيمة مظهر صلبة'), 'البوابة ترفض لوناً صلباً (hex وrgb وكلاسات ثابتة)', r.out);

  const noTask = write('design-system/NoTask.tsx',
    'export const NoTask = () => <div style={{ color: "var(--ds-text)" }} />;\n');
  r = runGate([noTask]);
  ok(r.code === 1 && r.out.includes('@task'), 'البوابة ترفض ملف نظام تصميم بلا @task', r.out);

  const good = write('design-system/Good.tsx',
    '// @task مكون مؤقت سليم يستخدم متغيرات الثيم فقط\n' +
    'export const Good = () => (\n' +
    '  <div className="bg-[var(--ds-bg)]" style={{ color: "var(--ds-text)", borderColor: "var(--border)" }} />\n);\n');
  r = runGate([good]);
  ok(r.code === 0, 'البوابة تقبل ملفاً سليماً بمتغيرات var(--ds-*) وvar(--*)', r.out);

  const theme = write('design-system/themes/light.css',
    '/* @task ثيم مؤقت: القيم الصلبة مسموحة داخل themes فقط */\n:root { --ds-bg: #ffffff; --ds-text: rgb(23, 32, 42); }\n');
  r = runGate([theme]);
  ok(r.code === 0, 'البوابة تقبل القيم الصلبة داخل مجلد themes', r.out);

  const warn = write('design-system/Warn.tsx',
    `// @task مكون مؤقت قرب السقف\nexport const Warn = () => null;\n${filler(208)}\n`);
  r = runGate([warn]);
  ok(r.code === 0 && r.out.includes('تحذير'), 'البوابة تحذّر عند 80% من السقف دون رفض', r.out);

  // ملف مستثنى: لا يُرفض لسقفه، لكن يُرفض إن كبر فوق أسطره المسجلة.
  const legacy = write('Legacy.tsx',
    `export const Legacy = () => null;\n${filler(449)}\n`);
  const excFile = path.join(tmp, 'exceptions.json');
  const writeExc = (lines) => writeFileSync(excFile, JSON.stringify({
    exceptions: [{ path: legacy, lines, reason: 'قديم ضخم حتى دور تفكيكه' }],
  }));
  writeExc(500);
  r = runGate(['--exceptions', excFile, legacy]);
  ok(r.code === 0, 'الملف المستثنى لا يُرفض لسقفه ما دام دون أسطره المسجلة', r.out);
  writeExc(440);
  r = runGate(['--exceptions', excFile, legacy]);
  ok(r.code === 1 && r.out.includes('تجاوز أسطره المسجلة'), 'الملف المستثنى يُرفض إن كبر فوق أسطره المسجلة', r.out);

  r = runGate(['--base', '__مرجع_غير_موجود__']);
  ok(r.code === 1, 'البوابة تفشل بوضوح عند مرجع git غير صالح', r.out);

  r = runGate([]);
  ok(r.code === 0, 'البوابة دون وسائط تنجح على design-system والبوابة والاختبارات', r.out);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

// --- قائمة الاستثناء المؤقتة ---
const excData = JSON.parse(readFileSync(path.join(ROOT, 'scripts/design-gate/exceptions.json'), 'utf8'));
const exceptions = excData.exceptions || [];
const toPosix = (p) => p.split(path.sep).join('/').replace(/\\/g, '/');
const excPaths = new Set(exceptions.map((e) => toPosix(e.path)));
for (const name of ['GroupAdminSection.tsx', 'ConversationLists.tsx']) {
  const found = walk(path.join(ROOT, 'apps/hub-web/src')).filter((f) => path.basename(f) === name);
  if (!found.length) { skip(`${name} غير موجود في المصدر`); continue; }
  const rel = toPosix(path.relative(ROOT, found[0]));
  ok(excPaths.has(rel), `قائمة الاستثناء تشمل ${name}`, rel);
}
// كل مستثنى فوق 400 فعلاً، باستثناء ConversationLists المذكور صراحة في المهمة
// رغم أنه دون 400 حالياً (339 سطراً عند إنشاء القائمة) فأُبقي استثناءً موثقاً.
let allAbove = true, allExist = true, allReasoned = true;
for (const e of exceptions) {
  const abs = path.join(ROOT, e.path);
  if (!existsSync(abs)) { allExist = false; console.log(`  مفقود: ${e.path}`); continue; }
  const actual = countLines(readFileSync(abs, 'utf8'));
  if (actual > e.lines) { allAbove = false; console.log(`  كبر فوق المسجل: ${e.path} ${actual}/${e.lines}`); }
  if (!e.reason) allReasoned = false;
}
ok(allExist, `كل ملفات الاستثناء موجودة (${exceptions.length} ملفاً)`);
ok(allAbove, 'لا ملف مستثنى كبر فوق أسطره المسجلة');
ok(allReasoned, 'لكل استثناء سبب موثق');

// اكتمال القائمة: كل ملف مصدري قائم فوق 400 في src وpackages مستثنى.
const SOURCE_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css', '.sql', '.json']);
const missing = [];
for (const base of ['apps/hub-web/src', 'packages']) {
  for (const abs of walk(path.join(ROOT, base))) {
    if (!SOURCE_EXTS.has(path.extname(abs).toLowerCase())) continue;
    if (countLines(readFileSync(abs, 'utf8')) > 400 && !excPaths.has(toPosix(path.relative(ROOT, abs)))) {
      missing.push(toPosix(path.relative(ROOT, abs)));
    }
  }
}
ok(missing.length === 0, 'القائمة كاملة: لا ملف فوق 400 خارجها', missing.join('\n  '));

// --- تباين ألوان الثيم الأساسية (WCAG) بقيم المتغيرات المتوقعة ---
function luminance(hex) {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
// أزواج فعلية من globals.css: كل --bg-main يقابله --text-main التالي في كتلته.
const globals = readFileSync(path.join(ROOT, 'apps/hub-web/src/app/globals.css'), 'utf8');
const tokens = [...globals.matchAll(/--(bg-main|text-main):\s*(#[0-9a-fA-F]{6})/g)];
const pairs = [];
let pendingBg = null;
for (const m of tokens) {
  if (m[1] === 'bg-main') pendingBg = m[2];
  else if (pendingBg) { pairs.push([m[2], pendingBg]); pendingBg = null; }
}
ok(pairs.length >= 7, `أزواج تباين فعلية مقروءة من globals.css (${pairs.length})`);
const worst = Math.min(...pairs.map(([fg, bg]) => contrast(fg, bg)));
ok(worst >= 4.5, `أدنى تباين نص/خلفية في الثيمات الفعلية: ${worst.toFixed(2)} لا يقل عن 4.5`);

// --- أرقام غربية فقط وعزل bdi في نظام التصميم إن وُجد ---
const dsFiles = walk(DESIGN_SYSTEM).filter((f) => SOURCE_EXTS.has(path.extname(f).toLowerCase()));
if (!dsFiles.length) {
  skip('لا ملفات design-system بعد: فحص الأرقام الغربية وعزل bdi مؤجل لوجودها');
} else {
  const eastern = /[\u0660-\u0669\u06F0-\u06F9]/;
  const badDigits = dsFiles.filter((f) => eastern.test(readFileSync(f, 'utf8')));
  ok(badDigits.length === 0, 'أرقام غربية فقط في ملفات design-system (لا أرقام مشرقية)',
    badDigits.map((f) => path.relative(ROOT, f)).join('\n  '));

  const numericRender = /toLocaleString|NumberFormat|padStart|tabular-nums|\{\s*[\w$.]*(?:count|amount|price|total|quantity|digits)[\w$.]*\s*\}/i;
  const numericComponents = dsFiles.filter((f) => f.endsWith('.tsx') && numericRender.test(readFileSync(f, 'utf8')));
  if (!numericComponents.length) {
    skip('لا مكونات تعرض أرقاماً في design-system بعد: فحص bdi مؤجل');
  } else {
    // العزل قد يكون عبر Badge الذي يلف أبناءه بـ bdi داخلياً، فتُستبعد أرقامه.
    const unisolated = numericComponents.filter((f) => {
      const src = readFileSync(f, 'utf8').replace(/<Badge[^>]*>[\s\S]*?<\/Badge>/g, '');
      return numericRender.test(src) && !/<bdi|unicode-bidi|unicodeBidi/.test(src);
    });
    ok(unisolated.length === 0, `عزل bdi موجود في المكونات العارضة للأرقام (${numericComponents.length})`,
      unisolated.map((f) => path.relative(ROOT, f)).join('\n  '));
  }
}


// --- حوكمة مظهر قاعدة البيانات (الحزمة الثانية) ---
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const route = read('apps/hub-web/src/app/api/settings/appearance/route.ts');
ok(route.includes('export async function DELETE'), 'مسار المظهر يدعم تصفير تفضيل المستخدم');
ok(route.includes("'fontUI'") && route.includes("'primaryCustom'") && route.includes("'glass'"),
  'إنفاذ حقول الإدارة فقط خادمياً');
ok(read('apps/hub-web/src/design-system/shared/CompanyAppearance.tsx').includes('saveCompanyDefault'),
  'افتراضي الشركة موصول بواجهة فعلية');
ok(!read('apps/hub-web/src/app/dev/preview/PreviewScene.tsx').includes("localStorage.setItem('tripyou_theme'"),
  'المعاينة التطويرية لا تكتب مفاتيح مظهر محلية');
ok(read('scripts/design-gate/check.mjs').includes('components/inbox-v2'),
  'نطاق البوابة الافتراضي يشمل هيكل المحادثات الجديد');

console.log(`النتيجة: نجح ${passed}، فشل ${failed}، تُخطّي ${skipped}.`);
if (failed) process.exit(1);
