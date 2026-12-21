import { NextRequest, NextResponse } from 'next/server';

import { q } from '../../../../lib/pg';
import { requirePermission, writeAudit } from '../../../../lib/serverAuth';
import { readableInstances } from '../../../../lib/access';
import { unreadKeyFor } from '../../../../lib/inbox/personalLists';

export const dynamic = 'force-dynamic';

/**
 * «قراءة الكل» (مطابقة واتساب — بند 9): تصفير عدّاد غير المقروء على
 * كل محادثات الخطوط التي يقرأها الموظف (نطاق readableInstances)،
 * ومسح أعلام «غير مقروء» اليدوية الخاصة به وحده. لا يمسّ محادثات
 * خطوط لا يراها ولا أعلام زملائه.
 */
export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;
  try {
    const scope = await readableInstances(auth);
    let updated: { chat_jid: string }[];
    if (scope === 'all') {
      updated = await q<{ chat_jid: string }>(
        `update hub.conversations set unread_count = 0
          where unread_count > 0
          returning chat_jid`
      );
    } else if (scope.length === 0) {
      updated = [];
    } else {
      updated = await q<{ chat_jid: string }>(
        `update hub.conversations c set unread_count = 0
           from hub.lines l
          where c.line_id = l.id and l.instance_name = any($1) and c.unread_count > 0
          returning c.chat_jid`,
        [scope]
      );
    }
    // أعلام الموظف اليدوية تُمسح له وحده (مفتاح الجلسة)
    await q(
      `insert into hub.app_settings (key, value) values ($1, '{}'::jsonb)
       on conflict (key) do update set value = '{}'::jsonb, updated_at = now()`,
      [unreadKeyFor(auth.staffId)]
    );
    await writeAudit(auth.staffId, 'conversation.read_all', 'conversation', '', {
      conversations: updated.length,
    });
    return NextResponse.json({ success: true, conversations: updated.length });
  } catch (err: any) {
    console.error('[read-all]', err?.message);
    return NextResponse.json({ error: 'تعذّرت قراءة الكل' }, { status: 500 });
  }
}
