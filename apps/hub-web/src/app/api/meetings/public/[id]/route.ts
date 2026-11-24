import { NextRequest, NextResponse } from 'next/server';
import { liveKitEnv } from '../../../../../lib/voice/token';
import { getById, vo2NotApplied } from '../../../../../lib/meetings/store';
import { verifyGuestToken } from '../../../../../lib/meetings/guestToken';
import { isUuid, meetingState } from '../../../../../lib/meetings/model';

/**
 * معلومات اجتماع عميل لصفحة انضمام الضيف (VO-2) — بلا جلسة موظف:
 * البوابة هي رمز الرابط الموقّع وحده (يُتحقق من تجزئته المخزنة).
 * يُعاد فقط ما يحتاجه الضيف قبل الانضمام — لا بيانات فريق ولا محادثة.
 * أي فشل = 404 موحّد (لا تسريب لوجود الاجتماع من عدمه).
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const env = liveKitEnv();
  if (!env || !isUuid(params.id)) return NextResponse.json({ error: 'رابط غير صالح' }, { status: 404 });
  const t = new URL(req.url).searchParams.get('t') || '';
  try {
    const meeting = await getById(params.id);
    if (!meeting || !verifyGuestToken(env.apiSecret, params.id, t, meeting.guest_token_hash)) {
      return NextResponse.json({ error: 'رابط غير صالح' }, { status: 404 });
    }
    return NextResponse.json({
      title: meeting.title,
      mode: meeting.mode,
      state: meetingState(meeting, Date.now()),
      starts_at: meeting.starts_at,
      organizer_name: meeting.organizer_name || null,
    });
  } catch (err: any) {
    if (vo2NotApplied(err)) return NextResponse.json({ error: 'الاجتماعات غير مفعّلة بعد على الخادم' }, { status: 503 });
    console.error('[meetings/public] ', err);
    return NextResponse.json({ error: 'رابط غير صالح' }, { status: 404 });
  }
}
