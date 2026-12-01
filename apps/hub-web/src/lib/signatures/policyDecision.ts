/**
 * قرارات سياسة التوقيع النقية (P14 — حوكمة المدير، قرار المالك 2026-12-01).
 *
 * نقطة الحسم الوحيدة لأسئلة «ماذا تسمح السياسة؟» — دوال نقية تماماً
 * (لا قاعدة بيانات، لا شبكة) تستعملها طبقة الخدمة والمسارات والواجهة
 * معاً، فلا تتفرع القاعدة بين خادم وعميل:
 *
 *   1. وضع التفعيل: signatureModeOf / staffSignatureModeOf
 *      (off / optional / forced — وبـ by_role تُحلّ على دور الموظف).
 *   2. سماح التعديل الذاتي: canStaffEditSignature
 *      (سياسة عامة allowStaffEdit × استثناء فردي perms.allowCustomEdit).
 *   3. سماح الإيقاف الذاتي: canStaffDisableSignature
 *      (الاستثناء الفردي perms.canDisable يغلب دائماً؛ وإلا: الوضع
 *      الاختياري للموظف + سماح السياسة allowStaffOptOut).
 *
 * تطبيق التوقيع نفسه على رسالة بعينها (بما فيه بوابة المجموعات)
 * يبقى في composeSignature — هذه الوحدة تقرر الصلاحيات والأوضاع فقط.
 */
import {
  SignaturePolicy,
  SignaturePerms,
  SignatureMode,
  StaffSignatureMode,
  DEFAULT_POLICY,
  DEFAULT_PERMS,
} from './types';

/** وضع التفعيل العام من السياسة (عبارة قرار المالك) */
export function signatureModeOf(policy?: Partial<SignaturePolicy> | null): SignatureMode {
  const p: SignaturePolicy = { ...DEFAULT_POLICY, ...(policy || {}) };
  if (!p.enabled) return 'off';
  if (p.enforcement === 'required') return 'forced';
  if (p.enforcement === 'by_role') return 'by_role';
  return 'optional';
}

/** الوضع الفعّال لموظف واحد — يحلّ by_role على دوره (غير المذكور = اختياري) */
export function staffSignatureModeOf(
  policy?: Partial<SignaturePolicy> | null,
  roleKey?: string | null
): StaffSignatureMode {
  const p: SignaturePolicy = { ...DEFAULT_POLICY, ...(policy || {}) };
  if (!p.enabled) return 'off';
  if (p.enforcement === 'required') return 'forced';
  if (p.enforcement === 'by_role') {
    const roleMode = roleKey ? p.roleEnforcement[roleKey] : undefined;
    if (roleMode === 'exempt') return 'exempt';
    if (roleMode === 'required') return 'forced';
    return 'optional';
  }
  return 'optional';
}

/**
 * هل يستطيع هذا الموظف إيقاف/إخفاء توقيعه بنفسه؟
 * - استثناء الإدارة الفردي (canDisable) يسمح دائماً — حتى عند الإلزام.
 * - الوضع الإلزامي/المُطفأ/الإعفاء: لا إيقاف ذاتياً.
 * - الوضع الاختياري: بحسب سماح السياسة العامة (allowStaffOptOut).
 */
export function canStaffDisableSignature(
  policy?: Partial<SignaturePolicy> | null,
  perms?: Partial<SignaturePerms> | null,
  roleKey?: string | null
): boolean {
  const p: SignaturePolicy = { ...DEFAULT_POLICY, ...(policy || {}) };
  const pm: SignaturePerms = { ...DEFAULT_PERMS, ...(perms || {}) };
  if (pm.canDisable === true) return true;
  if (staffSignatureModeOf(p, roleKey) !== 'optional') return false;
  return p.allowStaffOptOut === true;
}

/**
 * هل يستطيع هذا الموظف تعديل توقيعه بنفسه (حفظ «ملفي»)؟
 * يلزم اجتماع سماح السياسة العامة وغياب منع الإدارة الفردي.
 * المدير/المشرف (signature.manage) لا يعنيه هذا الفحص — يعدّل للجميع.
 */
export function canStaffEditSignature(
  policy?: Partial<SignaturePolicy> | null,
  perms?: Partial<SignaturePerms> | null
): boolean {
  const p: SignaturePolicy = { ...DEFAULT_POLICY, ...(policy || {}) };
  const pm: SignaturePerms = { ...DEFAULT_PERMS, ...(perms || {}) };
  return p.allowStaffEdit === true && pm.allowCustomEdit === true;
}
