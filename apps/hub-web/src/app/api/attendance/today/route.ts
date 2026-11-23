import { NextRequest, NextResponse } from 'next/server';
import { requireAny } from '../../../../lib/serverAuth';
import { buildTodayReport } from '../../../../lib/attendance/report';

export const dynamic = 'force-dynamic';

/**
 * مراقبة دوام اليوم (ATT-1): لكل موظف نشط — الحضور اللحظي، عدّاد اليوم
 * (نشط/خامل منفصلين بصيغة الخمول)، والورديات الحاكمة لليوم من إسنادات
 * قسم الورديات مع أحكام التأخر/الغياب ضد وردية اليوم نفسها وسماحها.
 * القراءة: staff.view أو reports.view_team/view_all.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAny(req, ['staff.view', 'reports.view_team', 'reports.view_all']);
  if (auth instanceof NextResponse) return auth;
  try {
    return NextResponse.json({ data: await buildTodayReport() });
  } catch (err: any) {
    console.error('[attendance today]', err?.message);
    return NextResponse.json({ error: 'تعذر تحميل مراقبة الدوام' }, { status: 500 });
  }
}
