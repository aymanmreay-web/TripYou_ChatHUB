/**
 * C-1 — قوالب الحملات (دوال نقية): توسيع المتغيرات من حقول حقيقية فقط،
 * تنويع الصياغة (Spintax خفيف فوق extra_texts الحالية)، وسطر الانسحاب.
 * مكتبة الحملات هي public.message_templates؛ الردود الجاهزة نظام منفصل
 * للبشر ولا تُدمج (حكم دراسة الحملات §6).
 */

export interface TemplateVars {
  name?: string | null;
  city?: string | null;
  company?: string | null;
  staff?: string | null;
  campaign?: string | null;
}

export const NAME_FALLBACK = 'عميلنا العزيز';

/** الاسم الأول مشتق من الاسم الكامل؛ غياب الاسم = صيغة الترحيب العامة */
export function firstNameOf(name: string | null | undefined): string {
  const clean = (name || '').trim();
  if (!clean) return NAME_FALLBACK;
  return clean.split(/\s+/)[0];
}

/**
 * المتغيرات المدعومة (كلها من حقول حقيقية):
 * {name} الاسم الكامل، {first_name} الاسم الأول، {city} المدينة،
 * {company} الشركة، {staff} فريق العمل، {campaign} اسم الحملة.
 * غياب المدينة/الشركة = سلسلة فارغة مع طيّ الفراغات المزدوجة الناتجة.
 * التوافق الخلفي: نصوص v1 بـ {name}/{staff} تعمل كما كانت حرفياً.
 */
export function expandTemplate(text: string, vars: TemplateVars): string {
  const name = (vars.name || '').trim() || NAME_FALLBACK;
  let out = (text || '')
    .replace(/\{name\}/g, name)
    .replace(/\{first_name\}/g, firstNameOf(vars.name))
    .replace(/\{city\}/g, (vars.city || '').trim())
    .replace(/\{company\}/g, (vars.company || '').trim())
    .replace(/\{staff\}/g, (vars.staff || '').trim() || 'فريق TripYou')
    .replace(/\{campaign\}/g, (vars.campaign || '').trim());
  // طيّ فراغات مزدوجة خلّفها متغير فارغ (لا يمسّ أسطرًا جديدة)
  out = out.replace(/[^\S\n]{2,}/g, ' ');
  return out;
}

/** استخراج أسماء المتغيرات المعلنة في نص قالب (لعرضها في الواجهة) */
export function extractVariables(text: string): string[] {
  const found = new Set<string>();
  Array.from((text || '').matchAll(/\{([a-z_]+)\}/gi)).forEach((m) => found.add(m[1].toLowerCase()));
  return Array.from(found);
}

/**
 * صياغات الرسالة الواحدة: النص الأساسي + حتى 3 بدائل (extra_texts) =
 * 4 صياغات كحد أقصى (دراسة §6). التوزيع عشوائي لكل مستلم ويُختم حرفه
 * (A/B/C/D) عند توفر عمود variant لقياس أداء كل صياغة منفصلة.
 */
export const MAX_VARIANTS = 4;
export const VARIANT_LABELS = ['A', 'B', 'C', 'D'];

export function buildVariants(mainText: string, extraTexts: unknown): string[] {
  const extras = Array.isArray(extraTexts) ? extraTexts.filter((t) => typeof t === 'string' && t.trim()) : [];
  return [mainText, ...extras].slice(0, MAX_VARIANTS);
}

export function pickVariant(variants: string[], rng: () => number = Math.random): { index: number; label: string; text: string } {
  if (variants.length === 0) return { index: 0, label: 'A', text: '' };
  const idx = Math.min(variants.length - 1, Math.floor(rng() * variants.length));
  return { index: idx, label: VARIANT_LABELS[idx], text: variants[idx] };
}

/** سطر الانسحاب الصريح لرسائل الجمهور البارد (يُفرض من إعدادات الحماية) */
export const OPTOUT_LINE = 'للإيقاف ردّ بكلمة: إيقاف';

export function appendOptOutLine(text: string, opts: { cold: boolean; forced: boolean }): string {
  if (!opts.cold || !opts.forced) return text;
  if (text.includes('إيقاف') && text.includes('للإيقاف')) return text; // موجود أصلاً
  return `${text.trim()}\n${OPTOUT_LINE}`;
}
