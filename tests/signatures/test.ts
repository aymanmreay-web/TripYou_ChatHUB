/**
 * اختبارات وحدة لـ composeSignature و extractSignatureFromBody (HUB-102).
 * تُبنى وتُشغَّل عبر: node tests/signatures/run.mjs
 * (نفس نمط tests/permissions و tests/tasks: esbuild + node مباشرة.)
 */
import { composeSignature, extractSignatureFromBody } from '../../apps/hub-web/src/lib/signatures/composeSignature';

let passed = 0;
let failed = 0;
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    passed++;
  } else {
    failed++;
    console.error(`✗ ${label}\n  expected: ${e}\n  actual:   ${a}`);
  }
}
function ok(cond: boolean, label: string) {
  eq(cond, true, label);
}

const GREEN = '#34A853';

/* ── التركيب الأساسي ── */
{
  const r = composeSignature({ staffName: 'سارة العمري', lineName: 'Sales-1', prefs: { dotColor: GREEN } });
  eq(r.applied, true, 'basic: applied');
  eq(r.text, 'سارة العمري · ● · واتساب Sales-1', 'basic: text format');
  eq(r.parts, { name: 'سارة العمري', dotColor: GREEN, lineLabel: 'واتساب Sales-1' }, 'basic: parts');
}
{
  // اسم إنجليزي
  const r = composeSignature({ staffName: 'John Smith', lineName: 'Master', prefs: { dotColor: '#1A73E8' } });
  eq(r.text, 'John Smith · ● · واتساب Master', 'english name');
}
{
  // اسم طويل جداً — لا قصّ ولا كسر
  const long = 'عبد الرحمن بن محمد العلوي الشريف الحسني الدمشقي';
  const r = composeSignature({ staffName: long, lineName: 'Master' });
  eq(r.text, `${long} · واتساب Master`, 'long arabic name kept whole');
}
{
  // بلا لون نقطة — يُحذف مقطع النقطة فقط
  const r = composeSignature({ staffName: 'محمد', lineName: 'Sales-2' });
  eq(r.text, 'محمد · واتساب Sales-2', 'no dot color');
  eq(r.parts.dotColor, null, 'no dot color part');
}
{
  // خط بلا اسم (lineName فارغ) — يختفي جزء الخط
  const r = composeSignature({ staffName: 'ليان', lineName: '', prefs: { dotColor: GREEN } });
  eq(r.text, 'ليان · ●', 'empty line name omitted');
  eq(r.parts.lineLabel, null, 'empty line label null');
}
{
  // بلا اسم موظف وبلا تجاوز — يبقى الخط وحده
  const r = composeSignature({ staffName: '', lineName: 'Master' });
  eq(r.text, 'واتساب Master', 'line only when no name');
}
{
  // لا شيء إطلاقاً — لا توقيع
  const r = composeSignature({ staffName: '  ', lineName: null });
  eq(r.applied, false, 'empty: not applied');
  eq(r.reason, 'empty', 'empty: reason');
}

/* ── التفضيلات ── */
{
  // تجاوز الاسم المعروض يغلب الاسم الحقيقي
  const r = composeSignature({ staffName: 'سارة العمري', prefs: { displayName: 'سارة — حجوزات' }, lineName: 'Sales-1' });
  eq(r.parts.name, 'سارة — حجوزات', 'display name override wins');
}
{
  // إخفاء الخط من التفضيلات
  const r = composeSignature({ staffName: 'عمر', lineName: 'Sales-1', prefs: { showLine: false } });
  eq(r.text, 'عمر', 'showLine=false hides line');
}
{
  // افتراضي السياسة لإظهار الخط
  const r = composeSignature({
    staffName: 'عمر',
    lineName: 'Sales-1',
    policy: { showLineDefault: false },
  });
  eq(r.text, 'عمر', 'policy showLineDefault=false hides line');
}
{
  // منع تغيير اللون في السياسة يُسقط اللون المخزّن
  const r = composeSignature({
    staffName: 'عمر',
    prefs: { dotColor: GREEN },
    policy: { allowColorChange: false },
  });
  eq(r.parts.dotColor, null, 'allowColorChange=false drops stored color');
}

/* ── التفعيل والإلزام ── */
{
  // موظف أوقف توقيعه والسياسة اختيارية — لا توقيع
  const r = composeSignature({ staffName: 'عمر', prefs: { enabled: false }, policy: { enforcement: 'optional' } });
  eq(r.applied, false, 'optional + staff disabled: not applied');
  eq(r.reason, 'disabled_by_staff', 'optional + staff disabled: reason');
}
{
  // إلزامي للجميع + إيقاف من الموظف دون استثناء — يبقى مطبقاً مع ملاحظة
  const r = composeSignature({
    staffName: 'عمر',
    lineName: 'Master',
    prefs: { enabled: false },
    policy: { enforcement: 'required' },
    perms: { canDisable: false },
  });
  eq(r.applied, true, 'required + disabled without perm: still applied');
  eq(r.note, 'disable_not_permitted', 'required + disabled without perm: note');
}
{
  // إلزامي لكن الإدارة منحت حق الإيقاف — لا توقيع
  const r = composeSignature({
    staffName: 'عمر',
    prefs: { enabled: false },
    policy: { enforcement: 'required' },
    perms: { canDisable: true },
  });
  eq(r.applied, false, 'required + canDisable grant: not applied');
  eq(r.reason, 'disabled_by_staff', 'required + canDisable grant: reason');
}
{
  // حسب الدور: دور معفى
  const r = composeSignature({
    staffName: 'عمر',
    roleKey: 'admin',
    policy: { enforcement: 'by_role', roleEnforcement: { admin: 'exempt' } },
  });
  eq(r.applied, false, 'by_role exempt: not applied');
  eq(r.reason, 'exempt', 'by_role exempt: reason');
}
{
  // حسب الدور: دور إلزامي ودور غير مذكور (افتراضي اختياري)
  const req = composeSignature({
    staffName: 'عمر',
    roleKey: 'sales',
    prefs: { enabled: false },
    policy: { enforcement: 'by_role', roleEnforcement: { sales: 'required' } },
  });
  eq(req.applied, true, 'by_role required role: applied despite disable');
  const opt = composeSignature({
    staffName: 'عمر',
    roleKey: 'support',
    prefs: { enabled: false },
    policy: { enforcement: 'by_role', roleEnforcement: { sales: 'required' } },
  });
  eq(opt.applied, false, 'by_role unlisted role defaults optional');
}
{
  // إيقاف السياسة العامة
  const r = composeSignature({ staffName: 'عمر', policy: { enabled: false } });
  eq(r.applied, false, 'policy disabled: not applied');
  eq(r.reason, 'policy_disabled', 'policy disabled: reason');
}

/* ── extractSignatureFromBody ── */
{
  const body = 'أهلاً بك، تم تأكيد حجزك.\n\nسارة العمري · ● · واتساب Sales-1';
  const r = extractSignatureFromBody(body);
  ok(r !== null, 'extract new format: found');
  eq(r?.body, 'أهلاً بك، تم تأكيد حجزك.', 'extract new format: body');
  eq(r?.signature, 'سارة العمري · ● · واتساب Sales-1', 'extract new format: signature');
}
{
  // الشكل القديم بفاصل « — » وأجزاء ثلاثة
  const body = 'شكراً لتواصلك.\n\n*سارة العمري* (مبيعات) — قسم المبيعات — واتساب الخط الرئيسي';
  const r = extractSignatureFromBody(body);
  ok(r !== null, 'extract legacy format: found');
  eq(r?.body, 'شكراً لتواصلك.', 'extract legacy format: body');
}
{
  // نص عادي ينتهي بكلمة واتساب دون شكل التوقيع — لا تخمين
  eq(extractSignatureFromBody('راسلنا على واتساب في أي وقت'), null, 'no false positive: plain mention');
  eq(extractSignatureFromBody('سطر واحد\nواتساب Sales-1'), null, 'no false positive: no blank-line boundary');
  eq(extractSignatureFromBody('نص\n\nواتساب Sales-1'), null, 'no false positive: line part alone');
  eq(extractSignatureFromBody(''), null, 'empty body');
  eq(extractSignatureFromBody(null), null, 'null body');
}

console.log(`signatures tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
