import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '../../../../../lib/serverAuth';
import { endMeeting, getForStaff, vo2NotApplied, VO2_NOT_APPLIED_MSG } from '../../../../../lib/meetings/store';
import { isUuid } from '../../../../../lib/meetings/model';

/**
 * إنهاء/إلغاء اجتماع بقرار منظّمه فقط (VO-2): قبل وقت البدء يُلغى
 * (cancelled_at)، وبعده يُنهى فعلياً (ended_at). المدعوون لا يملكون
 * هذا القرار — خروجهم انقطاع اتصال فقط.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await requirePermission(req, 'meetings.view');
  if (g instanceof NextResponse) return g;
  if (!isUuid(params.id)) return NextResponse.json({ error: 'اجتماع غير صالح' }, { status: 400 });
  try {
    const meeting = await getForStaff(g.staffId, params.id);
    if (!meeting) return NextResponse.json({ error: 'الاجتماع غير موجود أو لست مشاركاً فيه' }, { status: 404 });
    if (meeting.my_role !== 'organizer') {
      return NextResponse.json({ error: 'إنهاء الاجتماع قرار منظّمه فقط' }, { status: 403 });
    }
    const result = await endMeeting(meeting.id, g.staffId);
    return NextResponse.json({ result });
  } catch (err: any) {
    if (vo2NotApplied(err)) return NextResponse.json({ error: VO2_NOT_APPLIED_MSG, code: 'VO2_NOT_APPLIED' }, { status: 503 });
    console.error('[meetings/end] ', err);
    return NextResponse.json({ error: 'حدث خطأ غير متوقع — حاول مجدداً' }, { status: 500 });
  }
}
