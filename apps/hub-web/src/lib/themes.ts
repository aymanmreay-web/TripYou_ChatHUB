/**
 * مفاتيح الثيمات السبعة بأسماء فئات globals.css الحقيقية (مصدر الحقيقة).
 * إصلاح المنسق في المرحلة 2: كان AppContext/layout يصدّران theme-violet
 * وtheme-ocean بينما globals.css يعرّف theme-purple وtheme-blue، فكان
 * الثيمان لا يطبّقان أي كتلة CSS. الآن تُصدَر أسماء globals.css نفسها،
 * والقيم المخزّنة القديمة (violet/ocean وحتى purple/blue قبل v1) تُرحَّل.
 */
export const THEME_KEYS = [
  'theme-google',
  'theme-purple',
  'theme-blue',
  'theme-emerald',
  'theme-sunset',
  'theme-graphite',
  'theme-glow',
] as const;

export type AppTheme = (typeof THEME_KEYS)[number];

/** أمر المالك 2026-11-27 (مطابقة الجوال): الافتراضي لحالة جديدة/أول
    تشغيل = الثيم الرئيسي في التصميم المعتمد (Purple) مع الوضع الفاتح.
    القيم المخزّنة لدى المستخدمين الحاليين لا تتغيّر (تُقرأ أولاً). */
export const DEFAULT_THEME: AppTheme = 'theme-purple';

/** أسماء قديمة مخزّنة في localStorage لدى المستخدمين الحاليين → الاسم الحقيقي في globals.css. */
export const LEGACY_THEME_MAP: Record<string, AppTheme> = {
  'theme-violet': 'theme-purple',
  'theme-ocean': 'theme-blue',
};

/** يرحّل أي قيمة مخزّنة إلى مفتاح ثيم صالح بأسماء globals.css، وغير المعروف يرجع للافتراضي. */
export function migrateThemeKey(saved: string | null | undefined): AppTheme {
  if (!saved) return DEFAULT_THEME;
  if (saved in LEGACY_THEME_MAP) return LEGACY_THEME_MAP[saved];
  return (THEME_KEYS as readonly string[]).includes(saved) ? (saved as AppTheme) : DEFAULT_THEME;
}
