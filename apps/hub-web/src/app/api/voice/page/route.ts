import { NextRequest, NextResponse } from 'next/server';
import { requirePermission, writeAudit } from '../../../../lib/serverAuth';
import { q } from '../../../../lib/pg';
import { OFFICE_ROOM, isUuid, pageRoomName } from '../../../../lib/voice/rooms';

/**
 * تسجيل حدث نداء لاسلكي (VO-1) — النداء حدث يُسجَّل، والصوت نفسه لا يُسجَّل أبداً.
 *
 * - نداء مباشر (targetStaffId): يتحقق الخادم من الهدف (موظف نشط، ليس
 *   المنادِي نفسه)، يكتب قيد التدقيق، ويودع إشعاراً في جرس الهدف
 *   (public.notifications — نفس مخزن بقية الإشعارات) كي يصله النداء
 *   ولو لم يكن داخل المكتب الصوتي. الإشارة اللحظية للانضمام يبثّها
 *   عميل المنادِي على قناة voice-pages بعد نجاح هذا الطلب.
 * - نداء بثّ (بلا هدف): قيد تدقيق فقط — من دخل المكتب يسمعه حياً في الغرفة.
 */

export async function POST(req: NextRequest) {
  const g = await requirePermission(req, 'meetings.view');
  if (g instanceof NextResponse) return g;

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }

  const targetStaffId = body?.targetStaffId ?? null;

  // نداء بثّ إلى كل من في المكتب
  if (targetStaffId === null) {
    await writeAudit(g.staffId, 'voice.page', 'voice', OFFICE_ROOM, { mode: 'broadcast' });
    return NextResponse.json({ room: OFFICE_ROOM, mode: 'broadcast' });
  }

  if (!isUuid(targetStaffId)) {
    return NextResponse.json({ error: 'هدف النداء غير صالح' }, { status: 400 });
  }
  if (targetStaffId === g.staffId) {
    return NextResponse.json({ error: 'لا يمكنك مناداة نفسك' }, { status: 400 });
  }

  const rows = await q<{ id: string; full_name: string }>(
    `select id, full_name from hub.staff where id = $1 and status = 'active' limit 1`,
    [targetStaffId]
  );
  const target = rows[0];
  if (!target) {
    return NextResponse.json({ error: 'الموظف المطلوب غير موجود أو غير نشط' }, { status: 404 });
  }

  const room = pageRoomName(g.staffId, targetStaffId);

  await writeAudit(g.staffId, 'voice.page', 'staff', targetStaffId, {
    mode: 'direct',
    room,
    target_name: target.full_name,
  });

  // إشعار الجرس — سجلّ دائم بالنداء يصل الهدف أينما كان في التطبيق
  try {
    await q(
      `insert into public.notifications (staff_id, kind, title, body, link)
       values ($1, 'voice_page', $2, $3, '/module/meetings')`,
      [
        targetStaffId,
        `نداء لاسلكي من ${g.fullName}`,
        'يناديك الآن عبر المكتب الصوتي — افتح قسم الاجتماعات للانضمام إلى النداء',
      ]
    );
  } catch (e: any) {
    console.error('[voice page notify]', e?.message);
  }

  return NextResponse.json({ room, mode: 'direct', targetName: target.full_name });
}
