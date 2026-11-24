import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '../../../lib/serverAuth';
import { createInternal, listForStaff, vo2NotApplied, VO2_NOT_APPLIED_MSG } from '../../../lib/meetings/store';
import { isUuid } from '../../../lib/meetings/model';

/**
 * اجتماعات الفريق الداخلية (VO-2).
 * GET: قائمة اجتماعات المستدعي (منظّماً أو مدعواً) ضمن مدى — الحالة
 * والعدّادات محسوبة خادمياً من hub.meetings + meeting_participants.
 * POST: إنشاء اجتماع (مجدول أو لحظي) ببوابة meetings.create.
 * قبل تطبيق هجرة 0017 (Q-030): 503 بعربية نظيفة، بلا نص Postgres خام.
 */

function guard(err: any) {
  if (vo2NotApplied(err)) return NextResponse.json({ error: VO2_NOT_APPLIED_MSG, code: 'VO2_NOT_APPLIED' }, { status: 503 });
  console.error('[meetings] ', err);
  return NextResponse.json({ error: 'حدث خطأ غير متوقع — حاول مجدداً' }, { status: 500 });
}

export async function GET(req: NextRequest) {
  const g = await requirePermission(req, 'meetings.view');
  if (g instanceof NextResponse) return g;
  const { searchParams } = new URL(req.url);
  const now = Date.now();
  const from = searchParams.get('from') || new Date(now - 31 * 864e5).toISOString();
  const to = searchParams.get('to') || new Date(now + 62 * 864e5).toISOString();
  try {
    const meetings = await listForStaff(g.staffId, from, to);
    return NextResponse.json({ meetings });
  } catch (err) {
    return guard(err);
  }
}

export async function POST(req: NextRequest) {
  const g = await requirePermission(req, 'meetings.create');
  if (g instanceof NextResponse) return g;
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم طلب غير صالح' }, { status: 400 });
  }
  const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 160) : '';
  const startsAt = typeof body?.starts_at === 'string' ? body.starts_at : '';
  const endsAt = typeof body?.ends_at === 'string' ? body.ends_at : '';
  const instant = body?.instant === true;
  const inviteeIds: string[] = Array.isArray(body?.invitee_ids) ? body.invitee_ids.filter(isUuid) : [];
  if (!title) return NextResponse.json({ error: 'عنوان الاجتماع مطلوب' }, { status: 400 });
  const s = Date.parse(startsAt);
  const e = Date.parse(endsAt);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) {
    return NextResponse.json({ error: 'وقتا البداية والنهاية غير صالحين' }, { status: 400 });
  }
  try {
    const meeting = await createInternal({
      organizerId: g.staffId,
      organizerName: g.fullName,
      title,
      startsAt: new Date(s).toISOString(),
      endsAt: new Date(e).toISOString(),
      inviteeIds,
      instant,
    });
    return NextResponse.json({ meeting }, { status: 201 });
  } catch (err) {
    return guard(err);
  }
}
