import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '../../../../lib/serverAuth';
import { liveKitEnv, mintLiveKitToken } from '../../../../lib/voice/token';
import { OFFICE_ROOM, canAccessRoom, isOfficeRoom } from '../../../../lib/voice/rooms';

/**
 * سكّ رمز انضمام LiveKit (VO-1 — المكتب الصوتي).
 *
 * البوابة: صلاحية meetings.view على الخادم. غرفة المكتب متاحة لكل حامل
 * الصلاحية؛ غرفة النداء المباشر لا يدخلها إلا المنادِي أو الهدف.
 * المفاتيح من بيئة الخادم فقط، والسرّ لا يغادر الخادم — يخرج للعميل
 * الرمز قصير العمر وعنوان الاتصال فقط.
 */

const OFFICE_TTL_SECONDS = 4 * 60 * 60; // وردية عمل كاملة دون إعادة سكّ
const PAGE_TTL_SECONDS = 10 * 60; // النداء لحظي بطبيعته

export async function POST(req: NextRequest) {
  const g = await requirePermission(req, 'meetings.view');
  if (g instanceof NextResponse) return g;

  const env = liveKitEnv();
  if (!env) {
    return NextResponse.json(
      { error: 'خدمة الصوت غير مهيّأة على الخادم بعد — تُفعّل عند تهيئة LiveKit (VO-1)' },
      { status: 503 }
    );
  }

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    /* جسم فارغ = غرفة المكتب افتراضياً */
  }
  const room = typeof body?.room === 'string' && body.room ? body.room : OFFICE_ROOM;

  if (!canAccessRoom(g.staffId, room)) {
    return NextResponse.json({ error: 'غرفة صوت غير صالحة أو لا يحق لك دخولها' }, { status: 403 });
  }

  const token = mintLiveKitToken(env, {
    identity: g.staffId,
    name: g.fullName,
    room,
    ttlSeconds: isOfficeRoom(room) ? OFFICE_TTL_SECONDS : PAGE_TTL_SECONDS,
  });

  return NextResponse.json({ token, url: env.url, room, identity: g.staffId });
}
