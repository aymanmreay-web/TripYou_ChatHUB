import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../lib/pg';
import { requireStaff } from '../../../lib/serverAuth';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * تعريفات حالات المحادثات (FIX-TAGS)
 * GET /api/statuses → [{ key, title_ar, color, sla_minutes, sort_order, is_system }]
 * key = رمز الحالة بأحرف صغيرة (نفس قيمة hub.conversations.status المخزّنة)،
 * حتى يبني صندوق الوارد قائمة الحالات ديناميكياً من التعريفات — بما فيها
 * الحالات المخصّصة التي ينشئها المدير في صفحة «الوسوم والحالات».
 */
export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const rows = await q<any>(
      `select code, title_ar, color, sla_minutes, sort_order, is_system
       from hub.status_definitions
       where coalesce(is_active, true)
       order by sort_order asc, created_at asc`
    );
    const statuses = rows.map((r) => ({
      key: String(r.code || '').toLowerCase(),
      title_ar: r.title_ar,
      color: r.color,
      sla_minutes: r.sla_minutes,
      sort_order: r.sort_order ?? 0,
      is_system: !!r.is_system,
    })).filter((s) => s.key);
    return NextResponse.json({ statuses });
  } catch (err: any) {
    console.error('[GET /api/statuses]', err.message);
    return NextResponse.json({ error: err.message, statuses: [] }, { status: 500 });
  }
}
