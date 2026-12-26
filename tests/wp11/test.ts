/**
 * اختبارات WP11 (مطابقة الرموز ومعيار النوافذ للصفحات خارج الصندوق) —
 * فحوص مصدرية تثبّت:
 *  1) لا تراكبات يدوية الصنع (fixed inset-0) في كامل src خارج قائمة
 *     السماح (بدائيات التراكب، الصندوق، الجوال، معاينة التطوير، الشريط
 *     الجانبي — سطح القشرة/الجوال).
 *  2) كل ملف هاجرت نوافذه يستورد Dialog + WindowHeader من
 *     components/overlay ويستخدمهما فعلياً.
 *  3) ج-4: غياب إيموجي زخارف الواجهة من الملفات المحرَّرة (🏷️ 📋 ➕ ➖
 *     ⭐ ⚡ 🟢 🔴 🧑 👥 🏢) — المحتوى/البيانات خارج النطاق لا يُفحص.
 *  4) ج-5: غياب نصوص القوالب الإنجليزية التجريبية من صفحة عدّة التصميم.
 *  5) النجمة الحرفية ★ الوحيدة المتبقية في src هي سطح الجوال المعتمد
 *     من المالك (MobileDashboard) — قرار مالك، لا تُمسّ هنا.
 * التشغيل من جذر المستودع: node tests/wp11/run.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'apps/hub-web/src');

let passed = 0;
function check(name: string, fn: () => void) {
  try {
    fn();
    passed++;
  } catch (e: any) {
    console.error(`✗ ${name}: ${e.message}`);
    process.exitCode = 1;
  }
}

function read(rel: string): string {
  return fs.readFileSync(path.join(SRC, rel), 'utf8');
}

function walkTsx(dir: string): string[] {
  const out: string[] = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkTsx(p));
    else if (ent.name.endsWith('.tsx') || ent.name.endsWith('.ts')) out.push(p);
  }
  return out;
}

/* ── 1) لا تراكبات يدوية خارج قائمة السماح ─────────────────────── */
const OVERLAY_ALLOWLIST = [
  'components/overlay/',
  'components/desktop/inbox/',
  'components/mobile/',
  'app/dev/preview/',
  'components/navigation/Sidebar.tsx',
];

check('لا fixed inset-0 خارج قائمة السماح في كامل src', () => {
  const offenders: string[] = [];
  for (const file of walkTsx(SRC)) {
    const rel = path.relative(SRC, file).split(path.sep).join('/');
    if (OVERLAY_ALLOWLIST.some((a) => rel.startsWith(a) || rel === a)) continue;
    const text = fs.readFileSync(file, 'utf8');
    if (text.includes('fixed inset-0')) offenders.push(rel);
  }
  assert.deepEqual(offenders, [], `ملفات مخالفة: ${offenders.join(', ')}`);
});

/* ── 2) الملفات المهاجرة على Dialog + WindowHeader ─────────────── */
const MIGRATED: Array<[string, number]> = [
  // [الملف, الحد الأدنى لعدد نوافذ Dialog]
  ['components/contacts/ImportModal.tsx', 1],
  ['components/contacts/MergePreviewModal.tsx', 1],
  ['components/settings/LinesPanel.tsx', 2],
  // إدارة الصناديق انتقلت إلى مركز الإعدادات (إعادة هيكلة إدارة الصناديق،
  // المرحلة 2): صفحة الوحدة القديمة صارت تحويلاً، ونافذة الصندوق الموحّدة
  // في مركز الإعدادات هي وريثة عقد Dialog + WindowHeader هنا
  ['components/settings/inboxes/InboxFormDialog.tsx', 1],
  ['app/module/labels/page.tsx', 2],
  ['app/module/staff/page.tsx', 2],
  ['app/module/contacts/page.tsx', 4],
];

for (const [rel, minDialogs] of MIGRATED) {
  check(`${rel}: يستورد ويستخدم Dialog + WindowHeader (≥${minDialogs})`, () => {
    const text = read(rel);
    assert.ok(
      /from\s+['"][^'"]*overlay\/Dialog['"]/.test(text),
      'لا يستورد Dialog من components/overlay',
    );
    assert.ok(
      /from\s+['"][^'"]*overlay\/WindowHeader['"]/.test(text),
      'لا يستورد WindowHeader من components/overlay',
    );
    const dialogs = (text.match(/<Dialog[\s>]/g) || []).length;
    assert.ok(dialogs >= minDialogs, `عدد <Dialog> = ${dialogs} < ${minDialogs}`);
    const headers = (text.match(/<WindowHeader[\s>]/g) || []).length;
    assert.ok(headers >= minDialogs, `عدد <WindowHeader> = ${headers} < ${minDialogs}`);
  });
}

/* ── 3) ج-4: غياب إيموجي الزخارف من الملفات المحرَّرة ──────────── */
const CHROME_EMOJI = ['🏷️', '📋', '➕', '➖', '⭐', '⚡', '🟢', '🔴', '🧑', '👥', '🏢', '💬', '🔀'];
const EMOJI_FILES = [
  'components/contacts/ImportModal.tsx',
  'components/contacts/MergePreviewModal.tsx',
  'components/contacts/ContactsStats.tsx',
  'components/settings/CsatTemplates.tsx',
  'components/groups/GroupDetailsDrawer.tsx',
  'app/module/labels/page.tsx',
  'app/module/canned/page.tsx',
];

for (const rel of EMOJI_FILES) {
  check(`${rel}: بلا إيموجي زخارف واجهة`, () => {
    const text = read(rel);
    for (const e of CHROME_EMOJI) {
      assert.ok(!text.includes(e), `وُجد ${e} في الملف`);
    }
  });
}

check('صفحة جهات الاتصال: عناوين النوافذ وأزرار الوسوم بلا إيموجي', () => {
  const text = read('app/module/contacts/page.tsx');
  for (const e of ['🏷️', '📋', '➕', '➖', '✏️']) {
    assert.ok(!text.includes(e), `وُجد ${e} في صفحة جهات الاتصال`);
  }
});

/* ── 4) ج-5: عدّة التصميم بلا نصوص القوالب الإنجليزية ──────────── */
check('design-kit: النصوص التجريبية الإنجليزية مستبدلة بعربية', () => {
  const text = read('app/design-kit/page.tsx');
  for (const s of ['Hardware', 'My entire', 'Studio is where', 'I use Motion', 'desktop setup']) {
    assert.ok(!text.includes(s), `ما زال النص التجريبي موجوداً: ${s}`);
  }
  assert.ok(text.includes('المحادثات'), 'البطاقة العربية الأولى مفقودة');
});

/* ── 5) ★ المتبقية الوحيدة = سطح الجوال المعتمد (قرار مالك) ────── */
check('النجمة الحرفية ★ لا توجد إلا في MobileDashboard (سطح معتمد)', () => {
  const hits: string[] = [];
  for (const file of walkTsx(SRC)) {
    const rel = path.relative(SRC, file).split(path.sep).join('/');
    if (fs.readFileSync(file, 'utf8').includes('★')) hits.push(rel);
  }
  assert.deepEqual(hits, ['components/mobile/MobileDashboard.tsx']);
});

console.log(`WP11: ${passed} فحصاً ناجحاً`);
