import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '../../../../lib/serverAuth';
import { q } from '../../../../lib/pg';

/**
 * آخر نداءات اللاسلكي (VO-1) — من سجل التدقيق hub.audit_log حيث تُكتب
 * أحداث voice.page لحظة وقوعها (من نادى، ولمن، ومتى). الصوت نفسه لا
 * يُسجَّل ولا يُخزَّن في أي مكان.
 */

export async function GET(req: NextRequest) {
  const g = await requirePermission(req, 'meetings.view');
  if (g instanceof NextResponse) return g;

  const rows = await q<{
    id: string;
    actor_name: string | null;
    target_id: string | null;
    target_name: string | null;
    detail: any;
    at: string;
  }>(
    `select a.id, s.full_name as actor_name, a.target_id,
            t.full_name as target_name, a.detail, a.at
       from hub.audit_log a
       left join hub.staff s on s.id = a.actor_id
       left join hub.staff t on t.id = a.target_id
      where a.action = 'voice.page'
      order by a.at desc
      limit 10`
  );

  return NextResponse.json({
    pages: rows.map((r) => ({
      id: r.id,
      actorName: r.actor_name || '—',
      mode: r.detail?.mode === 'direct' ? 'direct' : 'broadcast',
      targetName: r.detail?.mode === 'direct' ? r.target_name || r.detail?.target_name || '—' : null,
      at: r.at,
    })),
  });
}
