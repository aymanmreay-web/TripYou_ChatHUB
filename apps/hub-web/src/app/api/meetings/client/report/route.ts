import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '../../../../../lib/serverAuth';
import { audit, getForStaff, setDeliveryResult, vo2NotApplied, VO2_NOT_APPLIED_MSG } from '../../../../../lib/meetings/store';
import { isUuid } from '../../../../../lib/meetings/model';

/**
 * إبلاغ نتيجة إرسال بطاقة رابط العميل (VO-2): الواجهة أرسلت البطاقة
 * عبر API الإرسال القائم وتبلّغ نتيجته الحقيقية هنا — فيُختم صفّ
 * hub.meeting_deliveries ‏(sent/failed + sent_at/error) ويُدوَّن الحدث
 * في سجل التدقيق. لا يُقبل الإبلاغ إلا من مشارك في الاجتماع نفسه.
 */
export async function POST(req: NextRequest) {
  const g = await requirePermission(req, 'meetings.create');
  if (g instanceof NextResponse) return g;
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم طلب غير صالح' }, { status: 400 });
  }
  const meetingId = body?.meeting_id;
  const ok = body?.ok === true;
  const error = typeof body?.error === 'string' ? body.error : undefined;
  if (!isUuid(meetingId)) return NextResponse.json({ error: 'اجتماع غير صالح' }, { status: 400 });
  try {
    const meeting = await getForStaff(g.staffId, meetingId);
    if (!meeting) return NextResponse.json({ error: 'الاجتماع غير موجود أو لست مشاركاً فيه' }, { status: 404 });
    await setDeliveryResult(meetingId, ok, error);
    await audit(g.staffId, ok ? 'meeting.link_sent' : 'meeting.link_failed', meetingId, { error: ok ? undefined : error });
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    if (vo2NotApplied(err)) return NextResponse.json({ error: VO2_NOT_APPLIED_MSG, code: 'VO2_NOT_APPLIED' }, { status: 503 });
    console.error('[meetings/client/report] ', err);
    return NextResponse.json({ error: 'حدث خطأ غير متوقع — حاول مجدداً' }, { status: 500 });
  }
}
