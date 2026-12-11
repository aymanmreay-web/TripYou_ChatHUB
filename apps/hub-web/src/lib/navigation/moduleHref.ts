/**
 * مسارات الوحدات والأقسام (دالة نقية، تُثبَّت بالاختبارات) — الهيكلية
 * المرحلة 1.2: كل قسم في مظلة «الإدارة والإشراف» بيته /admin/<slug>
 * بمقاطع خريطة ربط اللوحة المعتمدة، وإعدادات الموظف الشخصية بيتها
 * /settings/<slug>، ووحدات مساحة الموظف تبقى على مساراتها.
 * المفاتيح القديمة (lines/signature/appearance/contacts_admin/settings
 * وأسماء أقسام المركز القديمة) تُرسم روابط إلى بيوتها الجديدة حتى لا
 * ينكسر أي رابط عميق على مستوى href؛ تحويلات 308 للمسارات القديمة
 * نفسها في lib/navigation/legacyRedirects (المرحلة 1.4).
 */

/** أقسام المظلة الخمسة عشر: مفتاح الكتالوج ← مقطع اللوحة في /admin. */
const ADMIN_SECTION_SLUGS: Record<string, string> = {
  admin_dashboard: 'dash',
  inboxes: 'inboxes',
  channels: 'channels',
  campaigns_admin: 'campadmin',
  automations: 'automations',
  labels: 'tags',
  groups_admin: 'groups',
  signatures: 'signatures',
  staff: 'staff',
  roles: 'roles',
  csat: 'csat',
  reports: 'reports',
  audit: 'audit',
  health: 'health',
  system: 'system',
};

/** إعدادات الموظف الشخصية: مفتاح الكتالوج ← مقطعها في /settings. */
const PERSONAL_SECTION_SLUGS: Record<string, string> = {
  myspace: 'space',
  myappearance: 'appearance',
  myquiet: 'quiet',
  mynotifs: 'notifications',
};

/** مفاتيح قديمة/بديلة ← بيتها الجديد (لا وحدة لها في الكتالوج بعد اليوم). */
const LEGACY_KEY_HOMES: Record<string, string> = {
  // وحدات حُذفت من الكتالوج في توحيد المرحلة 1.1
  settings: '/admin',
  contacts_admin: '/module/contacts',
  // مفاتيح WP-IA-1 القديمة
  lines: '/admin/channels',
  signature: '/admin/signatures',
  appearance: '/settings/appearance',
  // أسماء أقسام مركز الإعدادات القديمة
  general: '/admin/system',
  'quiet-hours': '/admin/system?branch=quiet',
  trash: '/admin/system?branch=trash',
  gamification: '/settings/space',
  // معرّفات أقسام اللوحة نفسها كبدائل لمفاتيح الكتالوج
  dash: '/admin/dash',
  campadmin: '/admin/campadmin',
  tags: '/admin/tags',
  groups: '/admin/groups',
};

export function moduleHref(moduleKey: string): string {
  if (moduleKey === 'inbox') return '/inbox';
  if (moduleKey === 'profile') return '/profile';
  const adminSlug = ADMIN_SECTION_SLUGS[moduleKey];
  if (adminSlug) return `/admin/${adminSlug}`;
  const personalSlug = PERSONAL_SECTION_SLUGS[moduleKey];
  if (personalSlug) return `/settings/${personalSlug}`;
  const legacyHome = LEGACY_KEY_HOMES[moduleKey];
  if (legacyHome) return legacyHome;
  return `/module/${moduleKey}`;
}

/** هل المسار داخل مظلة الإدارة والإشراف (/admin وكل أقسامها)؟ */
export function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

/**
 * هل المسار داخل إعدادات الموظف الشخصية (/settings وأقسامها)؟
 * لم يعد /settings مركز إعدادات المنصة: بيته الجديد إعدادات الموظف
 * وحده، وأقسام الإدارة انتقلت إلى /admin/*.
 */
export function isSettingsPath(pathname: string): boolean {
  return pathname === '/settings' || pathname.startsWith('/settings/');
}
