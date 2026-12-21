import { NextRequest, NextResponse } from 'next/server';

import { q } from '../../../../lib/pg';
import { requireAny } from '../../../../lib/serverAuth';

export const dynamic = 'force-dynamic';

/**
 * حمولة الفريق الحالية (محاكاة المالك): عدد المحادثات غير المحلولة
 * المسندة لكل موظف نشط — تظهر في منتقي الإسناد المباشر باللوحة
 * («الاسم · حمولة N») ليُختار الأقل حمولة بوعي. عدّ فقط، بلا أسماء
 * خطوط إطلاقاً.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAny(req, ['staff.view', 'inbox.assign']);
  if (auth instanceof NextResponse) return auth;
  try {
    const rows = await q<{ staff_id: string; full_name: string; load: number }>(
      `select s.id as staff_id, s.full_name,
              count(c.id)::int as load
         from hub.staff s
         left join hub.conversations c
           on c.assigned_staff_id = s.id
          and c.status <> 'resolved'
        where s.status = 'active'
        group by s.id, s.full_name
        order by s.full_name`
    );
    return NextResponse.json({ success: true, workload: rows });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'failed' }, { status: 500 });
  }
}
