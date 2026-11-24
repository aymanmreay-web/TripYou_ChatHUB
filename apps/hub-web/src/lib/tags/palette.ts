/**
 * عائلات ألوان التصنيفات (TAGS-V3 — اعتماد المالك 2026-11-24):
 * 11 عائلة × 8 درجات متدرجة. المصدر الوحيد لألوان التصنيفات في الواجهة،
 * ومرآة قيم hub.hub_tags.color بعد إعادة التلوين الافتراضية: لون كل وسم =
 * درجة عائلته بحسب ترتيبه داخل تصنيفه (sort_order ثم الاسم)، دورياً كل 8.
 */

export interface TagColorFamily {
  key: string;
  name_ar: string;
  /** اللون الأساسي للعائلة (نقطة التصنيف وشريطه) */
  base: string;
  /** 8 درجات من الفاتح إلى العميق */
  shades: string[];
}

export const TAG_COLOR_FAMILIES: TagColorFamily[] = [
  { key: 'req_type', name_ar: 'نوع الطلب', base: '#3b82f6', shades: ['#bfdbfe', '#93c5fd', '#60a5fa', '#3b82f6', '#2563eb', '#1d4ed8', '#1e40af', '#1e3a8a'] },
  { key: 'booking_stage', name_ar: 'مرحلة الحجز', base: '#14b8a6', shades: ['#99f6e4', '#5eead4', '#2dd4bf', '#14b8a6', '#0d9488', '#0f766e', '#115e59', '#134e4a'] },
  { key: 'payment', name_ar: 'الدفع', base: '#22c55e', shades: ['#bbf7d0', '#86efac', '#4ade80', '#22c55e', '#16a34a', '#15803d', '#166534', '#14532d'] },
  { key: 'follow_up', name_ar: 'المتابعة', base: '#f59e0b', shades: ['#fde68a', '#fcd34d', '#fbbf24', '#f59e0b', '#d97706', '#b45309', '#92400e', '#78350f'] },
  { key: 'outcome', name_ar: 'النتيجة', base: '#8b5cf6', shades: ['#ddd6fe', '#c4b5fd', '#a78bfa', '#8b5cf6', '#7c3aed', '#6d28d9', '#5b21b6', '#4c1d95'] },
  { key: 'client_type', name_ar: 'نوع العميل', base: '#ec4899', shades: ['#fbcfe8', '#f9a8d4', '#f472b6', '#ec4899', '#db2777', '#be185d', '#9d174d', '#831843'] },
  { key: 'request_nature', name_ar: 'طبيعة الطلب', base: '#6366f1', shades: ['#c7d2fe', '#a5b4fc', '#818cf8', '#6366f1', '#4f46e5', '#4338ca', '#3730a3', '#312e81'] },
  { key: 'marketing', name_ar: 'تسويق وحملات', base: '#f97316', shades: ['#fed7aa', '#fdba74', '#fb923c', '#f97316', '#ea580c', '#c2410c', '#9a3412', '#7c2d12'] },
  { key: 'general', name_ar: 'عام', base: '#64748b', shades: ['#e2e8f0', '#cbd5e1', '#94a3b8', '#7c93ad', '#64748b', '#55677f', '#475569', '#334155'] },
  { key: 'geo', name_ar: 'النطاق الجغرافي', base: '#bd8433', shades: ['#ead9b0', '#dec084', '#cfa14f', '#bd8433', '#a66a24', '#8a5518', '#6f4310', '#54330b'] },
  { key: 'staff_clients', name_ar: 'عملاء الموظفين', base: '#ef4444', shades: ['#fecaca', '#fca5a5', '#f87171', '#ef4444', '#dc2626', '#e11d48', '#be123c', '#9f1239'] },
];

const byKey = new Map(TAG_COLOR_FAMILIES.map((f) => [f.key, f]));

/** لون عائلة التصنيف — يعود للون «عام» عند غياب التصنيف */
export function familyBaseColor(categoryKey?: string | null): string {
  return (categoryKey && byKey.get(categoryKey)?.base) || byKey.get('general')!.base;
}

/** درجة الوسم داخل عائلته بحسب ترتيبه (0-based) — دورية كل 8 درجات */
export function familyShade(categoryKey: string | null | undefined, indexInCategory: number): string {
  const fam = (categoryKey && byKey.get(categoryKey)) || byKey.get('general')!;
  const i = ((indexInCategory % fam.shades.length) + fam.shades.length) % fam.shades.length;
  return fam.shades[i];
}

export function tagColorFamily(categoryKey?: string | null): TagColorFamily {
  return (categoryKey && byKey.get(categoryKey)) || byKey.get('general')!;
}
