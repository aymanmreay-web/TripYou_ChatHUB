/**
 * منطق صلاحيات المهام (HUB-101) — دوال نقية تُستخدم في الخادم وتُختبر في tests/tasks/.
 * الصلاحيات الفعلية في القاعدة/البذرة: tasks.view, tasks.create, tasks.assign, tasks.manage_all
 * (ويوجد tasks.manage في db/post_fix/0016 كمسمّى إدارة إضافي — يُقبل كمرادف لـ manage_all عند الفحص).
 */
import type { Task, TaskScope } from './types';

export interface TaskAccess {
  staffId: string;
  permissions: ReadonlySet<string> | readonly string[];
}

function has(access: TaskAccess, key: string): boolean {
  const perms = access.permissions as any;
  return typeof perms.has === 'function' ? perms.has(key) : (perms as string[]).includes(key);
}

/** إدارة كل المهام (يرى ويعدّل مهام الجميع) */
export function canManageAll(access: TaskAccess): boolean {
  return has(access, 'tasks.manage_all') || has(access, 'tasks.manage');
}

export function canViewTasks(access: TaskAccess): boolean {
  return has(access, 'tasks.view') || canManageAll(access);
}

export function canCreateTask(access: TaskAccess): boolean {
  return has(access, 'tasks.create') || canManageAll(access);
}

/** إسناد مهمة لموظف آخر (غير النفس) */
export function canAssignToOthers(access: TaskAccess): boolean {
  return has(access, 'tasks.assign') || canManageAll(access);
}

/** هل يستطيع هذا الوصول رؤية هذه المهمة؟ لا تسريب بين الموظفين. */
export function taskVisibleTo(task: Pick<Task, 'assignee_id' | 'creator_id'>, access: TaskAccess): boolean {
  if (canManageAll(access)) return true;
  return task.assignee_id === access.staffId || task.creator_id === access.staffId;
}

export type ScopeCheck = { ok: true; scope: TaskScope } | { ok: false; error: string };

/** التحقق من نطاق القائمة المطلوب مقابل الصلاحيات */
export function resolveScope(requested: string | null | undefined, access: TaskAccess): ScopeCheck {
  const scope = (requested || 'mine') as TaskScope;
  if (scope !== 'mine' && scope !== 'assigned_by_me' && scope !== 'all') {
    return { ok: false, error: 'قيمة النطاق غير صالحة' };
  }
  if (scope === 'all' && !canManageAll(access)) {
    return { ok: false, error: 'عرض كل المهام يتطلب صلاحية إدارة المهام' };
  }
  return { ok: true, scope };
}

/**
 * هل يستطيع تعديل هذه المهمة؟
 * - تغيير الحالة/الموعد/العنوان: المسند إليه أو المنشئ أو مدير الكل.
 * - تغيير المسند إليه لشخص ثالث: يتطلب tasks.assign (أو إدارة الكل).
 */
export function canEditTask(
  task: Pick<Task, 'assignee_id' | 'creator_id'>,
  access: TaskAccess,
  opts: { changingAssigneeTo?: string | null } = {}
): boolean {
  if (!taskVisibleTo(task, access)) return false;
  if (canManageAll(access)) return true;
  if (opts.changingAssigneeTo !== undefined) {
    const target = opts.changingAssigneeTo;
    const selfAssign = target === access.staffId || target === null;
    if (!selfAssign && !canAssignToOthers(access)) return false;
  }
  return task.assignee_id === access.staffId || task.creator_id === access.staffId;
}

/** الإلغاء المنطقي (DELETE): المنشئ أو مدير الكل فقط */
export function canCancelTask(task: Pick<Task, 'assignee_id' | 'creator_id'>, access: TaskAccess): boolean {
  return canManageAll(access) || task.creator_id === access.staffId;
}
