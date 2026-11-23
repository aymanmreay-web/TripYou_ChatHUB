/**
 * مسارات الوحدات في القائمة الجانبية (دالة نقية، مستخرجة من Sidebar في
 * المرحلة 10/11 حتى تُثبَّت بالاختبارات). حالة خاصة: وحدة «الإعدادات»
 * تشير إلى مركز الإعدادات الموحّد /settings (المرحلة 11) بدل الصفحة
 * القديمة /module/settings التي صارت إعادة توجيه.
 */
export function moduleHref(moduleKey: string): string {
  if (moduleKey === 'inbox') return '/inbox';
  if (moduleKey === 'favorites') return '/module/favorites';
  if (moduleKey === 'profile') return '/profile';
  if (moduleKey === 'admin_dashboard') return '/admin_dashboard';
  if (moduleKey === 'appearance') return '/admin_appearance';
  if (moduleKey === 'contacts_admin') return '/module/contacts';
  if (moduleKey === 'settings') return '/settings';
  return `/module/${moduleKey}`;
}

/** هل المسار الحالي داخل مركز الإعدادات أو صفحته القديمة (لتبويب الإدارة في القائمة)؟ */
export function isSettingsPath(pathname: string): boolean {
  return pathname === '/settings' || pathname.startsWith('/settings/') || pathname.startsWith('/module/settings');
}
