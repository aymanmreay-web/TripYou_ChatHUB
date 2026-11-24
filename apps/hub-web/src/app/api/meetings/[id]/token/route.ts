import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '../../../../../lib/serverAuth';
import { liveKitEnv, mintLiveKitToken } from '../../../../../lib/voice/token';
import { audit, getForStaff, markJoined, vo2NotApplied, VO2_NOT_APPLIED_MSG } from '../../../../../lib/meetings/store';
import { isUuid, meetingRoomName, meetingState } from '../../../../../lib/meetings/model';

/**
 * سكّ رمز انضمام موظف لاجتماع (VO-2). البوابة: meetings.view + أن يكون
 * المستدعي منظّم الاجتماع أو مدعواً فيه (فحص خادمي ضد
 * meeting_participants). يختم الحضور (joined_at) عند أول سكّ ناجح.
 * لا منح تسجيل/إخراج في الرمز — التسجيل ممنوع بنيوياً في VO-2.
 */

const STAFF_TTL_SECONDS = 4 * 60 * 60;

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await requirePermission(req, 'meetings.view');
  if (g instanceof NextResponse) return g;
  if (!isUuid(params.id)) return NextResponse.json({ error: 'اجتماع غير صالح' }, { status: 400 });

  const env = liveKitEnv();
  if (!env) return NextResponse.json({ error: 'خدمة الاجتماعات غير مهيّأة على الخادم بعد' }, { status: 503 });

  try {
    const meeting = await getForStaff(g.staffId, params.id);
    if (!meeting) return NextResponse.json({ error: 'الاجتماع غير موجود أو لست مشاركاً فيه' }, { status: 404 });
    const state = meetingState(meeting, Date.now());
    if (state === 'cancelled') return NextResponse.json({ error: 'أُلغي هذا الاجتماع' }, { status: 409 });
    if (state === 'ended') return NextResponse.json({ error: 'انتهى هذا الاجتماع' }, { status: 409 });

    const token = mintLiveKitToken(env, {
      identity: g.staffId,
      name: g.fullName,
      room: meetingRoomName(meeting.id),
      ttlSeconds: STAFF_TTL_SECONDS,
    });
    await markJoined(meeting.id, g.staffId);
    await audit(g.staffId, 'meeting.joined', meeting.id, { kind: meeting.kind });
    return NextResponse.json({ token, url: env.url, room: meetingRoomName(meeting.id), mode: meeting.mode, title: meeting.title });
  } catch (err: any) {
    if (vo2NotApplied(err)) return NextResponse.json({ error: VO2_NOT_APPLIED_MSG, code: 'VO2_NOT_APPLIED' }, { status: 503 });
    console.error('[meetings/token] ', err);
    return NextResponse.json({ error: 'حدث خطأ غير متوقع — حاول مجدداً' }, { status: 500 });
  }
}
