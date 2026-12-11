/**
 * حسم مساحة الشريط الجانبي (مساحة الموظف / الإدارة والإشراف) —
 * NAV-FIX ثم الهيكلية المرحلة 1.2.
 *
 * القاعدة بياناتية وحتمية، بلا قائمة بادئات يدوية:
 * - مالك المسار = المساحة التي تملك وحدةً مسارُها (moduleHref) يطابق
 *   المسار تماماً أو يكون أباً له بحدّ مقطع (/). مظلة الإدارة كلها
 *   (/admin وأقسامها) ملك لمساحة الإدارة حتى لو كان القسم خارج
 *   صلاحيات المستخدم الحالي، و«/» هو صندوق الوارد (مساحة الموظف).
 * - مالك واحد بالضبط ← مساحته. لا مالك (مسار قديم بانتظار تحويل
 *   المرحلة 1.4، أو إعدادات الموظف الشخصية /settings/* التي لا تنتمي
 *   لأيٍّ من التبويبين) ← تبقى المساحة الحالية كما هي (لزوجة):
 *   التنقّل لا يبدّل المساحة بصمت أبداً، والتبديل اليدوي يُحترم.
 *
 * سبب اللزوجة الأصلي (contacts_admin تشارك /module/contacts مع وحدة
 * مساحة الموظف) زال بحذف الوحدة من الكتالوج في المرحلة 1.1: لا مسار
 * مشترك بين المساحتين بعد اليوم، واللزوجة باقية للمسارات غير
 * المملوكة فقط.
 */
import type { ModuleContract } from '../../types';
import { moduleHref, isAdminPath } from './moduleHref';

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

/** المساحات المالكة لهذا المسار (0 أو 1 — لا مسار مشترك بعد توحيد الكتالوج). */
export function railSpaceOwners(
  pathname: string,
  userModules: ModuleContract[],
  adminModules: ModuleContract[],
): RailSpace[] {
  const path = pathname === '/' ? '/inbox' : pathname;
  const owners: RailSpace[] = [];
  if (spaceOwnsPath(path, userModules)) owners.push('user');
  if (spaceOwnsPath(path, adminModules) || isAdminPath(path)) {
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
