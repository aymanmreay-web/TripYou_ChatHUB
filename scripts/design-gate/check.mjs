// @task بوابة الحزمة الثانية: سقوف أسطر حسب النوع، توثيق مهمة لملفات نظام
// التصميم الجديدة، وحظر المظهر الصلب خارج themes. الاستعمال:
// node scripts/design-gate/check.mjs [--base <ref>] [ملفات...] (الخروج 1 عند الرفض؛
// دون وسائط يفحص design-system وscripts/design-gate وtests/design-system)
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCE_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css', '.sql', '.json', '.md']);
const ABSOLUTE_CAP = 400;
const COLOR_PATTERNS = [
  [/#[0-9a-fA-F]{3,8}\b/g, 'لون سداسي عشري صلب'],
  [/\b(?:rgba?|hsla?|oklch|lab|lch)\(\s*[\d.]/g, 'دالة لون حرفية صلبة'],
  [/\b(?:bg|text|border|ring|fill|stroke|from|via|to|outline|decoration|divide|placeholder|caret|accent|shadow)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(?:-\d{2,3})?\b/g, 'كلاس لون ثابت'],
  [/\b(?:bg|text|border|ring|fill|stroke|from|via|to|outline|decoration|divide|placeholder|caret|accent|shadow)-(?:white|black)\b/g, 'كلاس لون ثابت'],
];
function parseArgs(argv) {
  const opts = { base: null, exceptions: null, files: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--base') opts.base = argv[++i];
    else if (argv[i] === '--exceptions') opts.exceptions = argv[++i];
    else if (argv[i] === '--help' || argv[i] === '-h') opts.help = true;
    else if (argv[i].startsWith('--')) throw new Error(`وسيط غير معروف: ${argv[i]}`);
    else opts.files.push(argv[i]);
  }
  if ((opts.base !== null && !opts.base) || (opts.exceptions !== null && !opts.exceptions)) throw new Error('ينقص قيمة بعد --base أو --exceptions');
  return opts;
}
function loadExceptions(file) {
  const abs = file ? path.resolve(process.cwd(), file) : path.join(ROOT, 'scripts/design-gate/exceptions.json');
  if (!existsSync(abs)) return new Map();
  const data = JSON.parse(readFileSync(abs, 'utf8'));
  const list = Array.isArray(data) ? data : data.exceptions || [];
  const map = new Map();
  for (const e of list) { map.set(path.normalize(e.path), e); map.set(path.resolve(ROOT, e.path), e); }
  return map;
}
// سقف الأسطر حسب النوع؛ المطلق 400 لأي ملف يدوي.
function capFor(rel) {
  const seg = rel.split(/[\\/]/);
  const base = seg[seg.length - 1];
  const ext = path.extname(base).toLowerCase();
  if (seg.includes('tests') || seg.includes('__tests__') || /\.(test|spec)\./.test(base)) return [400, 'اختبار'];
  if (/^(page|layout)\.(tsx|ts|jsx|js)$/.test(base)) return [300, 'صفحة/حاوية'];
  if (base === 'route.ts') return [250, 'مسار'];
  if (ext === '.sql') return [300, 'ترحيل'];
  if (ext === '.css') return seg.includes('themes') ? [250, 'ثيم'] : [300, 'أنماط'];
  if (/^use[A-Z0-9]/.test(base) && (ext === '.ts' || ext === '.tsx')) return [200, 'خطاف'];
  if (seg.includes('services')) return [300, 'خدمة'];
  if (seg.includes('types') || base.includes('.types.') || /^types\.(ts|tsx)$/.test(base)) return [200, 'أنواع'];
  if (ext === '.tsx' || ext === '.jsx') return [250, 'مكون'];
  if (['.ts', '.js', '.mjs', '.cjs'].includes(ext)) return [200, 'أداة مساعدة/وحدة'];
  return [ABSOLUTE_CAP, 'ملف يدوي'];
}

function walk(dir, out) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir).sort()) {
    const abs = path.join(dir, name);
    if (statSync(abs).isDirectory()) { if (name !== 'node_modules') walk(abs, out); }
    else if (SOURCE_EXTS.has(path.extname(name).toLowerCase())) out.push({ abs, isNew: true });
  }
  return out;
}

function collect(opts) {
  if (opts.base) {
    const git = (args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });
    const seen = new Map();
    for (const line of git(['diff', '--name-status', opts.base, '--']).split('\n')) {
      if (!line.trim()) continue;
      const parts = line.split('\t');
      const status = parts[0][0];
      if (status === 'D') continue;
      const abs = path.join(ROOT, parts[parts.length - 1]);
      seen.set(abs, { abs, isNew: status === 'A' });
    }
    for (const rel of git(['ls-files', '--others', '--exclude-standard']).split('\n')) {
      if (!rel.trim()) continue;
      const abs = path.join(ROOT, rel.trim());
      if (!seen.has(abs)) seen.set(abs, { abs, isNew: true });
    }
    return [...seen.values()].filter((f) => SOURCE_EXTS.has(path.extname(f.abs).toLowerCase()));
  }
  if (opts.files.length) return opts.files.map((f) => ({ abs: path.resolve(process.cwd(), f), isNew: true }));
  const files = [
    ...walk(path.join(ROOT, 'apps/hub-web/src/design-system'), []),
    ...walk(path.join(ROOT, 'apps/hub-web/src/components/inbox-v2'), []),
    ...walk(path.join(ROOT, 'apps/hub-web/src/lib/inbox-v2'), []),
    ...walk(path.join(ROOT, 'apps/hub-web/src/app/api/settings/appearance'), []),
    ...walk(path.join(ROOT, 'scripts/design-gate'), []),
    ...walk(path.join(ROOT, 'tests/design-system'), []),
    ...['apps/hub-web/src/app/layout.tsx', 'apps/hub-web/src/app/settings/appearance/page.tsx',
      'apps/hub-web/src/context/AppContext.tsx', 'apps/hub-web/src/lib/appearance.ts',
      'package.json'].map((rel) => ({ abs: path.join(ROOT, rel), isNew: false })),
  ];
  // في مستودع git: أضف كل جديد ومعدَّل عن HEAD (صرامة على المعدَّل أيضاً).
  try {
    const git = (a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' });
    const seen = new Set(files.map((f) => f.abs));
    for (const rel of [...git(['diff', '--name-only', 'HEAD', '--']).split('\n'),
      ...git(['ls-files', '--others', '--exclude-standard']).split('\n')]) {
      const abs = path.join(ROOT, rel.trim());
      if (rel.trim() && !seen.has(abs) && SOURCE_EXTS.has(path.extname(abs).toLowerCase())) {
        seen.add(abs); files.push({ abs, isNew: true });
      }
    }
  } catch { /* بلا git: النطاق الافتراضي أعلاه يكفي */ }
  return files;
}

// إزالة التعليقات مع الحفاظ على أرقام الأسطر.
function stripComments(src) {
  let out = '', i = 0, quote = null;
  while (i < src.length) {
    const c = src[i], next = src[i + 1] || '';
    if (quote) {
      out += c;
      if (c === '\\') { out += next; i += 2; continue; }
      if (c === quote) quote = null;
      i++;
    } else if (c === "'" || c === '"' || c === '`') { quote = c; out += c; i++; }
    else if (c === '/' && next === '/') {
      while (i < src.length && src[i] !== '\n') { out += ' '; i++; }
    } else if (c === '/' && next === '*') {
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) { out += src[i] === '\n' ? '\n' : ' '; i++; }
      out += '  '; i += 2;
    } else { out += c; i++; }
  }
  return out;
}

function countLines(src) { return !src ? 0 : src.split('\n').length - (src.endsWith('\n') ? 1 : 0); }

function checkFile(file, exceptions) {
  const rel = path.relative(ROOT, file.abs) || file.abs;
  const ext = path.extname(file.abs).toLowerCase();
  const rejects = [], warnings = [];
  if (!existsSync(file.abs)) return { rel, rejects: ['الملف غير موجود'], warnings };
  if (!SOURCE_EXTS.has(ext)) return { rel, rejects, warnings: ['تخطّي: نوع ملف خارج نطاق البوابة'] };
  const src = readFileSync(file.abs, 'utf8');
  const lines = countLines(src);
  const [cap, kind] = capFor(rel);
  const exception = exceptions.get(path.normalize(rel)) || exceptions.get(file.abs);
  if (exception) {
    if (lines > exception.lines) rejects.push(`ملف مستثنى تجاوز أسطره المسجلة: ${lines} سطراً مقابل ${exception.lines} مسجلة (لا يجوز أن يكبر)`);
    else warnings.push(`مستثنى مؤقتاً (${exception.reason}): ${lines}/${exception.lines} سطراً`);
  } else if (lines > Math.min(cap, ABSOLUTE_CAP)) {
    rejects.push(`تجاوز سقف الأسطر لنوع «${kind}»: ${lines} سطراً والسقف ${cap}`);
  } else if (lines >= Math.ceil(cap * 0.8)) {
    warnings.push(`اقترب من سقف «${kind}»: ${lines}/${cap} سطراً (تحذير عند 80%)`);
  }
  const seg = file.abs.split(path.sep);
  if (file.isNew && seg.includes('design-system') && ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.css'].includes(ext)) {
    const head = src.split('\n').slice(0, 30).join('\n');
    if (!/(?:\/\/|\/\*|\*).*@task\b/.test(head)) rejects.push('ملف جديد في نظام التصميم بلا توثيق مهمة @task في رأسه');
  }
  if (!exception && ['.ts', '.tsx', '.jsx'].includes(ext) && !seg.includes('themes')) { // المستثنى القديم معفى من الألوان حتى تفكيكه، وممنوع نموه أعلاه
    const clean = stripComments(src).split('\n');
    clean.forEach((line, idx) => {
      for (const [pattern, label] of COLOR_PATTERNS) {
        pattern.lastIndex = 0;
        for (const m of line.matchAll(pattern)) {
          rejects.push(`قيمة مظهر صلبة (${label}: ${m[0]}) في السطر ${idx + 1}؛ استخدم متغيرات var(--ds-*)`);
        }
      }
    });
  }
  return { rel, lines, cap, kind, rejects, warnings };
}

function main() {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); } catch (e) { console.error(`✗ خطأ في الوسائط: ${e.message}`); process.exit(1); }
  if (opts.help) { console.log('الاستعمال: node scripts/design-gate/check.mjs [--base <ref>] [--exceptions <ملف>] [ملفات...]'); return; }
  let files;
  try { files = collect(opts); } catch (e) {
    console.error(`✗ تعذّر جمع الملفات مقارنة بالمرجع «${opts.base}»: ${String(e.stderr || e.message).trim()}`);
    process.exit(1);
  }
  const exceptions = loadExceptions(opts.exceptions);
  let rejected = 0, warned = 0;
  for (const file of files) {
    const r = checkFile(file, exceptions);
    if (r.rejects.length) {
      rejected++;
      console.log(`✗ مرفوض: ${r.rel}`);
      for (const reason of r.rejects) console.log(`  - ${reason}`);
    } else if (r.warnings.length) {
      warned++;
      console.log(`⚠ مقبول مع تحذير: ${r.rel}`);
      for (const w of r.warnings) console.log(`  - ${w}`);
    } else console.log(`✓ مقبول: ${r.rel} (${r.lines}/${r.cap} سطراً، ${r.kind})`);
  }
  console.log(`النتيجة: فُحص ${files.length} ملفاً، رُفض ${rejected}، وتحذيرات في ${warned}.`);
  if (rejected) process.exit(1);
}

main();
