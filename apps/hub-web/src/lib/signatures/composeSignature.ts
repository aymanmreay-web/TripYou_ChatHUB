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
 */
import {
  SignaturePolicy,
  SignaturePrefs,
  SignaturePerms,
  DEFAULT_POLICY,
  DEFAULT_PREFS,
  DEFAULT_PERMS,
} from './types';

export interface ComposeSignatureInput {
  /** اسم الموظف الحقيقي من سجله (يُشتق ولا يُخزَّن) */
  staffName: string;
  /** مفتاح دور الموظف (roles.key) — يلزم عند enforcement = 'by_role' */
  roleKey?: string | null;
  /** اسم الخط المعروض (title) وقت الإرسال؛ null/غير مُمرَّر = بلا جزء خط */
  lineName?: string | null;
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
  parts: SignatureParts;
  /** سبب عدم الإلحاق عند applied = false (للسجل والتشخيص) */
  reason?: 'policy_disabled' | 'exempt' | 'disabled_by_staff' | 'empty';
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

  const roleMode =
    policy.enforcement === 'by_role' && input.roleKey
      ? policy.roleEnforcement[input.roleKey]
      : undefined;

  if (roleMode === 'exempt') {
    return { applied: false, text: '', parts: emptyParts, reason: 'exempt' };
  }

  const mustApply = policy.enforcement === 'required' || roleMode === 'required';
  // الإيقاف مسموح إذا لم يكن التوقيع إلزامياً على هذا الموظف، أو منحت الإدارة استثناءً صريحاً
  const canDisable = !mustApply || perms.canDisable === true;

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

  return { applied: true, text: segments.join(SEPARATOR), parts, ...(note ? { note } : {}) };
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
  if (!tail || tail.includes('\n')) return null;

  // يجب أن ينتهي السطر بجزء «واتساب <اسم الخط>» وأن يسبقه فاصل توقيع واحد على الأقل
  const pattern = /^(?:.+?)(?:\s·\s|\s—\s)واتساب\s+\S.*$/;
  if (!pattern.test(tail)) return null;

  return { body: trimmedEnd.slice(0, boundary), signature: tail };
}
