/**
 * أنواع نظام التوقيع الموحّد (HUB-102).
 *
 * النموذج الجديد (مقترح القسم 17-ب من الخطة الرئيسية، بصيغة برومبت الوكيل 2):
 *   - SignaturePolicy  — سياسة عامة واحدة (مصدر الحقيقة الوحيد عند اعتماد الجداول المقترحة).
 *   - SignaturePrefs   — تفضيلات الموظف نفسه (اسم معروض، لون نقطة، إظهار الخط، تفعيل).
 *   - SignaturePerms   — استثناءات تمنحها الإدارة فقط (سماح التعديل، سماح الإيقاف).
 *
 * القيم المشتقة (اسم الموظف الحقيقي، اسم الخط) تُحسَب وقت التركيب ولا تُخزَّن.
 */

/** إلزام التوقيع على مستوى السياسة العامة */
export type SignatureEnforcement = 'optional' | 'required' | 'by_role';

/** إلزام التوقيع لدور واحد عند enforcement = 'by_role' */
export type RoleEnforcement = 'required' | 'optional' | 'exempt';

export interface SignaturePolicy {
  /** مفتاح عام: إيقافه يلغي التوقيع عن الجميع */
  enabled: boolean;
  enforcement: SignatureEnforcement;
  /** هل يستطيع الموظف تعديل اسمه المعروض؟ */
  allowNameEdit: boolean;
  /** هل يستطيع الموظف تغيير لون النقطة؟ (عند المنع تُتجاهل الألوان المخزنة) */
  allowColorChange: boolean;
  /** القيمة الافتراضية لإظهار اسم الخط في التوقيع */
  showLineDefault: boolean;
  /** إلزام كل دور عند enforcement = 'by_role' — بمفتاح الدور (roles.key) */
  roleEnforcement: Record<string, RoleEnforcement>;
}

export interface SignaturePrefs {
  /** تجاوز الاسم المعروض؛ null = الاسم مشتق من سجل الموظف */
  displayName: string | null;
  /** لون النقطة (قيمة hex)؛ null = بلا نقطة */
  dotColor: string | null;
  /** إظهار اسم الخط؛ null = اتباع افتراضي السياسة */
  showLine: boolean | null;
  /** تفعيل الموظف لتوقيعه؛ null = اتباع السياسة (مفعّل) */
  enabled: boolean | null;
}

export interface SignaturePerms {
  /** سماح الإدارة لهذا الموظف بتعديل توقيعه (الاسم/اللون/إظهار الخط) */
  allowCustomEdit: boolean;
  /** سماح الإدارة لهذا الموظف بإيقاف توقيعه حتى عند الإلزام */
  canDisable: boolean;
}

export const DEFAULT_POLICY: SignaturePolicy = {
  enabled: true,
  enforcement: 'optional',
  allowNameEdit: true,
  allowColorChange: true,
  showLineDefault: true,
  roleEnforcement: {},
};

export const DEFAULT_PREFS: SignaturePrefs = {
  displayName: null,
  dotColor: null,
  showLine: null,
  enabled: null,
};

export const DEFAULT_PERMS: SignaturePerms = {
  allowCustomEdit: true,
  canDisable: false,
};

/** ألوان النقطة المعروضة في بطاقة «توقيعي» (لوحة التصميم v3 — ملفي والتواقيع) */
export const DOT_COLORS: { key: string; value: string; label_ar: string }[] = [
  { key: 'green', value: '#34A853', label_ar: 'أخضر' },
  { key: 'yellow', value: '#FBBC04', label_ar: 'أصفر' },
  { key: 'red', value: '#EA4335', label_ar: 'أحمر' },
  { key: 'blue', value: '#1A73E8', label_ar: 'أزرق' },
];
