/**
 * تحويلات المسارات القديمة الدائمة (الهيكلية، المرحلة 1.4) — منطق
 * نقي مثبَّت بالاختبارات (tests/redirects)، يستهلكه middleware
 * فيعيد 308 قبل أي عرض، فلا ينكسر أي رابط عميق محفوظ عند الفريق.
 *
 * لماذا middleware لا next.config: التحويل معتمد على قيمة معامل
 * الاستعلام (?section= لكل قسم قديم بيت مختلف) وعلى دمج المعاملات
 * المحفوظة (tab/inbox/itab للصناديق وغيرها) مع معاملات الهدف
 * (branch=quiet/trash) — قواعد next.config لا ترسم قيمة معامل إلى
 * وجهات مختلفة ولا تدمج المعاملات بهذه الدقة.
 *
 * البيوت من خريطة ربط اللوحة المعتمدة (lwh-l-dr-wl-shrf) كما
 * نُفذت في 1.2/1.3: أقسام المظلة /admin/*، وشخصي الموظف /settings/*.
 * ملاحظة لوحة: نص التحويلات في اللوحة يرسل /admin_appearance إلى
 * /admin/system، لكن خريطة الربط نفسها (myappearance) وتنفيذ 1.3
 * يجعلان المظهر الشخصي في /settings/appearance — اعتُمد بيت
 * خريطة الربط (الفرع الإداري للمظهر قائم أيضاً في
 * /admin/system?branch=appearance).
 */

/** أقسام مركز الإعدادات القديم (?section=) ← بيوتها في الهيكلية. */
export const LEGACY_SECTION_HOMES: Record<string, string> = {
  general: '/admin/system',
  appearance: '/settings/appearance',
  lines: '/admin/channels',
  inboxes: '/admin/inboxes',
  signatures: '/admin/signatures',
  gamification: '/settings/space',
  csat: '/admin/csat',
  'quiet-hours': '/admin/system?branch=quiet',
  trash: '/admin/system?branch=trash',
  audit: '/admin/audit',
};

/** مسارات الوحدات الإدارية القديمة /module/<key> ← بيوتها الجديدة. */
export const LEGACY_MODULE_HOMES: Record<string, string> = {
  inboxes: '/admin/inboxes',
  labels: '/admin/tags',
  groups_admin: '/admin/groups',
  staff: '/admin/staff',
  roles: '/admin/roles',
  channels: '/admin/channels',
  reports: '/admin/reports',
  audit: '/admin/audit',
  health: '/admin/health',
  campaigns_admin: '/admin/campadmin',
  // جهات الاتصال بيتها الواحد مساحة الموظف (حُذفت وحدة إدارتها في 1.1)
  contacts_admin: '/module/contacts',
  lines: '/admin/channels',
  signature: '/admin/signatures',
  appearance: '/settings/appearance',
  // وحدة «الإعدادات» حُذفت من الكتالوج: بيتها مظلة الإدارة والإشراف
  settings: '/admin',
};

/** مسارات قديمة خارج /module ← بيوتها الجديدة. */
export const LEGACY_PATH_HOMES: Record<string, string> = {
  '/admin_dashboard': '/admin/dash',
  '/admin_appearance': '/settings/appearance',
};

/**
 * دمج معاملات الرابط القديم في الهدف: كل معامل محفوظ كما هو
 * (tab/inbox/itab وأي معامل ذي معنى) عدا المستهلَك section،
 * ومعاملات الهدف نفسه (branch) تغلب أي قيمة واردة بنفس الاسم.
 */
function mergeParams(target: string, incoming: URLSearchParams): string {
  const [path, targetQuery] = target.split('?');
  const merged = new URLSearchParams();
  incoming.forEach((value, key) => {
    if (key !== 'section') merged.append(key, value);
  });
  if (targetQuery) {
    new URLSearchParams(targetQuery).forEach((value, key) => {
      merged.set(key, value);
    });
  }
  const qs = merged.toString();
  return qs ? `${path}?${qs}` : path;
}

/**
 * حسم تحويل مسار قديم: يعيد الهدف الكامل (مسار + معاملات مدمجة)
 * أو null إن لم يكن المسار قديماً. مسارات مساحة الموظف
 * (/module/contacts وtasks وcampaigns وnotifications…) لا تُحوَّل
 * أبداً، و/settings العاري بلا section يبقى بيت إعدادات الموظف
 * الشخصية (الدور لا يُعرف في middleware — الجلسة كوكي فقط والدور
 * في قاعدة البيانات — فبيت المظلة حسب الدور يحسمه العميل في
 * UmbrellaHome كما في 1.3، ولا يقاتله هذا التحويل).
 * قيمة section غير معروفة: لا تحويل (يبقى البيت الشخصي).
 */
export function resolveLegacyRedirect(
  pathname: string,
  searchParams: URLSearchParams,
): string | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;

  if (path === '/settings') {
    const section = searchParams.get('section');
    const home = section ? LEGACY_SECTION_HOMES[section] : undefined;
    return home ? mergeParams(home, searchParams) : null;
  }

  const pathHome = LEGACY_PATH_HOMES[path];
  if (pathHome) return mergeParams(pathHome, searchParams);

  const moduleMatch = path.match(/^\/module\/([^/]+)$/);
  if (moduleMatch) {
    const home = LEGACY_MODULE_HOMES[moduleMatch[1]];
    if (home) return mergeParams(home, searchParams);
  }

  return null;
}
