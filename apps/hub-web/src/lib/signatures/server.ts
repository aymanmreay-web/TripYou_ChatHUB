/**
 * طبقة الخادم لنظام التوقيع الموحّد (HUB-102) — للاستخدام في مسارات API فقط.
 *
 * استراتيجية التخزين المزدوجة (توافق كامل قبل الترحيل وبعده):
 *   1. الجداول المقترحة في coordination/proposals/HUB-102.md
 *      (signature_policy / staff_signature_prefs / staff_signature_perms)
 *      هي مصدر الحقيقة عند اعتمادها وتطبيقها من المنسق.
 *   2. قبل تطبيقها، تعمل هذه الطبقة فوق الجداول الحية الحالية
 *      (signature_settings + staff_signatures) بترجمة موثقة في HANDOFF،
 *      فلا يتعطل شيء اليوم ولا يتغير السلوك عند الترحيل.
 *
 * كل قراءة/كتابة تفحص الخطأ فعلياً — لا نجاح صامت (إصلاح مشكلة 17-أ/2).
 *
 * SIG-FIX (2026-11-24): الجداول الجديدة مطبّقة حياً منذ سكربت Phase-3
 * رقم 03 (تحقّق مباشر من القاعدة)، فالمسار الأول هو العامل فعلياً
 * والسقوط للقديم احتياط بيئات لم يُطبَّق عليها السكربت. إصلاحان:
 *   1. loadRoles() هنا هي نقطة قراءة الأدوار الوحيدة لمسارات التواقيع:
 *      name_ar (يضيفه DB-FIX حياً بأمر المالك) ← title_ar ← خريطة
 *      AR.roles، مع إعادة محاولة بلا name_ar إن لم يكن قد هبط بعد —
 *      بدل استعلام name_ar الأعمى الذي أسقط صفحة السياسة أصلاً.
 *   2. كل أخطاء القاعدة تُرمى عبر throwSignatureError برسائل عربية
 *      نظيفة ثابتة؛ النص الخام يُسجَّل في سجل الخادم فقط ولا يصل
 *      الواجهة أبداً.
 */
import { getSupabaseAdmin } from '../supabase';
import { composeSignature, ComposedSignature } from './composeSignature';
import {
  SignaturePolicy,
  SignaturePrefs,
  SignaturePerms,
  DEFAULT_POLICY,
  DEFAULT_PREFS,
  DEFAULT_PERMS,
} from './types';
import { isMissingNameArColumn, mapRoleRows, RoleDbRow, SignatureRole } from './roles';
import { normalizeSignatureStyle } from './appearance';
import { throwSignatureError } from './errors';
import { canStaffEditSignature } from './policyDecision';

type SupabaseLike = ReturnType<typeof getSupabaseAdmin>;

/** هل الخطأ سببه غياب جدول/عمود لم يُرحَّل بعد؟ */
export function isMissingRelation(error: any, name?: string): boolean {
  const msg = String(error?.message || error || '');
  if (name && !msg.includes(name)) return false;
  return /does not exist|schema cache|Could not find/i.test(msg);
}

/** أعمدة حوكمة P14 على signature_policy — تُرحَّل في db/migrations/0020 */
export const P14_POLICY_COLUMNS = ['in_groups', 'allow_staff_edit', 'allow_staff_optout'] as const;

/** أعمدة مظهر التوقيع (قرار المالك 2026-12-01 21:57) — db/migrations/0022 */
export const APPEARANCE_POLICY_COLUMNS = [
  'sig_separator',
  'sig_style',
  'sig_bold',
  'sig_italic',
  'sig_font',
] as const;

/**
 * هل الخطأ سببه غياب أحد أعمدة P14 قبل تطبيق ترحيل 0020؟
 * (رسالة PostgREST: Could not find the 'in_groups' column of
 * 'signature_policy' in the schema cache — أو 42703 من Postgres.)
 * عندها يحفظ savePolicy بقية السياسة ويُبلّغ الأعمدة في pending —
 * لا فشل كلي ولا نجاح وهمي.
 */
export function isMissingP14Column(error: any): boolean {
  const msg = String(error?.message || error || '');
  if (!P14_POLICY_COLUMNS.some((c) => msg.includes(c))) return false;
  return /does not exist|schema cache|Could not find|42703/i.test(msg) || error?.code === '42703';
}

/** نفس منطق P14 لأعمدة المظهر قبل تطبيق ترحيل 0022 */
export function isMissingAppearanceColumn(error: any): boolean {
  const msg = String(error?.message || error || '');
  if (!APPEARANCE_POLICY_COLUMNS.some((c) => msg.includes(c))) return false;
  return /does not exist|schema cache|Could not find|42703/i.test(msg) || error?.code === '42703';
}

/* ───────────────────────── الأدوار (SIG-FIX) ───────────────────────── */

/**
 * قراءة الأدوار — نقطة القراءة الوحيدة لمسارات التواقيع.
 * المحاولة الأولى بالأعمدة الكاملة (id, key, name_ar, title_ar)؛ إن لم
 * يكن عمود name_ar قد هبط بعد (إصلاح DB-FIX الحيّ) أو لم تُحدَّث
 * واجهة public.roles، تعيد المحاولة بدونه بدل إسقاط القراءة كلها،
 * والاسم يُشتق بسلسلة السقوط في roles.ts. أي خطأ آخر: رسالة نظيفة.
 */
export async function loadRoles(sb: SupabaseLike): Promise<SignatureRole[]> {
  const full = await sb
    .from('roles')
    .select('id, key, name_ar, title_ar')
    .order('key', { ascending: true });
  if (!full.error) return mapRoleRows((full.data ?? []) as RoleDbRow[]);
  if (!isMissingNameArColumn(full.error)) throwSignatureError('roles', full.error);

  const fallback = await sb
    .from('roles')
    .select('id, key, title_ar')
    .order('key', { ascending: true });
  if (fallback.error) throwSignatureError('roles', fallback.error);
  return mapRoleRows((fallback.data ?? []) as RoleDbRow[]);
}

/* ───────────────────────── السياسة ───────────────────────── */

export interface LoadedPolicy {
  policy: SignaturePolicy;
  storage: 'signature_policy' | 'legacy';
}

/** ترجمة send_mode القديم إلى إلزام (تقريب موثق — يُستبدل بجدول السياسة عند الترحيل) */
function legacySendModeToEnforcement(sendMode: string | null | undefined): {
  enabled: boolean;
  enforcement: SignaturePolicy['enforcement'];
} {
  switch (sendMode) {
    case 'disabled':
      return { enabled: false, enforcement: 'optional' };
    case 'manual':
      return { enabled: true, enforcement: 'optional' };
    case 'first_only':
    case 'always':
    default:
      return { enabled: true, enforcement: 'required' };
  }
}

export async function loadPolicy(sb: SupabaseLike): Promise<LoadedPolicy> {
  const { data, error } = await sb
    .from('signature_policy')
    .select('*')
    .eq('scope', 'system')
    .maybeSingle();
  if (!error && data) {
    return {
      storage: 'signature_policy',
      policy: {
        enabled: data.enabled ?? true,
        enforcement: data.enforcement || 'optional',
        allowNameEdit: data.allow_name_edit ?? true,
        allowColorChange: data.allow_color_change ?? true,
        showLineDefault: data.show_line_default ?? true,
        roleEnforcement: (data.role_enforcement as SignaturePolicy['roleEnforcement']) || {},
        // غياب القيمة = افتراضي التسليم المُفعَّل للمجموعات (قرار
        // المالك 2026-12-01 19:15)؛ التعديل والإيقاف الذاتيان مسموحان
        inGroups: data.in_groups ?? true,
        allowStaffEdit: data.allow_staff_edit ?? true,
        allowStaffOptOut: data.allow_staff_optout ?? true,
        // مظهر التوقيع (2026-12-01 21:57): غياب الأعمدة قبل ترحيل
        // 0022 = كل شيء مطفأ/عادي — نص اليوم حرفياً
        sigSeparator: data.sig_separator ?? false,
        sigStyle: normalizeSignatureStyle(data.sig_style),
        sigBold: data.sig_bold ?? false,
        sigItalic: data.sig_italic ?? false,
        sigFont: data.sig_font ?? '',
      },
    };
  }
  if (error && !isMissingRelation(error, 'signature_policy')) {
    throwSignatureError('policy', error);
  }
  // تراجع للجدول الحي الحالي
  const legacy = await sb
    .from('signature_settings')
    .select('send_mode')
    .eq('scope_type', 'system')
    .maybeSingle();
  if (legacy.error) {
    // لا إعدادات أصلاً في القاعدة — الافتراضات الآمنة (اختياري) دون اختلاق بيانات
    return { storage: 'legacy', policy: { ...DEFAULT_POLICY } };
  }
  const mapped = legacySendModeToEnforcement(legacy.data?.send_mode);
  return { storage: 'legacy', policy: { ...DEFAULT_POLICY, ...mapped } };
}

export async function savePolicy(
  sb: SupabaseLike,
  policy: SignaturePolicy
): Promise<{ storage: 'signature_policy' | 'legacy'; pending: string[] }> {
  const baseRow = {
    scope: 'system',
    enabled: policy.enabled,
    enforcement: policy.enforcement,
    allow_name_edit: policy.allowNameEdit,
    allow_color_change: policy.allowColorChange,
    show_line_default: policy.showLineDefault,
    role_enforcement: policy.roleEnforcement,
    updated_at: new Date().toISOString(),
  };
  // P14: أعمدة الحوكمة (ترحيل 0020) — تُكتب مع الصف متى وُجدت
  const p14Row = {
    in_groups: policy.inGroups,
    allow_staff_edit: policy.allowStaffEdit,
    allow_staff_optout: policy.allowStaffOptOut,
  };
  // مظهر التوقيع (ترحيل 0022) — نفس معاملة P14 عند غياب الأعمدة
  const appearanceRow = {
    sig_separator: policy.sigSeparator,
    sig_style: policy.sigStyle,
    sig_bold: policy.sigBold,
    sig_italic: policy.sigItalic,
    sig_font: policy.sigFont,
  };
  const row = { ...baseRow, ...p14Row, ...appearanceRow };
  const { error } = await sb.from('signature_policy').upsert(row, { onConflict: 'scope' });
  if (!error) return { storage: 'signature_policy', pending: [] };
  const missingP14 = isMissingP14Column(error);
  const missingAppearance = isMissingAppearanceColumn(error);
  if (missingP14 || missingAppearance) {
    // الأعمدة لم تُرحَّل بعد: تُحفظ بقية السياسة وتُبلَّغ الأعمدة
    // الغائبة في pending (تُخزَّن فعلياً بعد تطبيق ترحيلها)
    const retryRow = {
      ...baseRow,
      ...(missingP14 ? {} : p14Row),
      ...(missingAppearance ? {} : appearanceRow),
    };
    const retry = await sb.from('signature_policy').upsert(retryRow, { onConflict: 'scope' });
    if (!retry.error) {
      return {
        storage: 'signature_policy',
        pending: [
          ...(missingP14 ? [...P14_POLICY_COLUMNS] : []),
          ...(missingAppearance ? [...APPEARANCE_POLICY_COLUMNS] : []),
        ],
      };
    }
    if (!isMissingRelation(retry.error, 'signature_policy')) {
      throwSignatureError('policySave', retry.error);
    }
  } else if (!isMissingRelation(error, 'signature_policy')) {
    throwSignatureError('policySave', error);
  }
  // تراجع: ترجمة جزئية إلى send_mode القديم؛ إلزام الأدوار لا يُخزَّن قبل الترحيل
  const sendMode = !policy.enabled
    ? 'disabled'
    : policy.enforcement === 'optional'
      ? 'manual'
      : 'always';
  const legacy = await sb
    .from('signature_settings')
    .upsert(
      { scope_type: 'system', scope_id: 'default', send_mode: sendMode, updated_at: new Date().toISOString() },
      { onConflict: 'scope_type,scope_id' }
    );
  if (legacy.error) throwSignatureError('policySave', legacy.error);
  // في التخزين القديم لا موضع لإلزام الأدوار ولا لأعمدة حوكمة P14 ولا للمظهر
  const pending = [
    ...(policy.enforcement === 'by_role' ? ['role_enforcement'] : []),
    ...P14_POLICY_COLUMNS,
    ...APPEARANCE_POLICY_COLUMNS,
  ];
  return { storage: 'legacy', pending };
}

/* ───────────────────────── التفضيلات والصلاحيات ───────────────────────── */

export interface LoadedPrefs {
  prefs: SignaturePrefs;
  storage: 'staff_signature_prefs' | 'legacy' | 'defaults';
  /** هل جدول staff_signatures موجود في القاعدة الحية؟ (فحص غير مباشر عبر نجاح الاستعلام) */
  legacyTableAvailable: boolean | null;
}

export async function loadPrefs(sb: SupabaseLike, staffId: string): Promise<LoadedPrefs> {
  const { data, error } = await sb
    .from('staff_signature_prefs')
    .select('*')
    .eq('staff_id', staffId)
    .maybeSingle();
  if (!error && data) {
    return {
      storage: 'staff_signature_prefs',
      legacyTableAvailable: null,
      prefs: {
        displayName: data.display_name ?? null,
        dotColor: data.dot_color ?? null,
        showLine: data.show_line ?? null,
        enabled: data.enabled ?? null,
      },
    };
  }
  if (error && !isMissingRelation(error, 'staff_signature_prefs')) {
    throwSignatureError('prefs', error);
  }
  const legacy = await sb
    .from('staff_signatures')
    .select('custom_part1, is_active')
    .eq('staff_id', staffId)
    .maybeSingle();
  if (legacy.error) {
    // الجدول نفسه غائب من القاعدة الحية (مشكلة 17-أ/2) — افتراضات دون كتابة وهمية
    return { storage: 'defaults', legacyTableAvailable: false, prefs: { ...DEFAULT_PREFS } };
  }
  if (!legacy.data) {
    return { storage: 'legacy', legacyTableAvailable: true, prefs: { ...DEFAULT_PREFS } };
  }
  return {
    storage: 'legacy',
    legacyTableAvailable: true,
    prefs: {
      // جسر ترحيل: custom_part1 الحر كان فعلياً «الاسم المعروض» — تُزال نجمتا التنسيق
      displayName: legacy.data.custom_part1
        ? String(legacy.data.custom_part1).replace(/\*/g, '').trim() || null
        : null,
      dotColor: null,
      showLine: null,
      enabled: legacy.data.is_active ?? null,
    },
  };
}

export async function savePrefs(
  sb: SupabaseLike,
  staffId: string,
  prefs: SignaturePrefs
): Promise<{ storage: 'staff_signature_prefs' | 'legacy'; pending: string[] }> {
  const { error } = await sb.from('staff_signature_prefs').upsert(
    {
      staff_id: staffId,
      display_name: prefs.displayName,
      dot_color: prefs.dotColor,
      show_line: prefs.showLine,
      enabled: prefs.enabled,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'staff_id' }
  );
  if (!error) return { storage: 'staff_signature_prefs', pending: [] };
  if (!isMissingRelation(error, 'staff_signature_prefs')) {
    throwSignatureError('prefsSave', error);
  }
  const legacyRow: Record<string, unknown> = {
    staff_id: staffId,
    updated_at: new Date().toISOString(),
  };
  if (prefs.displayName !== null) legacyRow.custom_part1 = prefs.displayName;
  if (prefs.enabled !== null) legacyRow.is_active = prefs.enabled;
  const legacy = await sb.from('staff_signatures').upsert(legacyRow, { onConflict: 'staff_id' });
  if (legacy.error) throwSignatureError('prefsSave', legacy.error);
  const pending: string[] = [];
  if (prefs.dotColor !== null) pending.push('dot_color');
  if (prefs.showLine !== null) pending.push('show_line');
  return { storage: 'legacy', pending };
}

export async function loadPerms(sb: SupabaseLike, staffId: string): Promise<SignaturePerms> {
  const { data, error } = await sb
    .from('staff_signature_perms')
    .select('*')
    .eq('staff_id', staffId)
    .maybeSingle();
  if (!error && data) {
    return {
      allowCustomEdit: data.allow_custom_edit ?? true,
      canDisable: data.can_disable ?? false,
    };
  }
  if (error && !isMissingRelation(error, 'staff_signature_perms')) {
    throwSignatureError('perms', error);
  }
  const legacy = await sb
    .from('staff_signatures')
    .select('allow_custom_edit, can_disable_signature')
    .eq('staff_id', staffId)
    .maybeSingle();
  if (legacy.error || !legacy.data) return { ...DEFAULT_PERMS };
  return {
    allowCustomEdit: legacy.data.allow_custom_edit ?? true,
    canDisable: legacy.data.can_disable_signature ?? false,
  };
}

export async function savePerms(
  sb: SupabaseLike,
  staffId: string,
  perms: SignaturePerms
): Promise<{ storage: 'staff_signature_perms' | 'legacy' }> {
  const { error } = await sb.from('staff_signature_perms').upsert(
    {
      staff_id: staffId,
      allow_custom_edit: perms.allowCustomEdit,
      can_disable: perms.canDisable,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'staff_id' }
  );
  if (!error) return { storage: 'staff_signature_perms' };
  if (!isMissingRelation(error, 'staff_signature_perms')) {
    throwSignatureError('permsSave', error);
  }
  const legacy = await sb.from('staff_signatures').upsert(
    {
      staff_id: staffId,
      allow_custom_edit: perms.allowCustomEdit,
      can_disable_signature: perms.canDisable,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'staff_id' }
  );
  if (legacy.error) throwSignatureError('permsSave', legacy.error);
  return { storage: 'legacy' };
}

/**
 * تراكب صلاحيات النموذج الجديد فوق خريطة أساس (من النموذج القديم عادة)
 * — دفعة واحدة لكل الموظفين (SIG-FIX). مصدر الحقيقة للصلاحيات الفردية
 * هو staff_signature_perms (ما تكتبه صفحة السياسة وبطاقة «توقيعي» عبر
 * loadPerms/savePerms)؛ ما غاب عنه يسقط لقيمة الأساس. يستخدمه المسار
 * القديم /api/signatures حتى تعكس قائمته الصلاحيات الفعلية لا نسخة
 * الجدول القديم وحدها. غياب الجدول الجديد كلياً يعيد الأساس كما هو.
 */
export async function overlayNewPerms(
  sb: SupabaseLike,
  base: Map<string, SignaturePerms>
): Promise<Map<string, SignaturePerms>> {
  const out = new Map(base);
  const { data, error } = await sb
    .from('staff_signature_perms')
    .select('staff_id, allow_custom_edit, can_disable');
  if (error) {
    if (isMissingRelation(error, 'staff_signature_perms')) return out;
    throwSignatureError('perms', error);
  }
  for (const row of (data ?? []) as any[]) {
    out.set(String(row.staff_id), {
      allowCustomEdit: row.allow_custom_edit ?? true,
      canDisable: row.can_disable ?? false,
    });
  }
  return out;
}

/* ───────────────────────── الخط والمفتاح والسياق الكامل ───────────────────────── */

/** تحويل مرجع خط (معرف/اسم نسخة/عنوان) إلى اسمه المعروض؛ يعيد المرجع نفسه إن لم يوجد */
export async function resolveLineLabel(
  sb: SupabaseLike,
  lineRef?: string | null,
  defaultLineId?: string | null
): Promise<string | null> {
  const { data, error } = await sb.from('lines').select('id, instance_name, title_ar');
  if (error || !data || data.length === 0) return lineRef || null;
  const label = (l: any) => l.title_ar || l.instance_name;
  if (lineRef) {
    const hit = data.find(
      (l: any) => l.id === lineRef || l.instance_name === lineRef || l.title_ar === lineRef
    );
    return hit ? label(hit) : lineRef;
  }
  if (defaultLineId) {
    const hit = data.find((l: any) => l.id === defaultLineId);
    if (hit) return label(hit);
  }
  return null;
}

/**
 * مفتاح التشغيل SIGNATURE_AUTO_COMPOSE في إعدادات الشركة.
 * العمود مقترح إضافياً في HUB-102؛ قبل تطبيقه القراءة تخفق فيُعامَل كمُطفأ
 * (السلوك القديم بالكامل) — هذا هو وضع الأمان المقصود.
 *
 * علاقته بوضع التفعيل (P14 — توثيق الربط بالمفتاح القديم):
 * المفتاح ليس «وضعاً» رابعاً ولا يُرحَّل إلى وضع السياسة؛ هو مفتاح
 * إطلاق محرك التركيب الخادمي نفسه، ووضع التفعيل (off/optional/forced)
 * يعيش في signature_policy (enabled + enforcement) مستقلاً عنه:
 *   - المفتاح مُطفأ (الحالة الحية اليوم، = false) ← المحرك لا يعمل
 *     عند الإرسال إطلاقاً، فيعادل أثره عند مسار الإرسال وضعَ «off»
 *     أياً كانت السياسة المخزّنة، ويبقى الإلحاق اليدوي من المؤلّف
 *     (المسار القديم) وحده — السلوك الحي حرفياً دون أي تغيير.
 *   - المفتاح مُفعَّل ← وضع السياسة المخزّن هو الحاكم الكامل.
 * بهذا لا يتغير أي سلوك حي حتى يقلب المدير مفتاحاً بنفسه.
 */
export async function isAutoComposeEnabled(sb: SupabaseLike): Promise<boolean> {
  const { data, error } = await sb
    .from('company_settings')
    .select('signature_auto_compose')
    .limit(1)
    .maybeSingle();
  if (error || !data) return false;
  return (data as any).signature_auto_compose === true;
}

export interface ResolvedSignature {
  composed: ComposedSignature;
  policy: SignaturePolicy;
  policyStorage: LoadedPolicy['storage'];
  prefs: SignaturePrefs;
  prefsStorage: LoadedPrefs['storage'];
  perms: SignaturePerms;
  lineLabel: string | null;
  /** سبب القراءة فقط في «ملفي» إن وُجد */
  readOnlyReason: string | null;
}

/** السياق الكامل لموظف واحد: سياسة + تفضيلات + صلاحيات + تركيب جاهز */
export async function resolveSignature(
  sb: SupabaseLike,
  args: {
    staffId: string;
    staffName: string;
    roleKey?: string | null;
    lineRef?: string | null;
    defaultLineId?: string | null;
    /** P14: المحادثة مجموعة؟ تُمرَّر لبوابة المجموعات في التركيب */
    isGroup?: boolean;
  }
): Promise<ResolvedSignature> {
  const [policyLoaded, prefsLoaded, perms, lineLabel] = await Promise.all([
    loadPolicy(sb),
    loadPrefs(sb, args.staffId),
    loadPerms(sb, args.staffId),
    resolveLineLabel(sb, args.lineRef, args.defaultLineId),
  ]);
  const composed = composeSignature({
    staffName: args.staffName,
    roleKey: args.roleKey,
    lineName: lineLabel,
    isGroup: args.isGroup === true,
    policy: policyLoaded.policy,
    prefs: prefsLoaded.prefs,
    perms,
  });
  // P14: القراءة فقط بقرار policyDecision — منع السياسة العامة
  // (allowStaffEdit) أو منع الإدارة الفردي (allowCustomEdit)
  const readOnlyReason = !canStaffEditSignature(policyLoaded.policy, perms)
    ? 'منعك المدير من تعديل توقيعك — الحقول للقراءة فقط'
    : null;
  return {
    composed,
    policy: policyLoaded.policy,
    policyStorage: policyLoaded.storage,
    prefs: prefsLoaded.prefs,
    prefsStorage: prefsLoaded.storage,
    perms,
    lineLabel,
    readOnlyReason,
  };
}
