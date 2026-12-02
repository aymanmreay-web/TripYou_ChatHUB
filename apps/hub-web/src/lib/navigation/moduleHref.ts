/**
 * مسارات الوحدات في القائمة الجانبية (دالة نقية، مستخرجة من Sidebar في
 * المرحلة 10/11 حتى تُثبَّت بالاختبارات). حالة خاصة: وحدة «الإعدادات»
 * تشير إلى مركز الإعدادات الموحّد /settings (المرحلة 11) بدل الصفحة
 * القديمة /module/settings التي صارت إعادة توجيه.
 * WP-IA-1: وحدات المظهر والخطوط والتواقيع لم تعد في القائمة الخارجية
 * أصلاً (حُذفت من RAW_MODULES)، لكن مفاتيحها — إن وصلت من أي رابط قديم —
 * تُرسم الآن روابط عميقة إلى أقسام مركز الإعدادات نفسه بدل صفحاتها
 * المتقاعدة التي صارت تحويلات.
 */
export function moduleHref(moduleKey: string): string {
  if (moduleKey === 'inbox') return '/inbox';
  if (moduleKey === 'favorites') return '/module/favorites';
  if (moduleKey === 'profile') return '/profile';
  if (moduleKey === 'admin_dashboard') return '/admin_dashboard';
  if (moduleKey === 'inboxes') return '/settings?section=inboxes';
  if (moduleKey === 'appearance') return '/settings?section=appearance';
  if (moduleKey === 'lines') return '/settings?section=lines';
  if (moduleKey === 'signature') return '/settings?section=signatures';
  if (moduleKey === 'contacts_admin') return '/module/contacts';
  if (moduleKey === 'settings') return '/settings';
  return `/module/${moduleKey}`;
}

/** هل المسار الحالي داخل مركز الإعدادات أو صفحته القديمة (لتبويب الإدارة في القائمة)؟ */
export function isSettingsPath(pathname: string): boolean {
  return pathname === '/settings' || pathname.startsWith('/settings/') || pathname.startsWith('/module/settings');
}
