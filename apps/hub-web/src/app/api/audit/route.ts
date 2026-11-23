import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../lib/pg';
import { requireAny } from '../../../lib/serverAuth';
import { toAuditEntry } from '../../../lib/audit/format';
import { isUuid } from '../../../lib/trash/validation';

export const dynamic = 'force-dynamic';

/**
 * GET /api/audit — سجل التدقيق (HUB-103). الجدول hub.audit_log موجود أصلاً
 * (0006 + 0012). الصلاحية: audit.view أو المدير الأعلى (requireAny + can).
 * عناوين IP تخرج مقنّعة دائماً (toAuditEntry → maskIp).
 */
export async function GET(req: NextRequest) {
  const auth = await requireAny(req, ['audit.view']);
  if (auth instanceof NextResponse) return auth;

  const sp = new URL(req.url).searchParams;
  const actor = sp.get('actor_id');
  if (actor && !isUuid(actor)) return NextResponse.json({ error: 'معرّف الموظف غير صالح' }, { status: 400 });
  const action = sp.get('action')?.trim() || undefined;
  if (action && action.length > 80) return NextResponse.json({ error: 'قيمة الإجراء طويلة جداً' }, { status: 400 });
  const targetType = sp.get('target_type')?.trim() || undefined;
  if (targetType && targetType.length > 40) return NextResponse.json({ error: 'قيمة نوع الهدف طويلة جداً' }, { status: 400 });
  const page = Math.max(1, Math.floor(Number(sp.get('page')) || 1));
  const page_size = Math.min(100, Math.max(1, Math.floor(Number(sp.get('page_size')) || 20)));

  const where: string[] = [];
  const params: any[] = [];
  const add = (sql: string, value: any) => { params.push(value); where.push(sql.replace('?', `$${params.length}`)); };
  if (actor) add('a.actor_id = ?', actor);
  if (action) add('a.action = ?', action);
  if (targetType) add('a.target_type = ?', targetType);
  const whereSql = where.length ? ` where ${where.join(' and ')}` : '';

  try {
    const totalRows = await q<{ count: string }>(`select count(*)::text as count from hub.audit_log a${whereSql}`, params);
    const rows = await q(
      `select a.*, s.full_name as actor_name
         from hub.audit_log a
         left join hub.staff s on s.id = a.actor_id
        ${whereSql}
        order by a.at desc
        limit $${params.length + 1} offset $${params.length + 2}`,
      [...params, page_size, (page - 1) * page_size]
    );
    return NextResponse.json({
      data: rows.map(toAuditEntry),
      total: Number(totalRows[0]?.count || 0),
      page,
      page_size,
    });
  } catch (err: any) {
    console.error('[audit GET]', err?.message);
    return NextResponse.json({ error: 'تعذر تحميل سجل التدقيق' }, { status: 500 });
  }
}
