import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '../../../../lib/serverAuth';
import { q } from '../../../../lib/pg';

/**
 * من في التطبيق الآن (VO-1) — من طبقة الحضور الفعلية hub.staff_presence
 * التي يكتبها متتبع الحضور (ATT-1): الحالة اللحظية + آخر نبضة.
 * «متصل» = حالة active/idle ونبضة ضمن 150 ثانية (نفس معيار محرك الإسناد).
 * قائمة المكتب (من دخل غرفة الصوت فعلاً) يركّبها العميل من مشاركي
 * غرفة LiveKit فوق هذه القائمة.
 */

const FRESH_MS = 150_000;

export async function GET(req: NextRequest) {
  const g = await requirePermission(req, 'meetings.view');
  if (g instanceof NextResponse) return g;

  const rows = await q<{
    id: string;
    full_name: string;
    presence: string | null;
    last_heartbeat_at: string | null;
  }>(
    `select s.id, s.full_name, p.status as presence, p.last_heartbeat_at
       from hub.staff s
       left join hub.staff_presence p on p.staff_id = s.id
      where s.status = 'active'
      order by s.full_name`
  );

  const now = Date.now();
  const staff = rows.map((r) => {
    const hb = r.last_heartbeat_at ? new Date(r.last_heartbeat_at).getTime() : 0;
    const fresh = hb > 0 && now - hb <= FRESH_MS;
    const online = fresh && (r.presence === 'active' || r.presence === 'idle');
    return {
      id: r.id,
      fullName: r.full_name,
      presence: online ? r.presence : 'offline',
      online,
      isSelf: r.id === g.staffId,
    };
  });

  return NextResponse.json({ staff });
}
