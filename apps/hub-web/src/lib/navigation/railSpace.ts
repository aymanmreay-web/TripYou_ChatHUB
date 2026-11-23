/**
 * حسم مساحة الشريط الجانبي (مساحة الموظف / الإدارة والإشراف) — NAV-FIX.
 *
 * قبل هذا الإصلاح كانت المساحة النشطة تُشتق من قائمة بادئات مكتوبة يدوياً
 * داخل Sidebar (isAdminPath)، وكانت تنقصها ستة مسارات إدارية — أخطرها
 * «إدارة جهات الاتصال» (contacts_admin) التي يشير مسارها أصلاً إلى
 * /module/contacts المشترك مع وحدة «جهات الاتصال» في مساحة الموظف،
 * فكان الضغط عليها يقلب الشريط إلى مساحة الموظف ويُبرز بندها هناك.
 *
 * القاعدة هنا بياناتية وحتمية، بلا قائمة يدوية:
 * - مالك المسار = المساحة التي تملك وحدةً مسارُها (moduleHref) يطابق
 *   المسار تماماً أو يكون أباً له بحدّ مقطع (/). مركز الإعدادات ملك
 *   لمساحة الإدارة (isSettingsPath)، و«/» هو صندوق الوارد (مساحة الموظف).
 * - مالك واحد بالضبط ← مساحته. مالكان (مسار مشترك) أو لا مالك (مسار
 *   غير معروف) ← تبقى المساحة الحالية كما هي (لزوجة): التنقّل لا يبدّل
 *   المساحة بصمت أبداً، والتبديل اليدوي من المستخدم يُحترم.
 */
import type { ModuleContract } from '../../types';
import { moduleHref, isSettingsPath } from './moduleHref';

export type RailSpace = 'user' | 'admin';

function spaceOwnsPath(
  pathname: string,
  modules: ModuleContract[],
): boolean {
  return modules.some((m) => {
    const href = moduleHref(m.key);
    return pathname === href || pathname.startsWith(`${href}/`);
  });
}

/** المساحات المالكة لهذا المسار (0 أو 1 أو 2 عند مسار مشترك). */
export function railSpaceOwners(
  pathname: string,
  userModules: ModuleContract[],
  adminModules: ModuleContract[],
): RailSpace[] {
  const path = pathname === '/' ? '/inbox' : pathname;
  const owners: RailSpace[] = [];
  if (spaceOwnsPath(path, userModules)) owners.push('user');
  if (spaceOwnsPath(path, adminModules) || isSettingsPath(path)) {
    owners.push('admin');
  }
  return owners;
}

/**
 * المساحة التي يجب أن يعرضها الشريط بعد التنقّل إلى pathname.
 * current هي المساحة المعروضة حالياً (تشمل اختيار المستخدم اليدوي).
 */
export function resolveRailSpace(
  pathname: string,
  current: RailSpace,
  canAccessAdmin: boolean,
  userModules: ModuleContract[],
  adminModules: ModuleContract[],
): RailSpace {
  if (!canAccessAdmin) return 'user';
  const owners = railSpaceOwners(pathname, userModules, adminModules);
  if (owners.length === 1) return owners[0];
  return current;
}
