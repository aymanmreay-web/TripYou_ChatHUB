/**
 * منطق مركز الإعدادات النقي (المرحلة 11): تعريف الأقسام وحجبها بحسب
 * الدور، وقاعدة التحكم في التحفيز. الفرض الحقيقي للصلاحيات في الخادم
 * (مسارات API)، وهذه الدوال للعرض فقط — تثبّتها اختبارات
 * tests/space-settings.
 * الأقسام الأخيرة (السلة/التدقيق) للمدير الأعلى فقط (الخطة 16-ز)،
 * والتحكم في مفاتيح «مساحتي» للمدير الأعلى فقط (الخطة 9ب).
 * قسم «رضا العملاء» (CSAT-1) ظاهر للجميع؛ تعديل القوالب وتفعيلها
 * يُفرض في الخادم بصلاحية csat.manage_templates.
 */
export type SettingsSectionKey =
  | 'general'
  | 'appearance'
  | 'lines'
  | 'inboxes'
  | 'signatures'
  | 'gamification'
  | 'csat'
  | 'quiet-hours'
  | 'trash'
  | 'audit';

export interface SettingsSectionMeta {
  key: SettingsSectionKey;
  label: string;
  superOnly?: boolean;
}

export const SETTINGS_SECTIONS_META: SettingsSectionMeta[] = [
  { key: 'general', label: 'عام' },
  { key: 'appearance', label: 'المظهر والثيمات' },
  { key: 'lines', label: 'الخطوط والإرسال' },
  { key: 'inboxes', label: 'إدارة الصناديق' },
  { key: 'signatures', label: 'التواقيع' },
  { key: 'gamification', label: 'مساحتي والتحفيز' },
  { key: 'csat', label: 'رضا العملاء' },
  { key: 'quiet-hours', label: 'ساعات الهدوء', superOnly: true },
  { key: 'trash', label: 'سلة المحذوفات', superOnly: true },
  { key: 'audit', label: 'سجل التدقيق', superOnly: true },
];

/** الأقسام الظاهرة لمستخدم بدور معيّن: الأقسام superOnly لا تظهر إلا للمدير الأعلى */
export function visibleSettingsSections(isSuper: boolean): SettingsSectionMeta[] {
  return SETTINGS_SECTIONS_META.filter((s) => !s.superOnly || isSuper);
}

/** التحكم في مفاتيح التحفيز (تشغيل/إيقاف) للمدير الأعلى فقط — الخطة 9ب */
export function canEditGamification(isSuper: boolean): boolean {
  return isSuper === true;
}
