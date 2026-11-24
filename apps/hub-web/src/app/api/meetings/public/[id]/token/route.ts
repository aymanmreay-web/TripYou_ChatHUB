import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { liveKitEnv, mintLiveKitToken } from '../../../../../../lib/voice/token';
import { audit, getById, vo2NotApplied } from '../../../../../../lib/meetings/store';
import { verifyGuestToken } from '../../../../../../lib/meetings/guestToken';
import { isUuid, meetingRoomName, meetingState } from '../../../../../../lib/meetings/model';

/**
 * تبادل رمز رابط الضيف برمز انضمام LiveKit (VO-2): يتحقق من توقيع
 * الرابط وحالة الاجتماع (غير ملغي وغير منتهٍ؛ ويُقبل قبل البدء بربع
 * ساعة) ثم يسكّ رمزاً قصير العمر بهوية ضيف والاسم الذي كتبه الضيف.
 * وضع الصوت: الصفحة لا تطلب الكاميرا أصلاً — والترقية أثناء المكالمة
 * ممكنة لأن الغرفة واحدة والمنحة عامة. لا منح تسجيل إطلاقاً.
 */

const GUEST_TTL_SECONDS = 2 * 60 * 60;
const EARLY_JOIN_MS = 15 * 60 * 1000;

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const env = liveKitEnv();
  if (!env) return NextResponse.json({ error: 'خدمة الاجتماعات غير مهيّأة على الخادم بعد' }, { status: 503 });
  if (!isUuid(params.id)) return NextResponse.json({ error: 'رابط غير صالح' }, { status: 404 });
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم طلب غير صالح' }, { status: 400 });
  }
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 60) : '';
  try {
    const meeting = await getById(params.id);
    if (!meeting || !verifyGuestToken(env.apiSecret, params.id, body?.t, meeting.guest_token_hash)) {
      return NextResponse.json({ error: 'رابط غير صالح' }, { status: 404 });
    }
    const now = Date.now();
    const state = meetingState(meeting, now);
    if (state === 'cancelled') return NextResponse.json({ error: 'أُلغي هذا الاجتماع' }, { status: 409 });
    if (state === 'ended') return NextResponse.json({ error: 'انتهى هذا الاجتماع' }, { status: 409 });
    if (state === 'upcoming' && Date.parse(meeting.starts_at) - now > EARLY_JOIN_MS) {
      return NextResponse.json({ error: 'لم يبدأ الاجتماع بعد — عد قرب موعده' }, { status: 409 });
    }
    const identity = `guest-${randomUUID().slice(0, 8)}`;
    const token = mintLiveKitToken(env, {
      identity,
      name: name || 'ضيف',
      room: meetingRoomName(meeting.id),
      ttlSeconds: GUEST_TTL_SECONDS,
    });
    await audit(null, 'meeting.guest_joined', meeting.id, { name: name || 'ضيف' });
    return NextResponse.json({ token, url: env.url, room: meetingRoomName(meeting.id), mode: meeting.mode, title: meeting.title });
  } catch (err: any) {
    if (vo2NotApplied(err)) return NextResponse.json({ error: 'الاجتماعات غير مفعّلة بعد على الخادم' }, { status: 503 });
    console.error('[meetings/public/token] ', err);
    return NextResponse.json({ error: 'حدث خطأ غير متوقع — حاول مجدداً' }, { status: 500 });
  }
}
