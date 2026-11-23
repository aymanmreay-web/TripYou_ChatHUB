/**
 * حراس ساكنة — WP0 (خطة التنفيذ v2، القسم 3-د).
 *
 * يفحص شجرة apps/hub-web/src ويطبع العدد الحالي لكل فحص:
 * 1) فئات slate/gray في components/** وapp/**.
 * 2) قيم hex/rgb حرفية في ملفات tsx/ts خارج globals.css.
 * 3) window.confirm/alert/prompt — يجب أن تبقى صفراً (تأكيد صلب).
 * 4) scrollIntoView في مسارات صندوق الوارد — يجب أن تبقى صفراً (تأكيد صلب).
 * 5) أزرار <button> خام في components/inbox/**.
 *
 * الفحوص 1 و2 و5 متوقع أن تكون غير صفرية اليوم: تُبلَّغ رقمياً هنا
 * وتتحول إلى فشل صلب في WP3 (تنقية الألوان والمكوّنات) كما تنص الخطة.
 * لا يُصلَح أي تجاوز في هذه الحزمة.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

const SRC = path.resolve(process.cwd(), 'apps/hub-web/src');

/** إزالة التعليقات مع احترام السلاسل والقوالب (كما في tests/dialogs). */
function stripComments(src: string): string {
  let out = '';
  let i = 0;
  const n = src.length;
  let state: 'code' | 'sq' | 'dq' | 'tpl' | 'line' | 'block' = 'code';
  while (i < n) {
    const c = src[i];
    const next = src[i + 1] || '';
    if (state === 'code') {
      if (c === '/' && next === '/') { state = 'line'; i += 2; continue; }
      if (c === '/' && next === '*') { state = 'block'; i += 2; continue; }
      if (c === "'") state = 'sq';
      else if (c === '"') state = 'dq';
      else if (c === '`') state = 'tpl';
      out += c; i++; continue;
    }
    if (state === 'line') { if (c === '\n') { state = 'code'; out += c; } i++; continue; }
    if (state === 'block') { if (c === '*' && next === '/') { state = 'code'; i += 2; continue; } if (c === '\n') out += c; i++; continue; }
    out += c;
    if (c === '\\') { out += next; i += 2; continue; }
    if ((state === 'sq' && c === "'") || (state === 'dq' && c === '"') || (state === 'tpl' && c === '`')) state = 'code';
    i++;
  }
  return out;
}

function walk(dir: string, exts: string[]): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(p, exts));
    else if (exts.some((e) => entry.name.endsWith(e))) out.push(p);
  }
  return out;
}

const countIn = (files: string[], re: RegExp) => {
  let total = 0;
  const perFile: Record<string, number> = {};
  for (const f of files) {
    const code = stripComments(fs.readFileSync(f, 'utf8'));
    const hits = code.match(re);
    if (hits) {
      total += hits.length;
      perFile[path.relative(SRC, f)] = hits.length;
    }
  }
  return { total, files: Object.keys(perFile).length, perFile };
};

const topFiles = (perFile: Record<string, number>, n = 5) =>
  Object.entries(perFile).sort((a, b) => b[1] - a[1]).slice(0, n)
    .map(([f, c]) => `${f} (${c})`).join('، ');

let hardFailed = 0;
function report(name: string, total: number, files: number, perFile: Record<string, number>, hardZero: boolean) {
  const isZero = total === 0;
  const mark = hardZero ? (isZero ? '✓' : '✗') : '•';
  if (hardZero && !isZero) hardFailed++;
  console.log(`  ${mark} ${name}: ${total} occurrence(s) في ${files} ملف`);
  if (total > 0) console.log(`      الأعلى: ${topFiles(perFile)}`);
  if (!hardZero) console.log('      (يُبلَّغ الآن — يصبح فشلاً صلباً في WP3)');
}

console.log('WP0 — الحراس الساكنة (القسم 3-د)، أعداد حالية:');

const uiFiles = [
  ...walk(path.join(SRC, 'components'), ['.ts', '.tsx']),
  ...walk(path.join(SRC, 'app'), ['.ts', '.tsx']),
];
const allSrcFiles = walk(SRC, ['.ts', '.tsx']);
const inboxFiles = [
  ...walk(path.join(SRC, 'components', 'inbox'), ['.ts', '.tsx']),
  ...walk(path.join(SRC, 'lib', 'inbox'), ['.ts', '.tsx']),
  ...walk(path.join(SRC, 'app', 'inbox'), ['.ts', '.tsx']),
];

// 1) slate/gray
{
  const r = countIn(uiFiles, /\b(?:slate|gray)-\d{2,3}\b/g);
  report('فئات slate/gray في components+app', r.total, r.files, r.perFile, false);
}
// 2) hex/rgb خارج globals.css
{
  const r = countIn(uiFiles, /#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(/g);
  report('قيم hex/rgb حرفية خارج globals.css', r.total, r.files, r.perFile, false);
}
// 3) حوارات المتصفح الأصلية — صفر صلب
{
  const r = countIn(allSrcFiles, /\b(?:window\.)?(?:confirm|alert|prompt)\s*\(/g);
  report('window.confirm/alert/prompt في src', r.total, r.files, r.perFile, true);
}
// 4) scrollIntoView في مسارات الوارد — صفر صلب
{
  const r = countIn(inboxFiles, /\.scrollIntoView\s*\(/g);
  report('scrollIntoView في مسارات صندوق الوارد', r.total, r.files, r.perFile, true);
}
// 5) أزرار خام في مكوّنات الوارد
{
  const r = countIn(walk(path.join(SRC, 'components', 'inbox'), ['.tsx']), /<button[\s>]/g);
  report('أزرار <button> خام في components/inbox', r.total, r.files, r.perFile, false);
}

console.log(
  hardFailed === 0
    ? '\nlint-guards: الثوابت الصفرية سليمة (حوارات المتصفح + scrollIntoView)'
    : `\nlint-guards: ${hardFailed} ثابت صفري منكسر`
);
process.exit(hardFailed === 0 ? 0 : 1);
