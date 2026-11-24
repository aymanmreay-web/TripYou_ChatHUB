import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '../../../../lib/serverAuth';
import { liveKitEnv } from '../../../../lib/voice/token';
import { createClient, vo2NotApplied, VO2_NOT_APPLIED_MSG } from '../../../../lib/meetings/store';
import { guestTokenFor, guestTokenHash } from '../../../../lib/meetings/guestToken';
import { isUuid, type MeetingMode } from '../../../../lib/meetings/model';

/**
 * إنشاء اجتماع عميل من داخل محادثة (VO-2 — قرار المالك، الجولة 3):
 * زر شريط أدوات المحادثة ينشئ اجتماعاً مرتبطاً بهذه المحادثة وجهة
 * اتصالها تلقائياً، ويعيد رابط انضمام الضيف. الإرسال الفعلي للبطاقة
 * يتم من الواجهة عبر API الإرسال نفسه الذي يستخدمه المؤلّف
 * (POST /api/evolution/instances/{line}/messages) — تخزين hub.messages
 * ومنطق الإرسال لا يُمسّان هنا إطلاقاً. صفّ التسليم يُفتح pending
 * ويُختم بنتيجته الحقيقية عبر /api/meetings/client/report.
 */
export async function POST(req: NextRequest) {
  const g = await requirePermission(req, 'meetings.create');
  if (g instanceof NextResponse) return g;

  const env = liveKitEnv();
  if (!env) return NextResponse.json({ error: 'خدمة الاجتماعات غير مهيّأة على الخادم بعد' }, { status: 503 });

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم طلب غير صالح' }, { status: 400 });
  }
  const conversationId = body?.conversation_id;
  const mode: MeetingMode = body?.mode === 'audio' ? 'audio' : 'video';
  if (!isUuid(conversationId)) return NextResponse.json({ error: 'محادثة غير صالحة' }, { status: 400 });

  try {
    const id = randomUUID();
    const token = guestTokenFor(env.apiSecret, id);
    const { meeting, deliveryId } = await createClient({
      id,
      organizerId: g.staffId,
      conversationId,
      mode,
      guestTokenHash: guestTokenHash(token),
    });
    const origin = new URL(req.url).origin;
    const joinUrl = `${origin}/join/${meeting.id}?t=${token}`;
    return NextResponse.json({ meeting, delivery_id: deliveryId, join_url: joinUrl }, { status: 201 });
  } catch (err: any) {
    if (err?.message === 'conversation_not_found') {
      return NextResponse.json({ error: 'المحادثة غير موجودة' }, { status: 404 });
    }
    if (vo2NotApplied(err)) return NextResponse.json({ error: VO2_NOT_APPLIED_MSG, code: 'VO2_NOT_APPLIED' }, { status: 503 });
    console.error('[meetings/client] ', err);
    return NextResponse.json({ error: 'حدث خطأ غير متوقع — حاول مجدداً' }, { status: 500 });
  }
}
