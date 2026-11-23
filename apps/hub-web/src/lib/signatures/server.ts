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

type SupabaseLike = ReturnType<typeof getSupabaseAdmin>;

/** هل الخطأ سببه غياب جدول/عمود لم يُرحَّل بعد؟ */
export function isMissingRelation(error: any, name?: string): boolean {
  const msg = String(error?.message || error || '');
  if (name && !msg.includes(name)) return false;
  return /does not exist|schema cache|Could not find/i.test(msg);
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
      },
    };
  }
  if (error && !isMissingRelation(error, 'signature_policy')) {
    throw new Error(`تعذر قراءة سياسة التوقيع: ${error.message}`);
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
  const row = {
    scope: 'system',
    enabled: policy.enabled,
    enforcement: policy.enforcement,
    allow_name_edit: policy.allowNameEdit,
    allow_color_change: policy.allowColorChange,
    show_line_default: policy.showLineDefault,
    role_enforcement: policy.roleEnforcement,
    updated_at: new Date().toISOString(),
  };
  const { error } = await sb.from('signature_policy').upsert(row, { onConflict: 'scope' });
  if (!error) return { storage: 'signature_policy', pending: [] };
  if (!isMissingRelation(error, 'signature_policy')) {
    throw new Error(`تعذر حفظ سياسة التوقيع: ${error.message}`);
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
  if (legacy.error) throw new Error(`تعذر حفظ سياسة التوقيع: ${legacy.error.message}`);
  const pending = policy.enforcement === 'by_role' ? ['role_enforcement'] : [];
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
    throw new Error(`تعذر قراءة تفضيلات التوقيع: ${error.message}`);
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
    throw new Error(`تعذر حفظ تفضيلات التوقيع: ${error.message}`);
  }
  const legacyRow: Record<string, unknown> = {
    staff_id: staffId,
    updated_at: new Date().toISOString(),
  };
  if (prefs.displayName !== null) legacyRow.custom_part1 = prefs.displayName;
  if (prefs.enabled !== null) legacyRow.is_active = prefs.enabled;
  const legacy = await sb.from('staff_signatures').upsert(legacyRow, { onConflict: 'staff_id' });
  if (legacy.error) throw new Error(`تعذر حفظ تفضيلات التوقيع: ${legacy.error.message}`);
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
    throw new Error(`تعذر قراءة صلاحيات التوقيع: ${error.message}`);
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
    throw new Error(`تعذر حفظ صلاحيات التوقيع: ${error.message}`);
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
  if (legacy.error) throw new Error(`تعذر حفظ صلاحيات التوقيع: ${legacy.error.message}`);
  return { storage: 'legacy' };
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
  args: { staffId: string; staffName: string; roleKey?: string | null; lineRef?: string | null; defaultLineId?: string | null }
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
    policy: policyLoaded.policy,
    prefs: prefsLoaded.prefs,
    perms,
  });
  const readOnlyReason = !perms.allowCustomEdit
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
