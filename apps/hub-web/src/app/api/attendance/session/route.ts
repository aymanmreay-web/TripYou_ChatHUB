import { NextRequest, NextResponse } from 'next/server';
import { requireStaff } from '../../../../lib/serverAuth';
import { closeSession, heartbeat, openSession } from '../../../../lib/attendance/server';

export const dynamic = 'force-dynamic';

/**
 * كاتب الحضور (ATT-1) على جداول 0012 القائمة — للموظف نفسه فقط
 * (الهوية من الجلسة، لا يقبل staff_id من الجسم إطلاقاً):
 *  action=login     → فتح جلسة دوام + حدث login + حضور online
 *  action=heartbeat → نبضة 60s: آخر ظهور + لحظات النشاط + last_activity_at
 *  action=logout    → إغلاق الجلسة (logout) + حضور offline
 * أي فشل قاعدة هنا لا يُفشل تجربة التطبيق: الحضور طبقة قياس لا بوابة.
 */
export async function POST(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const action = String(body?.action || '');
  try {
    if (action === 'login') {
      const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || null;
      const sessionId = await openSession(auth.staffId, {
        ip,
        userAgent: req.headers.get('user-agent'),
        device: typeof body?.device === 'string' ? body.device.slice(0, 120) : null,
      });
      return NextResponse.json({ data: { session_id: sessionId } });
    }
    if (action === 'heartbeat') {
      const sessionId = typeof body?.session_id === 'string' ? body.session_id : '';
      if (!sessionId) return NextResponse.json({ error: 'session_id مطلوب' }, { status: 400 });
      const activity = Array.isArray(body?.activity)
        ? body.activity.filter((x: any) => typeof x === 'string').slice(0, 120)
        : [];
      await heartbeat(auth.staffId, sessionId, {
        last_activity_at: typeof body?.last_activity_at === 'string' ? body.last_activity_at : null,
        activity,
        route: typeof body?.route === 'string' ? body.route.slice(0, 200) : null,
        idle: body?.idle === true,
      });
      return NextResponse.json({ data: { ok: true } });
    }
    if (action === 'logout') {
      await closeSession(auth.staffId, typeof body?.session_id === 'string' ? body.session_id : null);
      return NextResponse.json({ data: { ok: true } });
    }
    return NextResponse.json({ error: 'إجراء غير معروف' }, { status: 400 });
  } catch (err: any) {
    console.error('[attendance session]', action, err?.message);
    return NextResponse.json({ error: 'تعذر تسجيل الحضور مؤقتاً' }, { status: 503 });
  }
}
