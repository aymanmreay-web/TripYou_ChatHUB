import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../lib/pg';
import { validateTrashListQuery } from '../../../lib/trash/validation';
import { requireSuper, trashDbError } from '../../../lib/trash/server';

export const dynamic = 'force-dynamic';

/**
 * GET /api/trash — قائمة سلة المحذوفات (HUB-103، القسم 16-ج).
 * للمدير الأعلى فقط (فحص خادم في كل طلب). تصفية بالنوع/الحالة/بحث، وترقيم.
 * الجداول مقترحة فقط (coordination/proposals/HUB-103.md): عند غيابها يعود
 * 503 برسالة عربية واضحة بدل أي بيانات مختلقة.
 */
export async function GET(req: NextRequest) {
  const auth = await requireSuper(req);
  if (auth instanceof NextResponse) return auth;

  const query = validateTrashListQuery(new URL(req.url).searchParams);
  if (!query.ok) return NextResponse.json({ error: query.error }, { status: 400 });
  const f = query.value;

  const where: string[] = [];
  const params: any[] = [];
  const add = (sql: string, value: any) => {
    params.push(value);
    where.push(sql.replace('?', `$${params.length}`));
  };
  if (f.entity_type) add('r.entity_type = ?', f.entity_type);
  if (f.state) add('r.state = ?', f.state);
  if (f.search) {
    params.push(`%${f.search}%`);
    where.push(`(r.title_snapshot ilike $${params.length} or r.entity_id ilike $${params.length})`);
  }
  const whereSql = where.length ? ` where ${where.join(' and ')}` : '';

  try {
    const totalRows = await q<{ count: string }>(
      `select count(*)::text as count from hub.trash_registry r${whereSql}`,
      params
    );
    const total = Number(totalRows[0]?.count || 0);
    const rows = await q(
      `select r.*, s.full_name as deleted_by_name
         from hub.trash_registry r
         left join hub.staff s on s.id = r.deleted_by
        ${whereSql}
        order by r.deleted_at desc
        limit $${params.length + 1} offset $${params.length + 2}`,
      [...params, f.page_size, (f.page - 1) * f.page_size]
    );
    return NextResponse.json({ data: rows, total, page: f.page, page_size: f.page_size });
  } catch (err: any) {
    return trashDbError(err, 'تعذر تحميل سلة المحذوفات');
  }
}
