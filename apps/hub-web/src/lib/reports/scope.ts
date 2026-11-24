/**
 * R-1 — سياق نطاق الرؤية الخادمي (يُفرض هنا وفي المحرك، لا في الواجهة).
 *  - all: بلا قيد.
 *  - team: قسم المشاهد حصراً (staff.department_id) — موظفو القسم وخطوطه.
 *    مشاهد بلا قسم يتحلل نطاقه إلى الذات مع علم التدهور ظاهر في النتيجة.
 *  - own: الموظف نفسه.
 * قرار المنسق الموثّق: نطاق المشرف = قسمه فقط، وصفحة الموظف الحالية
 * (current_route) لا تُقرأ في هذا القسم إطلاقاً.
 */
import { q } from '../pg';
import type { Caller } from '../serverAuth';
import type { ReportScope } from './catalog';

export interface ScopeContext {
  scope: ReportScope;
  staffId: string;
  departmentId: string | null;
  /** موظفو القسم عند team (تشمل المشاهد نفسه) */
  teamStaffIds: string[] | null;
  /** خطوط القسم عند team */
  teamLineIds: string[] | null;
  /** team طُلب لكن المشاهد بلا قسم فصار own فعلياً */
  degradedToOwn: boolean;
}

export async function loadScopeContext(caller: Caller, scope: ReportScope): Promise<ScopeContext> {
  const base: ScopeContext = {
    scope,
    staffId: caller.staffId,
    departmentId: null,
    teamStaffIds: null,
    teamLineIds: null,
    degradedToOwn: false,
  };
  if (scope === 'all') return base;
  const [me] = await q<{ department_id: string | null }>(
    `select department_id from hub.staff where id = $1`,
    [caller.staffId],
  );
  base.departmentId = me?.department_id ?? null;
  if (scope === 'own') return base;
  // team
  if (!base.departmentId) {
    return { ...base, scope: 'own', degradedToOwn: true };
  }
  const staff = await q<{ id: string }>(
    `select id from hub.staff where department_id = $1 and status = 'active'`,
    [base.departmentId],
  );
  const lines = await q<{ id: string }>(
    `select id from hub.lines where department_id = $1`,
    [base.departmentId],
  );
  return {
    ...base,
    teamStaffIds: staff.map((s) => s.id),
    teamLineIds: lines.map((l) => l.id),
  };
}
