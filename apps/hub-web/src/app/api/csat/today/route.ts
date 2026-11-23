import { NextRequest, NextResponse } from 'next/server';
import { requireAny } from '../../../../lib/serverAuth';
import { csatTodayStats } from '../../../../lib/csat/server';
import { PERM_APPROVE_RESOLUTION, PERM_VIEW_CSAT } from '../../../../lib/csat/validation';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * بطاقة «رضا اليوم» للوحة مؤشرات الإدارة (CSAT-1): أُرسل/رُدّ/المتوسط
 * اليوم (بتوقيت دمشق)، وNPS منفصلاً كما قرر المالك، وعدد طلبات الحلّ
 * المعلّقة. قبل تطبيق المقترح تعيد available:false بلا أرقام مختلقة.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAny(req, [PERM_VIEW_CSAT, PERM_APPROVE_RESOLUTION, 'settings.manage']);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json(await csatTodayStats());
}
