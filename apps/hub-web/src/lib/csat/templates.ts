/**
 * مكتبة قوالب رضا العملاء (CSAT-1) — القوالب الخمسة المعتمدة من المالك
 * (2026-11-23، انظر دراسة التقارير: «مكتبة قوالب التقييم» + «اعتماد
 * القوالب + خيار التعديل»). دوال نقية فقط — التخزين في hub.app_settings
 * بالمفتاح 'csat_templates' (جدول موجود في 0008، نفس نمط التحفيز)،
 * والإرسال/الالتقاط في server.ts و send.ts.
 *
 * قاعدة الدرجة الموحّدة (قرار المالك): كل خيار مرتبط بـ«حالة» (state)
 * ثابتة في الكود، والدرجة تُشتق من الحالة لا من التسمية أبداً — لذلك
 * تعديل المدير لنص الرسالة أو تسميات الأزرار لا يكسر قابلية مقارنة
 * التقارير عبر القوالب والزمن. قالب NPS (٤) لا درجة رضا له: يُخزَّن
 * ويُقرأ منفصلاً (nps_category) كما قرر المالك.
 */

export type CsatTemplateKey = 'tri_quick' | 'stars5' | 'tri_reason' | 'nps' | 'warm_close';
export type CsatTemplateKind = 'buttons' | 'list';
export type NpsCategory = 'promoter' | 'passive' | 'detractor';

export interface CsatOptionDef {
  /** معرّف الحالة الثابت — يُضمَّن في معرّف زر واتساب ويُبنى عليه التطبيع */
  state: string;
  /** التسمية الافتراضية كما اعتمدها المالك في الصور المعروضة عليه */
  defaultLabel: string;
  /** الدرجة الموحّدة 1..5 لقوالب الرضا؛ null لقالب NPS */
  score: number | null;
  /** فئة NPS لقالب ٤ فقط */
  nps: NpsCategory | null;
}

export interface CsatReasonDef {
  key: string;
  defaultLabel: string;
}

/** أسباب القالب ٣ عند اختيار «سيئة» — كما في الصورة المعتمدة */
export const CSAT_REASONS: CsatReasonDef[] = [
  { key: 'slow', defaultLabel: 'بطء الرد' },
  { key: 'insufficient', defaultLabel: 'الحل غير كافٍ' },
  { key: 'attitude', defaultLabel: 'أسلوب التعامل' },
  { key: 'other', defaultLabel: 'سبب آخر' },
];

export interface CsatTemplateDef {
  key: CsatTemplateKey;
  nameAr: string;
  kind: CsatTemplateKind;
  defaultTitle: string;
  defaultMessage: string;
  /** نص زر فتح القائمة (لقوالب القوائم فقط) */
  listButtonLabel?: string;
  options: CsatOptionDef[];
  /** القالب ٣ وحده يرسل رسالة أسباب بعد «سيئة» */
  hasReasonFollowup: boolean;
  defaultReasonMessage?: string;
  defaultReasonListButton?: string;
}

const TRI_OPTIONS: CsatOptionDef[] = [
  { state: 'excellent', defaultLabel: '😀 ممتازة', score: 5, nps: null },
  { state: 'good', defaultLabel: '🙂 جيدة', score: 3, nps: null },
  { state: 'bad', defaultLabel: '😞 سيئة', score: 1, nps: null },
];

export const CSAT_TEMPLATE_DEFS: CsatTemplateDef[] = [
  {
    key: 'tri_quick',
    nameAr: 'الثلاثي السريع',
    kind: 'buttons',
    defaultTitle: 'قيّم تجربتك معنا',
    defaultMessage:
      'شكراً لتواصلك مع TripYou. تم حلّ محادثتك وإغلاقها ✅\nكيف تقيّم جودة الخدمة التي تلقيتها؟ رأيك يساعدنا نطوّر خدمتنا.',
    options: TRI_OPTIONS,
    hasReasonFollowup: false,
  },
  {
    key: 'stars5',
    nameAr: 'النجوم الخمسة',
    kind: 'list',
    defaultTitle: 'قيّم تجربتك معنا',
    defaultMessage: 'شكراً لتواصلك مع TripYou. اضغط «قيّم الآن» واختر عدد النجوم:',
    listButtonLabel: 'قيّم الآن',
    options: [
      { state: 's5', defaultLabel: '⭐⭐⭐⭐⭐ ٥ — ممتازة', score: 5, nps: null },
      { state: 's4', defaultLabel: '⭐⭐⭐⭐ ٤ — جيدة', score: 4, nps: null },
      { state: 's3', defaultLabel: '⭐⭐⭐ ٣ — مقبولة', score: 3, nps: null },
      { state: 's2', defaultLabel: '⭐⭐ ٢ — ضعيفة', score: 2, nps: null },
      { state: 's1', defaultLabel: '⭐ ١ — سيئة', score: 1, nps: null },
    ],
    hasReasonFollowup: false,
  },
  {
    key: 'tri_reason',
    nameAr: 'ثلاثي + سبب عند «سيئة»',
    kind: 'buttons',
    defaultTitle: 'قيّم تجربتك معنا',
    defaultMessage: 'كيف تقيّم جودة الخدمة التي تلقيتها؟',
    options: TRI_OPTIONS,
    hasReasonFollowup: true,
    defaultReasonMessage: 'لاحظنا أن تجربتك لم تكن جيدة 😞\nما السبب الرئيسي؟',
    defaultReasonListButton: 'اختر السبب',
  },
  {
    key: 'nps',
    nameAr: 'هل تنصح بنا؟ (NPS)',
    kind: 'buttons',
    defaultTitle: 'سؤال أخير',
    defaultMessage: 'شكراً لثقتك بـTripYou 🙏\nبناءً على تجربتك، هل تنصح بنا لصديق يخطط لرحلة؟',
    options: [
      { state: 'promoter', defaultLabel: '😍 بالتأكيد أنصح', score: null, nps: 'promoter' },
      { state: 'passive', defaultLabel: '😐 ربما', score: null, nps: 'passive' },
      { state: 'detractor', defaultLabel: '🙁 لا أنصح', score: null, nps: 'detractor' },
    ],
    hasReasonFollowup: false,
  },
  {
    key: 'warm_close',
    nameAr: 'الختام الدافئ',
    kind: 'buttons',
    defaultTitle: 'سعدنا بخدمتك',
    defaultMessage:
      'عزيزنا العميل، تم حلّ طلبك بنجاح ونتمنى أن تكون رحلتك القادمة أجمل معنا. تقييمك الصادق يطوّر خدمتنا:',
    options: [
      { state: 'excellent', defaultLabel: '😀 تجربة رائعة', score: 5, nps: null },
      { state: 'good', defaultLabel: '🙂 تجربة جيدة', score: 3, nps: null },
      { state: 'bad', defaultLabel: '😞 لم تعجبني', score: 1, nps: null },
    ],
    hasReasonFollowup: false,
  },
];

export const CSAT_TEMPLATE_KEYS = CSAT_TEMPLATE_DEFS.map((d) => d.key) as CsatTemplateKey[];
export const DEFAULT_ACTIVE_TEMPLATE: CsatTemplateKey = 'tri_quick';

export function templateDef(key: string): CsatTemplateDef | null {
  return CSAT_TEMPLATE_DEFS.find((d) => d.key === key) || null;
}

export function optionDef(key: string, state: string): CsatOptionDef | null {
  return templateDef(key)?.options.find((o) => o.state === state) || null;
}

export function reasonDef(reasonKey: string): CsatReasonDef | null {
  return CSAT_REASONS.find((r) => r.key === reasonKey) || null;
}

/** رسالة الشكر بعد اكتمال التقييم (من الصورة المعتمدة)، ونسخة اعتذار عند تقييم سيئ */
export const CSAT_THANK_YOU =
  'شكراً جزيلاً لتقييمك 🙏 سعداء بخدمتك دائماً، ونتمنى لك رحلة سعيدة ✈️';
export const CSAT_THANK_YOU_BAD =
  'شكراً لصراحتك 🙏 نأسف أن تجربتك لم تكن كما يجب — ملاحظتك وصلت وسيتابعها فريقنا.';

// ─── التهيئة المخزّنة (تفعيل + تعديلات المدير) ───

export const CSAT_SETTINGS_KEY = 'csat_templates';

export interface CsatTemplateOverride {
  title?: string;
  message?: string;
  /** تسميات الخيارات بمفتاح الحالة */
  labels?: Record<string, string>;
  reasonMessage?: string;
  /** تسميات الأسباب بمفتاح السبب (القالب ٣) */
  reasonLabels?: Record<string, string>;
}

export interface CsatTemplatesConfig {
  active: CsatTemplateKey;
  overrides: Partial<Record<CsatTemplateKey, CsatTemplateOverride>>;
}

export const DEFAULT_CSAT_CONFIG: CsatTemplatesConfig = {
  active: DEFAULT_ACTIVE_TEMPLATE,
  overrides: {},
};

const cleanText = (v: unknown, max: number): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t ? t.slice(0, max) : undefined;
};

function normalizeOverride(key: CsatTemplateKey, raw: unknown): CsatTemplateOverride | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const def = templateDef(key);
  if (!def) return undefined;
  const r = raw as Record<string, unknown>;
  const out: CsatTemplateOverride = {};
  const title = cleanText(r.title, 60);
  if (title) out.title = title;
  const message = cleanText(r.message, 1000);
  if (message) out.message = message;
  if (r.labels && typeof r.labels === 'object' && !Array.isArray(r.labels)) {
    const labels: Record<string, string> = {};
    for (const o of def.options) {
      const v = cleanText((r.labels as Record<string, unknown>)[o.state], 24);
      if (v) labels[o.state] = v;
    }
    if (Object.keys(labels).length) out.labels = labels;
  }
  if (def.hasReasonFollowup) {
    const rm = cleanText(r.reasonMessage, 1000);
    if (rm) out.reasonMessage = rm;
    if (r.reasonLabels && typeof r.reasonLabels === 'object' && !Array.isArray(r.reasonLabels)) {
      const rl: Record<string, string> = {};
      for (const reason of CSAT_REASONS) {
        const v = cleanText((r.reasonLabels as Record<string, unknown>)[reason.key], 40);
        if (v) rl[reason.key] = v;
      }
      if (Object.keys(rl).length) out.reasonLabels = rl;
    }
  }
  return Object.keys(out).length ? out : undefined;
}

/** تطبيع قيمة مخزّنة/قادمة: أي جزء فاسد يسقط إلى الافتراضي ولا يكسر الباقي */
export function normalizeCsatConfig(raw: unknown): CsatTemplatesConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { active: DEFAULT_ACTIVE_TEMPLATE, overrides: {} };
  const r = raw as Record<string, unknown>;
  const active = CSAT_TEMPLATE_KEYS.includes(r.active as CsatTemplateKey)
    ? (r.active as CsatTemplateKey)
    : DEFAULT_ACTIVE_TEMPLATE;
  const overrides: CsatTemplatesConfig['overrides'] = {};
  if (r.overrides && typeof r.overrides === 'object' && !Array.isArray(r.overrides)) {
    for (const key of CSAT_TEMPLATE_KEYS) {
      const ov = normalizeOverride(key, (r.overrides as Record<string, unknown>)[key]);
      if (ov) overrides[key] = ov;
    }
  }
  return { active, overrides };
}

export type CsatConfigInputResult =
  | { ok: true; value: CsatTemplatesConfig }
  | { ok: false; error: string };

/** تحقق جسم الحفظ من واجهة الإعدادات (صارم في الشكل، متسامح في القيم عبر التطبيع) */
export function validateCsatConfigInput(body: unknown): CsatConfigInputResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'جسم الطلب غير صالح' };
  }
  const r = body as Record<string, unknown>;
  if ('active' in r && !CSAT_TEMPLATE_KEYS.includes(r.active as CsatTemplateKey)) {
    return { ok: false, error: 'مفتاح القالب المفعّل غير معروف' };
  }
  if ('overrides' in r && (typeof r.overrides !== 'object' || r.overrides === null || Array.isArray(r.overrides))) {
    return { ok: false, error: 'حقل التعديلات غير صالح' };
  }
  return { ok: true, value: normalizeCsatConfig(body) };
}

// ─── القالب المحلول (افتراضي + تعديلات) كما سيُرسل ويُعايَن ───

export interface ResolvedCsatOption {
  state: string;
  label: string;
  score: number | null;
  nps: NpsCategory | null;
}

export interface ResolvedCsatTemplate {
  key: CsatTemplateKey;
  nameAr: string;
  kind: CsatTemplateKind;
  title: string;
  message: string;
  listButtonLabel?: string;
  options: ResolvedCsatOption[];
  hasReasonFollowup: boolean;
  reasonMessage?: string;
  reasonListButton?: string;
  reasons: { key: string; label: string }[];
  /** لقطة JSON تُخزَّن مع كل إرسال لتوثيق ما رآه العميل حرفياً */
  snapshot: Record<string, unknown>;
}

export function resolveTemplate(config: CsatTemplatesConfig, key?: string): ResolvedCsatTemplate {
  const def = templateDef(key || config.active) || templateDef(DEFAULT_ACTIVE_TEMPLATE)!;
  const ov = config.overrides[def.key] || {};
  const options = def.options.map((o) => ({
    state: o.state,
    label: ov.labels?.[o.state] || o.defaultLabel,
    score: o.score,
    nps: o.nps,
  }));
  const reasons = def.hasReasonFollowup
    ? CSAT_REASONS.map((r) => ({ key: r.key, label: ov.reasonLabels?.[r.key] || r.defaultLabel }))
    : [];
  const resolved: ResolvedCsatTemplate = {
    key: def.key,
    nameAr: def.nameAr,
    kind: def.kind,
    title: ov.title || def.defaultTitle,
    message: ov.message || def.defaultMessage,
    listButtonLabel: def.listButtonLabel,
    options,
    hasReasonFollowup: def.hasReasonFollowup,
    reasonMessage: def.hasReasonFollowup ? ov.reasonMessage || def.defaultReasonMessage : undefined,
    reasonListButton: def.defaultReasonListButton,
    reasons,
    snapshot: {},
  };
  resolved.snapshot = {
    key: resolved.key,
    title: resolved.title,
    message: resolved.message,
    options: resolved.options.map((o) => ({ state: o.state, label: o.label })),
    ...(resolved.hasReasonFollowup
      ? { reasonMessage: resolved.reasonMessage, reasons: resolved.reasons }
      : {}),
  };
  return resolved;
}

/**
 * الدرجة الموحّدة لردّ عميل: تُشتق من (القالب + الحالة) من التعريفات
 * الثابتة في الكود — لا من التسمية المعروضة ولا من اللقطة المخزّنة.
 * هذا ما يجعل تعديل التسميات آمناً على التقارير (قرار المالك).
 */
export function normalizedScoreFor(
  templateKey: string,
  state: string
): { score: number | null; nps: NpsCategory | null } | null {
  const opt = optionDef(templateKey, state);
  if (!opt) return null;
  return { score: opt.score, nps: opt.nps };
}
