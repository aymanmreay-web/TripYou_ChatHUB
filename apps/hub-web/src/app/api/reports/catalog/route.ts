import { NextResponse } from 'next/server';
import { can, getCaller } from '../../../../lib/serverAuth';
import {
  REPORT_FAMILIES,
  REPORTS,
  maxScopeFor,
  resolveScope,
} from '../../../../lib/reports/catalog';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/reports/catalog — العائلات والتقارير المرئية للمستدعي بحسب
 * نطاقه وصلاحياته، مع أعلام الفجوات الصادقة. الفلاتر المرجعية (خطوط/
 * موظفون ضمن النطاق) تُبنى في الواجهة من هذا الرد نفسه.
 */
export async function GET(req: Request) {
  const caller = await getCaller(req);
  if (!caller) {
    return NextResponse.json({ error: 'يجب تسجيل الدخول أولاً' }, { status: 401 });
  }
  const perms = {
    viewAll: can(caller, 'reports.view_all'),
    viewTeam: can(caller, 'reports.view_team'),
    viewOwn: can(caller, 'reports.view_own'),
  };
  const maxScope = maxScopeFor(perms);
  if (!maxScope) {
    return NextResponse.json({ error: 'لا تملك أي صلاحية تقارير' }, { status: 403 });
  }
  const { q } = await import('../../../../lib/pg');
  const [me] = await q<{ department_id: string | null }>(
    `select department_id from hub.staff where id = $1`,
    [caller.staffId],
  );
  const lines = await q<any>(
    `select id, title_ar from hub.lines
     ${maxScope === 'team' && me?.department_id ? 'where department_id = $1' : ''}
     order by title_ar`,
    maxScope === 'team' && me?.department_id ? [me.department_id] : [],
  );
  const staff = await q<any>(
    `select id, full_name from hub.staff
     where status = 'active'
     ${maxScope === 'own' ? 'and id = $1' : maxScope === 'team' && me?.department_id ? 'and department_id = $2' : ''}
     order by full_name`,
    maxScope === 'own' ? [caller.staffId] : maxScope === 'team' && me?.department_id ? [caller.staffId, me.department_id] : [],
  );
  const reports = REPORTS.filter((def) => {
    if (def.minPermission && !can(caller, def.minPermission)) return false;
    return resolveScope(def, maxScope) !== null;
  }).map((def) => ({
    key: def.key,
    code: def.code,
    family: def.family,
    title: def.title,
    formula: def.formula,
    kind: def.kind,
    ranged: def.ranged,
    filters: def.filters,
    mine: def.mine,
    gap: def.gap ?? null,
    defaultScope: resolveScope(def, maxScope),
  }));
  return NextResponse.json({
    data: {
      max_scope: maxScope,
      families: REPORT_FAMILIES,
      reports,
      lines: lines.map((l: any) => ({ id: l.id, title: l.title_ar || 'خط' })),
      staff: staff.map((s: any) => ({ id: s.id, name: s.full_name })),
    },
  });
}
