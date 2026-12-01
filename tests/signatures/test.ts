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

/* ── SIG-FIX: أسماء الأدوار والأخطاء النظيفة وطبقة الخدمة ── */
import { roleDisplayName, mapRoleRows, isMissingNameArColumn } from '../../apps/hub-web/src/lib/signatures/roles';
import { signatureErrorMessage } from '../../apps/hub-web/src/lib/signatures/errors';
import { loadRoles, overlayNewPerms } from '../../apps/hub-web/src/lib/signatures/server';

{
  // سلسلة سقوط الاسم: name_ar ← title_ar ← خريطة AR.roles ← المفتاح
  eq(roleDisplayName('sales_lead', 'اسم رسمي', 'عنوان'), 'اسم رسمي', 'sigfix roles: name_ar wins');
  eq(roleDisplayName('sales_lead', null, 'عنوان بديل'), 'عنوان بديل', 'sigfix roles: title_ar second');
  eq(roleDisplayName('sales_lead', '   ', null), 'مدير المبيعات', 'sigfix roles: AR map fallback');
  eq(roleDisplayName('super_admin', null, null), 'مدير النظام الأعلى', 'sigfix roles: AR map super_admin');
  eq(roleDisplayName('unknown_role', null, null), 'unknown_role', 'sigfix roles: key last resort');
  eq(
    mapRoleRows([
      { id: '2', key: 'trainee', title_ar: 'متدرب' },
      { id: '1', key: 'observer', name_ar: 'مراقب الجودة' },
    ]).map((r) => r.key),
    ['observer', 'trainee'],
    'sigfix roles: mapRoleRows sorts by key'
  );
  eq(
    mapRoleRows([{ id: '1', key: 'observer', name_ar: 'مراقب الجودة', title_ar: 'مراقب' }])[0].name,
    'مراقب الجودة',
    'sigfix roles: mapRoleRows prefers name_ar'
  );
  ok(isMissingNameArColumn({ message: 'column roles.name_ar does not exist' }), 'sigfix roles: missing name_ar detected');
  ok(isMissingNameArColumn({ message: 'name_ar', code: '42703' }), 'sigfix roles: pg 42703 detected');
  eq(isMissingNameArColumn({ message: 'column roles.other does not exist' }), false, 'sigfix roles: other column not matched');
  eq(isMissingNameArColumn(null), false, 'sigfix roles: null error safe');
}

{
  // الرسائل النظيفة: ثابتة عربية، بلا أي نص خام من القاعدة
  eq(signatureErrorMessage('roles'), 'تعذّر قراءة الأدوار', 'sigfix errors: roles message');
  const contexts = ['policy', 'policySave', 'prefs', 'prefsSave', 'perms', 'permsSave', 'settings', 'settingsSave', 'staff', 'staffSave', 'generic'] as const;
  for (const c of contexts) {
    const m = signatureErrorMessage(c);
    ok(m.length > 0 && !/does not exist|column|postgrest|postgres/i.test(m), `sigfix errors: ${c} clean`);
  }
}

/** عميل Supabase وهمي: handler يقرر نتيجة كل استعلام بحسب الجدول والأعمدة */
function fakeSb(handler: (table: string, cols: string) => { data: any; error: any }) {
  const from = (table: string) => {
    let cols = '';
    const b: any = {
      select(c: string) { cols = c; return b; },
      order() { return Promise.resolve(handler(table, cols)); },
      then(res: any, rej: any) { return Promise.resolve(handler(table, cols)).then(res, rej); },
    };
    return b;
  };
  return { from } as any;
}

{
  // loadRoles: المحاولة الأولى تنجح بـ name_ar (بعد هبوط DB-FIX)
  const sb = fakeSb(() => ({
    data: [
      { id: '1', key: 'super_admin', name_ar: 'مدير النظام الأعلى', title_ar: 'عنوان قديم' },
      { id: '2', key: 'trainee', name_ar: null, title_ar: 'متدرب' },
    ],
    error: null,
  }));
  const roles = await loadRoles(sb);
  eq(roles.map((r) => r.name), ['مدير النظام الأعلى', 'متدرب'], 'sigfix loadRoles: name_ar primary, title_ar fallback');
}
{
  // loadRoles: العمود لم يهبط بعد ← إعادة محاولة بلا name_ar
  let calls = 0;
  const sb = fakeSb((_t: string, cols: string) => {
    calls++;
    if (cols.includes('name_ar')) {
      return { data: null, error: { message: 'column roles.name_ar does not exist', code: '42703' } };
    }
    return { data: [{ id: '3', key: 'sales_lead', title_ar: null }], error: null };
  });
  const roles = await loadRoles(sb);
  eq(calls, 2, 'sigfix loadRoles: retried without name_ar');
  eq(roles[0].name, 'مدير المبيعات', 'sigfix loadRoles: AR map covers missing titles');
}
{
  // loadRoles: خطأ حقيقي آخر ← رسالة نظيفة فقط، بلا نص خام
  const sb = fakeSb(() => ({ data: null, error: { message: 'connection reset by peer 10.0.0.1' } }));
  let thrown = '';
  try { await loadRoles(sb); } catch (e: any) { thrown = e.message; }
  eq(thrown, 'تعذّر قراءة الأدوار', 'sigfix loadRoles: clean error on real failure');
}
{
  // overlayNewPerms: الجديد يعلو الأساس، والغائب يبقى أساساً
  const base = new Map<string, { allowCustomEdit: boolean; canDisable: boolean }>([
    ['a', { allowCustomEdit: true, canDisable: false }],
    ['b', { allowCustomEdit: true, canDisable: false }],
  ]);
  const sb = fakeSb(() => ({ data: [{ staff_id: 'a', allow_custom_edit: false, can_disable: true }], error: null }));
  const out = await overlayNewPerms(sb, base);
  eq(out.get('a'), { allowCustomEdit: false, canDisable: true }, 'sigfix perms overlay: new wins');
  eq(out.get('b'), { allowCustomEdit: true, canDisable: false }, 'sigfix perms overlay: base kept');
}
{
  // overlayNewPerms: غياب الجدول الجديد ← الأساس كما هو؛ خطأ حقيقي ← رسالة نظيفة
  const base = new Map<string, { allowCustomEdit: boolean; canDisable: boolean }>([
    ['a', { allowCustomEdit: false, canDisable: true }],
  ]);
  const sbMissing = fakeSb(() => ({ data: null, error: { message: 'relation "staff_signature_perms" does not exist' } }));
  eq((await overlayNewPerms(sbMissing, base)).get('a'), { allowCustomEdit: false, canDisable: true }, 'sigfix perms overlay: missing table keeps base');
  const sbBad = fakeSb(() => ({ data: null, error: { message: 'boom raw detail' } }));
  let thrown = '';
  try { await overlayNewPerms(sbBad, base); } catch (e: any) { thrown = e.message; }
  eq(thrown, 'تعذّر قراءة صلاحيات التوقيع', 'sigfix perms overlay: clean error');
}

/* ── P14: حوكمة المدير — الأوضاع والقرارات النقية وبوابة المجموعات ── */
import {
  signatureModeOf,
  staffSignatureModeOf,
  canStaffDisableSignature,
  canStaffEditSignature,
} from '../../apps/hub-web/src/lib/signatures/policyDecision';
import { isMissingP14Column, P14_POLICY_COLUMNS } from '../../apps/hub-web/src/lib/signatures/server';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

{
  // وضع التفعيل العام بعبارة قرار المالك
  eq(signatureModeOf({ enabled: false }), 'off', 'p14 mode: disabled = off');
  eq(signatureModeOf({}), 'optional', 'p14 mode: defaults = optional');
  eq(signatureModeOf({ enforcement: 'required' }), 'forced', 'p14 mode: required = forced');
  eq(signatureModeOf({ enforcement: 'by_role' }), 'by_role', 'p14 mode: by_role kept');
  eq(signatureModeOf({ enabled: false, enforcement: 'required' }), 'off', 'p14 mode: off beats forced');
  // الوضع الفعّال للموظف عبر by_role
  eq(staffSignatureModeOf({ enforcement: 'by_role', roleEnforcement: { sales: 'required' } }, 'sales'), 'forced', 'p14 staff mode: role required = forced');
  eq(staffSignatureModeOf({ enforcement: 'by_role', roleEnforcement: { sales: 'required' } }, 'support'), 'optional', 'p14 staff mode: unlisted role = optional');
  eq(staffSignatureModeOf({ enforcement: 'by_role', roleEnforcement: { admin: 'exempt' } }, 'admin'), 'exempt', 'p14 staff mode: exempt role');
  eq(staffSignatureModeOf({ enabled: false }, 'sales'), 'off', 'p14 staff mode: policy off');
}

{
  // سماح الإيقاف الذاتي — مصفوفة القرار التي ترفض بها /api/signatures/me
  eq(canStaffDisableSignature({}, {}), true, 'p14 disable: optional default allows');
  eq(canStaffDisableSignature({ allowStaffOptOut: false }, {}), false, 'p14 disable: policy opt-out ban blocks');
  eq(canStaffDisableSignature({ allowStaffOptOut: false }, { canDisable: true }), true, 'p14 disable: admin exception beats policy ban');
  eq(canStaffDisableSignature({ enforcement: 'required' }, {}), false, 'p14 disable: forced blocks');
  eq(canStaffDisableSignature({ enforcement: 'required' }, { canDisable: true }), true, 'p14 disable: forced + exception allows');
  eq(canStaffDisableSignature({ enabled: false }, {}), false, 'p14 disable: off blocks');
  eq(canStaffDisableSignature({ enforcement: 'by_role', roleEnforcement: { sales: 'required' } }, {}, 'sales'), false, 'p14 disable: by_role required blocks');
  eq(canStaffDisableSignature({ enforcement: 'by_role', roleEnforcement: { sales: 'required' } }, {}, 'support'), true, 'p14 disable: by_role optional allows');
  eq(canStaffDisableSignature({ enforcement: 'by_role', roleEnforcement: { admin: 'exempt' } }, {}, 'admin'), false, 'p14 disable: exempt role has nothing to disable');
}

{
  // سماح التعديل الذاتي — سياسة عامة × منع فردي
  eq(canStaffEditSignature({}, {}), true, 'p14 edit: defaults allow');
  eq(canStaffEditSignature({ allowStaffEdit: false }, {}), false, 'p14 edit: policy ban blocks');
  eq(canStaffEditSignature({}, { allowCustomEdit: false }), false, 'p14 edit: individual ban blocks');
  eq(canStaffEditSignature({ allowStaffEdit: false }, { allowCustomEdit: false }), false, 'p14 edit: both bans block');
}

{
  // مصفوفة التركيب: الوضع × مجموعة/فردي × إيقاف ذاتي
  const base = { staffName: 'عمر', lineName: 'Master' };
  // off — لا شيء لأحد
  eq(composeSignature({ ...base, policy: { enabled: false } }).reason, 'policy_disabled', 'p14 matrix: off 1:1');
  eq(composeSignature({ ...base, isGroup: true, policy: { enabled: false } }).reason, 'policy_disabled', 'p14 matrix: off group');
  // optional فردي
  eq(composeSignature({ ...base, policy: { enforcement: 'optional' } }).applied, true, 'p14 matrix: optional 1:1 applies');
  eq(composeSignature({ ...base, policy: { enforcement: 'optional' }, prefs: { enabled: false } }).reason, 'disabled_by_staff', 'p14 matrix: optional 1:1 opt-out honored');
  const optBanned = composeSignature({ ...base, policy: { enforcement: 'optional', allowStaffOptOut: false }, prefs: { enabled: false } });
  eq(optBanned.applied, true, 'p14 matrix: optional + opt-out ban still applies');
  eq(optBanned.note, 'disable_not_permitted', 'p14 matrix: optional + opt-out ban note');
  // optional مجموعة
  eq(composeSignature({ ...base, isGroup: true, policy: { enforcement: 'optional' } }).applied, true, 'p14 matrix: group default ON (owner 2026-12-01 19:15 delivered default)');
  eq(composeSignature({ ...base, isGroup: true, policy: { enforcement: 'optional', inGroups: false } }).reason, 'group', 'p14 matrix: group blocked when manager turns the toggle off');
  eq(composeSignature({ ...base, isGroup: true, policy: { enforcement: 'optional', inGroups: true } }).applied, true, 'p14 matrix: group allowed by manager applies');
  eq(composeSignature({ ...base, isGroup: true, policy: { enforcement: 'optional', inGroups: true }, prefs: { enabled: false } }).reason, 'disabled_by_staff', 'p14 matrix: group allowed + opt-out honored');
  // forced فردي ومجموعة
  const forcedOut = composeSignature({ ...base, policy: { enforcement: 'required' }, prefs: { enabled: false } });
  eq(forcedOut.applied, true, 'p14 matrix: forced 1:1 ignores opt-out');
  eq(forcedOut.note, 'disable_not_permitted', 'p14 matrix: forced 1:1 note');
  eq(composeSignature({ ...base, isGroup: true, policy: { enforcement: 'required' } }).applied, true, 'p14 matrix: forced group applies under delivered default ON (owner 19:15)');
  eq(composeSignature({ ...base, isGroup: true, policy: { enforcement: 'required', inGroups: false } }).reason, 'group', 'p14 matrix: forced group gated when manager turns groups off');
  const forcedGroup = composeSignature({ ...base, isGroup: true, policy: { enforcement: 'required', inGroups: true }, prefs: { enabled: false } });
  eq(forcedGroup.applied, true, 'p14 matrix: forced group allowed applies despite opt-out');
  // حفظ السلوك القديم: بلا أي حقول P14 تبقى المجموعات بلا توقيع (P1)
  eq(composeSignature({ ...base, isGroup: true }).applied, true, 'p14 legacy: no policy fields = delivered default ON (owner 19:15)');
  eq(composeSignature({ ...base }).applied, true, 'p14 legacy: 1:1 default still applies');
}

{
  // كشف غياب أعمدة P14 قبل ترحيل 0020 (تدهور savePolicy الرشيق)
  eq(P14_POLICY_COLUMNS, ['in_groups', 'allow_staff_edit', 'allow_staff_optout'], 'p14 columns: list');
  ok(isMissingP14Column({ message: "Could not find the 'in_groups' column of 'signature_policy' in the schema cache" }), 'p14 columns: postgrest cache miss detected');
  ok(isMissingP14Column({ message: 'column signature_policy.allow_staff_optout does not exist' }), 'p14 columns: pg miss detected');
  eq(isMissingP14Column({ message: 'relation "signature_policy" does not exist' }), false, 'p14 columns: missing table is not a column miss');
  eq(isMissingP14Column({ message: 'connection reset by peer' }), false, 'p14 columns: unrelated error not matched');
  eq(isMissingP14Column(null), false, 'p14 columns: null safe');
}

{
  // عقود مصدرية: الإنفاذ الخادمي في المسارات ومسار الإرسال
  const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const readSrc = (rel: string) => fs.readFileSync(path.join(ROOT, 'apps', 'hub-web', 'src', rel), 'utf8');

  const composeRoute = readSrc('app/api/signatures/compose/route.ts');
  ok(composeRoute.includes('isGroup: body.is_group === true'), 'p14 contract: compose route passes is_group to the resolver');
  eq(composeRoute.includes("reason: 'group'"), false, 'p14 contract: compose route has no hard-coded group refusal');

  const meRoute = readSrc('app/api/signatures/me/route.ts');
  ok(meRoute.includes('canStaffEditSignature'), 'p14 contract: me route gates edits by the unified decision');
  ok(meRoute.includes('canStaffDisableSignature'), 'p14 contract: me route refuses opt-out by the unified decision');
  ok(meRoute.includes('status: 403'), 'p14 contract: me route refusals are 403');

  const sendLib = readSrc('lib/inbox/signatureSend.ts');
  ok(sendLib.includes('is_group: args.isGroup === true'), 'p14 contract: resolveSendText forwards is_group to the server');
  eq(sendLib.includes('args.isGroup || args.staffOptOut'), false, 'p14 contract: groups no longer short-circuited client-side');

  const migration = fs.readFileSync(path.join(ROOT, 'db', 'migrations', '0020_signature_policy_governance.sql'), 'utf8');
  ok(migration.includes('public.signature_policy'), 'p14 contract: migration targets public.signature_policy (live schema — policy tables verified in public 2026-12-01)');
  ok(
    migration.includes('in_groups') && migration.includes('allow_staff_edit') && migration.includes('allow_staff_optout'),
    'p14 contract: migration carries the three governance columns'
  );
}

import { loadPolicy, savePolicy } from '../../apps/hub-web/src/lib/signatures/server';
import { DEFAULT_POLICY } from '../../apps/hub-web/src/lib/signatures/types';

{
  // التوقيع في المجموعات — قرار المالك 2026-12-01 19:15: الافتراضي عند
  // التسليم مُفعَّل، وDTO السياسة يحمل inGroups ذهاباً وإياباً.
  const policySb = (row: any, capture?: { row?: any }) =>
    ({
      from: (_table: string) => {
        const b: any = {
          select() { return b; },
          eq() { return b; },
          maybeSingle() { return Promise.resolve({ data: row, error: null }); },
          upsert(r: any) { if (capture) capture.row = r; return Promise.resolve({ error: null }); },
        };
        return b;
      },
    } as any);

  const baseRow = {
    enabled: true, enforcement: 'optional', allow_name_edit: true,
    allow_color_change: true, show_line_default: true, role_enforcement: {},
    allow_staff_edit: true, allow_staff_optout: true,
  };
  eq((await loadPolicy(policySb({ ...baseRow, in_groups: false }))).policy.inGroups, false, 'sig inGroups: stored false loads as false (owner can turn it off)');
  eq((await loadPolicy(policySb({ ...baseRow, in_groups: true }))).policy.inGroups, true, 'sig inGroups: stored true loads as true');
  eq((await loadPolicy(policySb({ ...baseRow }))).policy.inGroups, true, 'sig inGroups: missing value defaults to ENABLED (delivered default)');
  eq(DEFAULT_POLICY.inGroups, true, 'sig inGroups: DEFAULT_POLICY ships enabled (owner 19:15)');

  const capOff: { row?: any } = {};
  await savePolicy(policySb(null, capOff), { ...DEFAULT_POLICY, inGroups: false });
  eq(capOff.row?.in_groups, false, 'sig inGroups: save writes in_groups=false');
  const capOn: { row?: any } = {};
  await savePolicy(policySb(null, capOn), { ...DEFAULT_POLICY, inGroups: true });
  eq(capOn.row?.in_groups, true, 'sig inGroups: save writes in_groups=true');

  // بوابة الإرسال للمجموعات عبر composeSignature بالسياسة المحمّلة:
  // true تُركّب التوقيع في المجموعة، وfalse تحجبه.
  const sigBase = { staffName: 'أيمن مريعي', lineName: 'المبيعات 2' };
  eq(composeSignature({ ...sigBase, isGroup: true, policy: { ...DEFAULT_POLICY, inGroups: true } }).applied, true, 'sig inGroups: group send composes when policy on');
  eq(composeSignature({ ...sigBase, isGroup: true, policy: { ...DEFAULT_POLICY, inGroups: false } }).applied, false, 'sig inGroups: group send omits when policy off');
}

console.log(`signatures tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
