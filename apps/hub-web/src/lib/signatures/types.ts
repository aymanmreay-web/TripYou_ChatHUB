/**
 * أنواع نظام التوقيع الموحّد (HUB-102).
 *
 * النموذج الجديد (مقترح القسم 17-ب من الخطة الرئيسية، بصيغة برومبت الوكيل 2):
 *   - SignaturePolicy  — سياسة عامة واحدة (مصدر الحقيقة الوحيد عند اعتماد الجداول المقترحة).
 *   - SignaturePrefs   — تفضيلات الموظف نفسه (اسم معروض، لون نقطة، إظهار الخط، تفعيل).
 *   - SignaturePerms   — استثناءات تمنحها الإدارة فقط (سماح التعديل، سماح الإيقاف).
 *
 * القيم المشتقة (اسم الموظف الحقيقي، اسم الخط) تُحسَب وقت التركيب ولا تُخزَّن.
 *
 * P14 (قرار المالك 2026-12-01): حوكمة التوقيع للمدير — وضع التفعيل
 * (إيقاف/اختياري/إلزامي)، سماح التعديل الذاتي، سماح الإيقاف الذاتي،
 * وشمول المجموعات خياراً له (افتراضياً مُطفأ). الحقول الثلاثة الأخيرة
 * في SignaturePolicy، وقراراتها النقية في policyDecision.ts، وإنفاذها
 * خادمي في طبقة الخدمة والمسارات — لا في الواجهة وحدها.
 */

/** إلزام التوقيع على مستوى السياسة العامة */
export type SignatureEnforcement = 'optional' | 'required' | 'by_role';

/**
 * أسلوب مظهر التوقيع (قرار المالك 2026-12-01 21:57 — لوحة v4):
 *   plain    = سطر عادي كما هو اليوم.
 *   box      = داخل مربع (يُرسَل كنص عادي؛ المربع يُرسم في عرض المنصة).
 *   greenBox = في مربع أخضر (كذلك: تلوين العرض في المنصة).
 *   mono     = مونوسبيس — يُغلَّف النص المُرسَل بثلاث علامات ``` كما في واتساب.
 */
export type SignatureStyle = 'plain' | 'box' | 'greenBox' | 'mono';

/** خطوط قائمة خط التوقيع المعتمدة (الخيار الأول = خط التطبيق الافتراضي) */
export const SIGNATURE_FONTS: { value: string; label_ar: string }[] = [
  { value: '', label_ar: 'الافتراضي (خط التطبيق)' },
  { value: 'Courier New', label_ar: 'ثابت العرض — Courier New' },
  { value: 'Tajawal', label_ar: 'Tajawal' },
  { value: 'Cairo', label_ar: 'Cairo' },
  { value: 'Almarai', label_ar: 'Almarai' },
  { value: 'IBM Plex Sans Arabic', label_ar: 'IBM Plex Sans Arabic' },
  { value: 'Noto Kufi Arabic', label_ar: 'Noto Kufi Arabic' },
  { value: 'Readex Pro', label_ar: 'Readex Pro' },
  { value: 'Alexandria', label_ar: 'Alexandria' },
  { value: 'Zain', label_ar: 'Zain' },
];

/** إلزام التوقيع لدور واحد عند enforcement = 'by_role' — بمفتاح الدور (roles.key) */
export type RoleEnforcement = 'required' | 'optional' | 'exempt';

/**
 * وضع التفعيل بعبارة قرار المالك (P14): الحوكمة للمدير.
 *   off      = السياسة مطفأة (enabled=false) — لا توقيع لأحد.
 *   optional = مفعّلة اختيارية — الموظف يستطيع إيقاف توقيعه (إن سمحت السياسة).
 *   forced   = مفعّلة إلزامية للجميع (enforcement='required') — لا إيقاف ذاتي.
 *   by_role  = مفعّلة بإلزام لكل دور على حدة (enforcement='by_role').
 */
export type SignatureMode = 'off' | 'optional' | 'forced' | 'by_role';

/** الوضع الفعّال لموظف واحد بعد حلّ by_role على دوره */
export type StaffSignatureMode = 'off' | 'optional' | 'forced' | 'exempt';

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
  /**
   * P14: هل يُلحق التوقيع في محادثات المجموعات؟ خيار المدير — الافتراضي
   * false فيبقى حظر P1 («لا توقيع في المجموعات») هو السلوك القائم حتى
   * يفعّله المدير صراحة من الإعدادات.
   */
  inGroups: boolean;
  /**
   * P14: هل يستطيع الموظف تعديل توقيعه بنفسه (من «ملفي»)؟ عند المنع
   * يُرفض الحفظ خادمياً (403) وتبقى الحقول للقراءة فقط؛ المدير/المشرف
   * يعدّل للجميع دائماً. يُجمَع مع الاستثناء الفردي perms.allowCustomEdit.
   */
  allowStaffEdit: boolean;
  /**
   * P14: هل يستطيع الموظف إيقاف/إخفاء توقيعه بنفسه؟ ذو معنى في الوضع
   * الاختياري: عند المنع يُتجاهل طلب الإيقاف ويبقى التوقيع مطبقاً.
   * في الوضع الإلزامي الإيقاف ممنوع أصلاً إلا باستثناء perms.canDisable.
   */
  allowStaffOptOut: boolean;
  /**
   * مظهر التوقيع (قرار المالك 2026-12-01 21:57): خط فاصل أفقي فوق
   * التوقيع في النص المُرسَل. الافتراضي false — نص اليوم حرفياً.
   */
  sigSeparator: boolean;
  /** مظهر التوقيع: أسلوب العرض/الإرسال (انظر SignatureStyle) */
  sigStyle: SignatureStyle;
  /** مظهر التوقيع: عريض — يُغلَّف سطر التوقيع المُرسَل بـ *…* (تنسيق واتساب) */
  sigBold: boolean;
  /** مظهر التوقيع: مائل — يُغلَّف سطر التوقيع المُرسَل بـ _…_ (تنسيق واتساب) */
  sigItalic: boolean;
  /**
   * مظهر التوقيع: خط العرض داخل المنصة فقط ('' = خط التطبيق) —
   * واتساب يفرض خطه عند العميل فلا يخرج هذا الخيار في النص المُرسَل.
   */
  sigFont: string;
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
  // P14 أصلها: المجموعات بلا توقيع افتراضياً (حظر P1). قرار المالك
  // 2026-12-01 19:15 قلب الافتراضي عند التسليم إلى مُفعَّل — يبقى
  // التحكم الكامل من زر «التوقيع في المجموعات» في لوحة الإعدادات.
  // التعديل الذاتي والإيقاف الذاتي مسموحان كما كانا قبل الحزمة.
  inGroups: true,
  allowStaffEdit: true,
  allowStaffOptOut: true,
  // مظهر التوقيع (2026-12-01 21:57): كل شيء مطفأ/عادي افتراضياً —
  // التوقيع المُرسَل يبقى حرفياً كما هو اليوم حتى يضبط المدير خياراً.
  sigSeparator: false,
  sigStyle: 'plain',
  sigBold: false,
  sigItalic: false,
  sigFont: '',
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
