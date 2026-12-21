/**
 * composeSignature — الدالة النقية الوحيدة لتركيب التوقيع (HUB-102، القسم 17-ب).
 *
 * تُستخدَم كما هي في الخادم (مسار الإرسال عند signature_mode:'auto') وفي الواجهة
 * (المعاينة الحية في «ملفي» وفي سياسة المدير)، فتستحيل اختلاف المعاينة عن المُرسَل.
 *
 * الشكل المعتمد (قرار المستخدم في برومبت الوكيل 2 — أحدث من نموذج الأجزاء الثلاثة في 17-أ):
 *   «الاسم · نقطة اللون · واتساب اسم-الخط»
 * مثال: سارة العمري · ● · واتساب Sales-1
 *
 * الدالة نقية تماماً: لا قاعدة بيانات، لا شبكة، لا حالة جانبية.
 *
 * P14: بوابة المجموعات (isGroup × policy.inGroups — افتراضياً مُطفأة)
 * وقرار الإيقاف الذاتي عبر policyDecision.canStaffDisableSignature
 * (allowStaffOptOut) — حوكمة المدير بإنفاذ خادمي عبر هذه الدالة نفسها.
 */
import {
  SignaturePolicy,
  SignaturePrefs,
  SignaturePerms,
  DEFAULT_POLICY,
  DEFAULT_PREFS,
  DEFAULT_PERMS,
} from './types';
import { canStaffDisableSignature } from './policyDecision';
import {
  appearanceFromPolicy,
  isSeparatorLine,
  stripSignatureMarkup,
  styleSignatureText,
} from './appearance';

export interface ComposeSignatureInput {
  /** اسم الموظف الحقيقي من سجله (يُشتق ولا يُخزَّن) */
  staffName: string;
  /** مفتاح دور الموظف (roles.key) — يلزم عند enforcement = 'by_role' */
  roleKey?: string | null;
  /** اسم الخط المعروض (title) وقت الإرسال؛ null/غير مُمرَّر = بلا جزء خط */
  lineName?: string | null;
  /**
   * P14: المحادثة مجموعة؟ التوقيع فيها بقرار سياسة المدير
   * (policy.inGroups — افتراضياً مُطفأ فيبقى حظر P1 قائماً).
   */
  isGroup?: boolean;
  policy?: Partial<SignaturePolicy>;
  prefs?: Partial<SignaturePrefs>;
  perms?: Partial<SignaturePerms>;
}

export interface SignatureParts {
  name: string;
  dotColor: string | null;
  lineLabel: string | null;
}

export interface ComposedSignature {
  /** هل يُلحق التوقيع فعلياً بهذه الرسالة؟ */
  applied: boolean;
  /** سطر التوقيع النهائي ('' عند applied = false) */
  text: string;
  /**
   * شريحة التوقيع كما تُرسَل فعلياً بعد مظهر المدير (فاصل/عريض/مائل/
   * مونوسبيس — قرار المالك 2026-12-01 21:57). بلا أي خيار مظهر تساوي
   * text حرفياً. مسارات الإرسال تلحق هذه الشريحة بالنص وتخزّنها.
   */
  styledText?: string;
  parts: SignatureParts;
  /** سبب عدم الإلحاق عند applied = false (للسجل والتشخيص) */
  reason?: 'policy_disabled' | 'group' | 'exempt' | 'disabled_by_staff' | 'empty';
  /** ملاحظة: طلب الموظف الإيقاف لكن الإلزام منعه (يبقى applied = true) */
  note?: 'disable_not_permitted';
}

const SEPARATOR = ' · ';
const DOT_CHAR = '●';

export function composeSignature(input: ComposeSignatureInput): ComposedSignature {
  const policy: SignaturePolicy = { ...DEFAULT_POLICY, ...(input.policy || {}) };
  const prefs: SignaturePrefs = { ...DEFAULT_PREFS, ...(input.prefs || {}) };
  const perms: SignaturePerms = { ...DEFAULT_PERMS, ...(input.perms || {}) };

  const emptyParts: SignatureParts = { name: '', dotColor: null, lineLabel: null };

  if (!policy.enabled) {
    return { applied: false, text: '', parts: emptyParts, reason: 'policy_disabled' };
  }

  // P14: بوابة المجموعات — خيار المدير (inGroups)، افتراضياً مُطفأ
  // فيبقى حظر P1 («لا توقيع في المجموعات أبداً») هو السلوك القائم
  // حتى يفعّله المدير صراحة من إعدادات سياسة التواقيع.
  if (input.isGroup === true && !policy.inGroups) {
    return { applied: false, text: '', parts: emptyParts, reason: 'group' };
  }

  const roleMode =
    policy.enforcement === 'by_role' && input.roleKey
      ? policy.roleEnforcement[input.roleKey]
      : undefined;

  if (roleMode === 'exempt') {
    return { applied: false, text: '', parts: emptyParts, reason: 'exempt' };
  }

  // الإيقاف الذاتي بقرار policyDecision الموحّد (P14): استثناء الإدارة
  // الفردي، أو وضع اختياري لهذا الموظف مع سماح السياسة العامة بالإيقاف
  // الذاتي (allowStaffOptOut). بالافتراضات الحالية يعادل هذا حرفياً
  // القاعدة السابقة: «غير إلزامي عليه، أو استثناء صريح من الإدارة».
  const canDisable = canStaffDisableSignature(policy, perms, input.roleKey);

  let note: ComposedSignature['note'];
  if (prefs.enabled === false) {
    if (canDisable) {
      return { applied: false, text: '', parts: emptyParts, reason: 'disabled_by_staff' };
    }
    note = 'disable_not_permitted';
  }

  const name = (prefs.displayName?.trim() || input.staffName?.trim() || '');
  const dotColor = policy.allowColorChange ? prefs.dotColor : null;
  const showLine = prefs.showLine ?? policy.showLineDefault;
  const lineLabel = showLine && input.lineName?.trim() ? `واتساب ${input.lineName.trim()}` : null;

  const parts: SignatureParts = { name, dotColor, lineLabel };
  const segments: string[] = [];
  if (name) segments.push(name);
  if (dotColor) segments.push(DOT_CHAR);
  if (lineLabel) segments.push(lineLabel);

  if (segments.length === 0) {
    return { applied: false, text: '', parts, reason: 'empty' };
  }

  const plainText = segments.join(SEPARATOR);
  return {
    applied: true,
    text: plainText,
    styledText: styleSignatureText(plainText, appearanceFromPolicy(policy)),
    parts,
    ...(note ? { note } : {}),
  };
}

/**
 * extractSignatureFromBody — دالة عرض احتياطية للرسائل القديمة (القسم 17-د).
 *
 * الرسائل المخزَّنة قبل الإصلاح تحمل توقيعها ملصوقاً في ذيل body بعد سطر فارغ
 * (fullMessage = نص + '\n\n' + توقيع) وحقل signature فارغ. هذه الدالة تفصل
 * التوقيع عن النص لغرض العرض فقط — لا تُعدّل أي سجل مخزَّن.
 *
 * متحفظة عمداً: لا تستخرج إلا إذا انتهت الرسالة بسطر واحد يطابق شكل التوقيع
 * المعتمد (أجزاء يفصلها ' · ' أو ' — ' وتنتهي بـ«واتساب <خط>»). عند أي شك
 * تعيد null ويُعرَض النص كما هو.
 */
export function extractSignatureFromBody(
  body: string | null | undefined
): { body: string; signature: string } | null {
  if (!body) return null;
  const trimmedEnd = body.replace(/\s+$/, '');
  const boundary = trimmedEnd.lastIndexOf('\n\n');
  if (boundary < 0) return null;

  const tail = trimmedEnd.slice(boundary + 2).trim();
  if (!tail) return null;

  // مظهر التوقيع (2026-12-01): الذيل قد يكون سطرين — فاصل أفقي ثم سطر
  // التوقيع المغلَّف بتنسيق واتساب (``` أو * أو _). الفحص يكون على
  // السطر الخام بعد فك التغليف، والمُعاد هو الذيل كما هو (الفك عند العرض).
  const tailLines = tail
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (tailLines.length > 2) return null;
  if (tailLines.length === 2 && !isSeparatorLine(tailLines[0])) return null;

  // يجب أن ينتهي السطر بجزء «واتساب <اسم الخط>» وأن يسبقه فاصل توقيع واحد على الأقل
  const pattern = /^(?:.+?)(?:\s·\s|\s—\s)واتساب\s+\S.*$/;
  if (!pattern.test(stripSignatureMarkup(tail))) return null;

  return { body: trimmedEnd.slice(0, boundary), signature: tail };
}
