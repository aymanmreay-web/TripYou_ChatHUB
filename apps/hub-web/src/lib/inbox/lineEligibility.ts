/**
 * @task قاعدة الخطوط الظاهرة في التصفية واختيار خط الإرسال (متطلبات المالك 2026-12-22)
 * لا يظهر إلا خط متصل بنجاح connectionStatus=open. الموظف والمشرف:
 * المتصلة المربوطة به فقط (assigned_instances / line_access / صناديقه).
 * المدير الأعلى: كل الخطوط المتصلة تلقائياً دون استثناء.
 */

export interface EligibleLineLike {
  name: string;
  id?: string | null;
  connectionStatus?: string | null;
  status?: string | null;
}

export interface LineScopeUser {
  role?: string | null;
  isSuper?: boolean;
  assigned_instances?: string[] | null;
  line_access?: string[] | null;
  inbox_line_names?: string[] | null;
}

export function isLineOpen(line: EligibleLineLike): boolean {
  return (line?.connectionStatus ?? line?.status) === 'open';
}

export function eligibleLines<T extends EligibleLineLike>(lines: T[], user: LineScopeUser | null | undefined): T[] {
  const open = (lines || []).filter((l) => l?.name && isLineOpen(l));
  if (user?.isSuper || user?.role === 'super_admin') return open;
  const allowed = new Set<string>([
    ...(user?.assigned_instances || []),
    ...(user?.line_access || []),
    ...(user?.inbox_line_names || []),
  ].map((s) => String(s || '').trim()).filter(Boolean));
  if (allowed.size === 0) return [];
  return open.filter((l) => allowed.has(l.name) || (!!l.id && allowed.has(l.id)));
}
