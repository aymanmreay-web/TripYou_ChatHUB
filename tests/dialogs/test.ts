/**
 * اختبارات عقد هجرة الحوارات الأصلية — لا نوافذ متصفح أصلية في التطبيق.
 * قرار المالك: ممنوع window.confirm/alert/prompt نهائياً؛ كل تأكيد عبر
 * ask() وكل تنبيه عبر notify() من نظام التراكبات الموحد (المرحلة 2، §15).
 * المسح على مستوى المصدر بعد تجريد التعليقات (بوعي بالسلاسل النصية)،
 * فيستثني تعليقات التوثيق في lib/overlay التي تذكر البدائل، ويلتقط أي
 * موقع استدعاء حقيقي يعود في أي ملف تحت src. أي تراجع يُفشل اختباراً.
 * التشغيل من جذر المستودع: node tests/dialogs/run.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'apps/hub-web/src');
const read = (rel: string): string => {
  const p = path.join(ROOT, rel);
  assert.ok(fs.existsSync(p), `missing file: ${rel} (run from repo root)`);
  return fs.readFileSync(p, 'utf8');
};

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

/**
 * يجرّد تعليقات // و /* *\/ مع الوعي بالسلاسل ('...' و"..." و`...`)،
 * فلا تُحذف أجزاء من نصوص برمجية ولا تبقى تعليقات توثيقية تُحسَب استدعاءً.
 */
function stripComments(code: string): string {
  let out = '';
  let i = 0;
  type Mode = 'code' | 'line' | 'block' | 'sq' | 'dq' | 'tpl';
  let mode: Mode = 'code';
  while (i < code.length) {
    const c = code[i];
    const n = code[i + 1] || '';
    if (mode === 'code') {
      if (c === '/' && n === '/') { mode = 'line'; i += 2; continue; }
      if (c === '/' && n === '*') { mode = 'block'; i += 2; continue; }
      if (c === "'") mode = 'sq';
      else if (c === '"') mode = 'dq';
      else if (c === '`') mode = 'tpl';
      out += c; i++; continue;
    }
    if (mode === 'line') {
      if (c === '\n') { mode = 'code'; out += c; }
      i++; continue;
    }
    if (mode === 'block') {
      if (c === '*' && n === '/') { mode = 'code'; i += 2; continue; }
      if (c === '\n') out += c;
      i++; continue;
    }
    // داخل سلسلة نصية: انسخ حرفياً مع احترام الهروب
    out += c;
    if (c === '\\') { out += n; i += 2; continue; }
    if ((mode === 'sq' && c === "'") || (mode === 'dq' && c === '"') || (mode === 'tpl' && c === '`')) mode = 'code';
    i++;
  }
  return out;
}

const NATIVE_PATTERNS: { name: string; re: RegExp }[] = [
  { name: 'window.confirm/alert/prompt', re: /\bwindow\s*\.\s*(confirm|alert|prompt)\s*\(/ },
  { name: 'bare confirm(', re: /(^|[^.\w$])confirm\s*\(/ },
  { name: 'bare alert(', re: /(^|[^.\w$])alert\s*\(/ },
  { name: 'bare prompt(', re: /(^|[^.\w$])prompt\s*\(/ },
];

function findNativeCalls(code: string): string[] {
  const stripped = stripComments(code);
  const hits: string[] = [];
  for (const { name, re } of NATIVE_PATTERNS) {
    const g = new RegExp(re.source, 'gm');
    let m: RegExpExecArray | null;
    while ((m = g.exec(stripped)) !== null) {
      const line = stripped.slice(0, m.index).split('\n').length;
      hits.push(`${name} @line ${line}`);
    }
  }
  return hits;
}

function listSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listSourceFiles(p));
    else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

// ── الماسح نفسه يعمل: يكتشف عيّنات مزروعة ولا يلتبس بالتعليقات/السلاسل ──
check('scanner detects planted native calls', () => {
  assert.ok(findNativeCalls('if (!confirm("x")) return;').length >= 1);
  assert.ok(findNativeCalls('window.alert("x");').length >= 1);
  assert.ok(findNativeCalls('const y = prompt("x");').length >= 1);
});

check('scanner ignores doc comments and string contents', () => {
  assert.equal(findNativeCalls('/** بديل كل window.confirm/alert */\nconst a = 1;').length, 0);
  assert.equal(findNativeCalls('// لا تستخدم confirm( هنا\nconst a = 1;').length, 0);
  assert.equal(findNativeCalls('const s = "https://x//y"; const t = `a/*b*/c`;').length, 0);
  assert.equal(findNativeCalls('const r = await ask({ title: "حذف؟" }); notify({ title: "تم" });').length, 0);
});

// ── العقد العام: صفر مواقع استدعاء أصلية في كل src ──
check('zero native dialog call sites across apps/hub-web/src', () => {
  const files = listSourceFiles(SRC);
  assert.ok(files.length > 100, `scan too small: ${files.length} files`);
  const offenders: string[] = [];
  for (const f of files) {
    const hits = findNativeCalls(fs.readFileSync(f, 'utf8'));
    for (const h of hits) offenders.push(`${path.relative(ROOT, f)}: ${h}`);
  }
  assert.deepEqual(offenders, [], `native dialog call sites found:\n${offenders.join('\n')}`);
});

// ── تثبيت مواقع الهجرة: البديل والنص العربي الحرفي في كل ملف ──
const contacts = read('apps/hub-web/src/app/module/contacts/page.tsx');
const mergeModal = read('apps/hub-web/src/components/contacts/MergePreviewModal.tsx');
const canned = read('apps/hub-web/src/app/module/canned/page.tsx');
const lines = read('apps/hub-web/src/app/module/lines/page.tsx');
const roles = read('apps/hub-web/src/app/module/roles/page.tsx');
const staff = read('apps/hub-web/src/app/module/staff/page.tsx');

check('contacts: validation prompts are notify info with exact texts', () => {
  assert.ok(contacts.includes("notify({ title: 'يرجى اختيار وسم أولاً', kind: 'info' })"));
  assert.ok(contacts.includes("notify({ title: 'يرجى إدخال اسم للقائمة', kind: 'info' })"));
  assert.ok(contacts.includes("notify({ title: 'يرجى إدخال الاسم أو رقم الهاتف', kind: 'info' })"));
});

check('contacts: errors are notify error with exact texts', () => {
  assert.ok(contacts.includes("notify({ title: data.error || 'حدث خطأ أثناء تعيين الوسوم', kind: 'error' })"));
  assert.ok(contacts.includes("notify({ title: data.error || 'فشل إنشاء القائمة', kind: 'error' })"));
  assert.ok(contacts.includes('notify({ title: `فشل التعديل: ${err.error}`, kind: \'error\' })'));
  assert.ok(contacts.includes('notify({ title: `فشل الإنشاء: ${err.error}`, kind: \'error\' })'));
  assert.ok(contacts.includes('notify({ title: `خطأ: ${err.message}`, kind: \'error\' })'));
  assert.ok(contacts.includes("notify({ title: 'فشل الحذف', kind: 'error' })"));
  const errMessageCount = (contacts.match(/notify\(\{ title: err\.message, kind: 'error' \}\)/g) || []).length;
  assert.equal(errMessageCount, 2, 'both modal catch blocks migrated');
});

check('contacts: delete confirm is ask() with exact question and early return', () => {
  assert.ok(contacts.includes('const del = await ask({ title: `هل أنت متأكد من حذف جهة الاتصال "${name}"؟`, danger: true });'));
  assert.ok(contacts.includes('if (!del.confirmed) return;'));
  assert.ok(contacts.includes('const { ask } = useOverlay();'));
});

check('merge modal: both merge errors are notify error', () => {
  assert.ok(mergeModal.includes("notify({ title: resData.error || 'فشلت عملية الدمج', kind: 'error' })"));
  assert.ok(mergeModal.includes('notify({ title: `خطأ: ${e.message}`, kind: \'error\' })'));
});

check('canned: delete confirm is ask() with exact question and early return', () => {
  assert.ok(canned.includes('const del = await ask({ title: `حذف "${row.title}" نهائياً؟`, danger: true });'));
  assert.ok(canned.includes('if (!del.confirmed) return;'));
});

check('lines: save error is notify error with exact text', () => {
  assert.ok(lines.includes('notify({ title: `خطأ: ${e.message}`, kind: \'error\' });'));
});

check('roles: sensitive-permission confirm is ask() title+body preserving full text', () => {
  assert.ok(roles.includes("title: `تفعيل «${perm?.label_ar || ''}» لدور «${activeRole.title_ar}» صلاحية حساسة.`"));
  assert.ok(roles.includes("body: 'هل أنت متأكد؟'"));
  assert.ok(roles.includes('if (!res.confirmed) return;'));
});

check('staff: department delete is async ask() with exact question, deptCall only on confirm', () => {
  assert.ok(staff.includes('title: `حذف قسم «${d.title_ar}»؟ سيتم فك ارتباط ${deptCounts.get(d.id) || 0} موظف به.`'));
  assert.ok(staff.includes('if (res.confirmed) {'));
  assert.ok(staff.includes("deptCall({ action: 'dept_delete', id: d.id });"));
});

check('contacts/staff: ask consumers sit inside AppShell via the Content-component pattern', () => {
  // useOverlay لا يعمل في مكوّن الصفحة الذي يرسم AppShell نفسه (السياق يسري
  // للأسفل فقط) — النمط المعتمد في canned/roles: محتوى داخلي + غلاف افتراضي.
  assert.ok(contacts.includes('function ContactsPageContent()'));
  assert.ok(contacts.includes('<ContactsPageContent />'));
  assert.ok(staff.includes('function StaffManagementPageContent()'));
  assert.ok(staff.includes('<StaffManagementPageContent />'));
});

check('all migrated files consume the unified overlay system', () => {
  assert.ok(contacts.includes("from '../../../components/overlay/notify'"));
  assert.ok(contacts.includes("from '../../../components/overlay/OverlayProvider'"));
  assert.ok(mergeModal.includes("from '../overlay/notify'"));
  assert.ok(canned.includes("from '../../../components/overlay/OverlayProvider'"));
  assert.ok(lines.includes("from '../../../components/overlay/notify'"));
  assert.ok(roles.includes("from '../../../components/overlay/OverlayProvider'"));
  assert.ok(staff.includes("from '../../../components/overlay/OverlayProvider'"));
});

console.log(`tests/dialogs: ${passed} passed`);
