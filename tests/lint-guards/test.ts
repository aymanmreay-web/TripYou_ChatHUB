/**
 * حراس ساكنة — القسم 3-د من خطة التنفيذ V2 (أُنشئت في WP0،
 * وأصبحت فشلاً صلباً كاملاً في WP3 كما تنص الخطة).
 *
 * يفحص شجرة apps/hub-web/src، وكل الفحوص التالية يجب أن تكون صفراً
 * وإلا فشل البناء:
 * 1) فئات slate/gray في components/** وapp/** — البديل هو السلم
 *    المحايد n (--n-*-rgb في globals.css) أو متغيرات الثيم.
 * 2) قيم hex/rgb حرفية خارج globals.css — باستثناء قائمة بيضاء
 *    ضيقة موثّقة أدناه لألوان هي «بيانات» لا واجهة (قيم يحرّرها
 *    المستخدم أو تأتي من قاعدة البيانات أو علامة طرف ثالث).
 *    القائمة سقف عددي لكل ملف: أي زيادة فوق السقف أو أي ملف جديد
 *    = فشل صلب، وتُطبع القيود المستهلَكة دائماً لتبقى مرئية.
 * 3) window.confirm/alert/prompt في src كله.
 * 4) scrollIntoView في مسارات صندوق الوارد.
 * 5) أزرار <button> خام في components/inbox/** — البديل Button
 *    وIconButton من components/ui.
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
function report(name: string, violations: number, perFile: Record<string, number>) {
  const ok = violations === 0;
  if (!ok) hardFailed++;
  console.log(`  ${ok ? '✓' : '✗'} ${name}: ${violations} تجاوز`);
  if (!ok) console.log(`      الملفات: ${topFiles(perFile)}`);
}

/**
 * القائمة البيضاء لألوان البيانات (فحص 2) — كل قيد بسقف عددي وسبب
 * مكتوب. القيم هنا ليست ألوان واجهة: إما بيانات يحرّرها المستخدم
 * (منتقي ألوان/تخصيص مظهر)، أو ألوان وسوم/خطوط قادمة من قاعدة
 * البيانات مع افتراضي عند الغياب، أو محتوى وهمي للمعاينة، أو
 * علامة طرف ثالث ثابتة بطبيعتها. أي لون واجهة جديد يُمنع منعاً
 * باتاً: الحل هو متغير ثيم في globals.css.
 */
const HEX_WHITELIST: Record<string, { max: number; reason: string }> = {
  'components/common/ModernColorPicker.tsx': {
    max: 41,
    reason: 'منتقي ألوان: القيم هي بيانات اللون المُحرَّرة نفسها (لوحة جاهزة + قيمة افتراضية + نص العرض)',
  },
  'components/settings/AppearancePanel.tsx': {
    max: 15,
    reason: 'بيانات تخصيص المظهر: عينات ألوان + ألوان شعار Google الرباعية في منتقي مخصص + قيمة/تلميح لون أساسي يُحفَظ في الإعدادات (كانت في app/admin_appearance قبل نقلها إلى مركز الإعدادات في WP-IA-1)',
  },
  'components/mobile/MobileSettings.tsx': {
    max: 5,
    reason: 'عينات ألوان الثيمات الخمسة في تصميم الجوال المعتمد: قيم بيانات تُعرَض كمربعات لون وتُطابَق بمعرّفات الثيمات (theme-purple/blue/emerald/glow/sunset) — كعينات AppearancePanel نفسها',
  },
  'components/mobile/MobileConversationList.tsx': {
    max: 2,
    reason: 'قيمتا ظلّ التصميم المعتمد حرفياً كما في CSS التصميم (ظل قائمة المزيد المنسدلة وزر الإنشاء العائم) — لا رموز ظل مكافئة في globals.css',
  },
  'components/mobile/MobileInboxesAdmin.tsx': {
    max: 6,
    reason: 'إدارة الصناديق على الجوال (المرحلة 4): لونا توست التراجع عن الحذف في اللوحة المعتمدة (نفس توست سطح المكتب في InboxCardsTab) + 4 وقفات #000 في تدرّج قناع تلاشي حافة شريط التبويبات الداخلية — بيانات شفافية للقناع لا لون واجهة',
  },
  'app/design-kit/page.tsx': {
    max: 12,
    reason: 'بيانات عرض لصفحة مرجعية: تدرجات بطاقات تجريبية + ألوان وسوم وحضور تجريبية — ليست واجهة إنتاج',
  },
  'app/module/labels/page.tsx': {
    max: 6,
    reason: 'بيانات ألوان الوسوم: قيمة افتراضية لوسم جديد + بيانات وسوم وهمية + لون حالة افتراضي يُخزَّن',
  },
  'app/dev/preview/fixtures/messages.ts': {
    max: 4,
    reason: 'ألوان محتوى داخل SVG لصورة وهمية في معاينة WP0 — بيانات محتوى لا واجهة',
  },
  'app/login/page.tsx': {
    max: 4,
    reason: 'شعار Google الرسمي في زر الدخول: علامة طرف ثالث بألوانها الثابتة بطبيعتها',
  },
  'app/dev/preview/PreviewScene.tsx': {
    max: 3,
    reason: 'ألوان وسوم/خطوط في بيانات المعاينة الوهمية تحاكي قيم قاعدة البيانات',
  },
  'app/module/contacts/page.tsx': {
    max: 3,
    reason: 'لون وسم افتراضي يُستخدَم فقط عند غياب لون الوسم في البيانات',
  },
  'components/inbox/ConversationInfoPanel.tsx': {
    max: 3,
    reason: 'لون وسم افتراضي يُستخدَم فقط عند غياب hex_color في البيانات',
  },
  'app/layout.tsx': {
    max: 1,
    reason: 'themeColor وصفية للمتصفح (meta) — تساوي خلفية الثيم الافتراضي ولا ترسم واجهة',
  },
  'app/api/inboxes/route.ts': {
    max: 1,
    reason: 'لون افتراضي لصندوق جديد يُخزَّن في قاعدة البيانات (بيانات لا واجهة)',
  },
  'app/api/tags/route.ts': {
    max: 1,
    reason: 'لون افتراضي لوسم جديد يُخزَّن في قاعدة البيانات (بيانات لا واجهة)',
  },
  'app/module/inboxes/page.tsx': {
    max: 1,
    reason: 'لون افتراضي لصندوق وارد جديد يُخزَّن في قاعدة البيانات',
  },
  'components/settings/inboxes/inboxAdminShared.ts': {
    max: 6,
    reason: 'بيانات ألوان الصناديق الجاهزة في نافذة الإنشاء/التعديل: قيم بيانات يختارها المستخدم وتُخزَّن في عمود color للصندوق (إعادة هيكلة إدارة الصناديق، المرحلة 2)',
  },
  'components/settings/inboxes/InboxCardsTab.tsx': {
    max: 2,
    reason: 'لونا توست التراجع عن الحذف في اللوحة المعتمدة (خلفية داكنة ثابتة + لون رابط التراجع) — سطح إشعار عائم لا يتبع ثيم الصفحة في اللوحة نفسها',
  },
  'components/inbox/NativeChatInbox.tsx': {
    max: 1,
    reason: 'لون نقطة وسم افتراضي يُستخدَم فقط عند غياب لون الوسم في البيانات',
  },
};

console.log('الحراس الساكنة (القسم 3-د) — كل الفحوص فشل صلب منذ WP3:');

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

// 1) slate/gray — صفر صلب
{
  const r = countIn(uiFiles, /\b(?:slate|gray)-\d{2,3}\b/g);
  report('فئات slate/gray في components+app', r.total, r.perFile);
}
// 2) hex/rgb خارج globals.css — صفر صلب عدا القائمة البيضاء الموثّقة
{
  // بلا حدّ كلمة قبل rgba حتى تُرصد داخل قيم Tailwind الاعتباطية (…_rgba()
  const r = countIn(uiFiles, /#[0-9a-fA-F]{3,8}\b|rgba?\s*\(/g);
  let violations = 0;
  const violationFiles: Record<string, number> = {};
  let whitelistedTotal = 0;
  for (const [file, count] of Object.entries(r.perFile)) {
    const wl = HEX_WHITELIST[file];
    if (wl && count <= wl.max) {
      whitelistedTotal += count;
      console.log(`      ◦ قائمة بيضاء: ${file} — ${count}/${wl.max} (${wl.reason})`);
    } else {
      const excess = wl ? count - wl.max : count;
      violations += excess;
      violationFiles[file] = excess;
      if (wl) console.log(`      ✗ ${file}: تجاوز سقف القائمة البيضاء بـ ${excess} (السبب الموثّق: ${wl.reason})`);
    }
  }
  console.log(`      (إجمالي المسموح الموثّق: ${whitelistedTotal} قيمة لون بيانات)`);
  report('قيم hex/rgb حرفية خارج globals.css (عدا القائمة البيضاء)', violations, violationFiles);
}
// 3) حوارات المتصفح الأصلية — صفر صلب
{
  const r = countIn(allSrcFiles, /\b(?:window\.)?(?:confirm|alert|prompt)\s*\(/g);
  report('window.confirm/alert/prompt في src', r.total, r.perFile);
}
// 4) scrollIntoView في مسارات الوارد — صفر صلب
{
  const r = countIn(inboxFiles, /\.scrollIntoView\s*\(/g);
  report('scrollIntoView في مسارات صندوق الوارد', r.total, r.perFile);
}
// 5) أزرار خام في مكوّنات الوارد — صفر صلب
{
  const r = countIn(walk(path.join(SRC, 'components', 'inbox'), ['.tsx']), /<button[\s>]/g);
  report('أزرار <button> خام في components/inbox', r.total, r.perFile);
}

console.log(
  hardFailed === 0
    ? '\nlint-guards: كل الحراس خضراء (فشل صلب منذ WP3)'
    : `\nlint-guards: ${hardFailed} حارس منكسر — البناء يفشل`
);
process.exit(hardFailed === 0 ? 0 : 1);
