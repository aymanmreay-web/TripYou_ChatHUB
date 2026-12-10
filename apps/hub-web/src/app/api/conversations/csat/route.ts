import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requirePermission } from '../../../../lib/serverAuth';
import { denyConversation } from '../../../../lib/access';

export const dynamic = 'force-dynamic';

/**
 * آخر ردّ رضا عميل (CSAT) لمحادثة واحدة — قراءة فقط للوحة المعلومات
 * (ChatHUB v2 بند 4ب). يتبع نمط مسارَي notes/participants نفسه:
 * صلاحية inbox.view + حارس الوصول للمحادثة، والحلّ عبر chat_jid
 * واسم نسخة الخط. البيانات من hub.csat_responses (موجودة من CSAT-1)
 * — لا هجرة ولا كتابة.
 *  - GET /api/conversations/csat?chat_jid=...&instance=...
 *    → { response: { raw_label, state_key, score, nps_category,
 *                    reason_key, template_key, created_at } | null }
 */
export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;

  try {
    const { searchParams } = new URL(req.url);
    const chatJid = searchParams.get('chat_jid') || '';
    const instance = searchParams.get('instance') || '';
    if (!chatJid || !instance) {
      return NextResponse.json({ error: 'chat_jid and instance are required' }, { status: 400 });
    }

    const d = await denyConversation(auth, chatJid, instance, 'read');
    if (d) return d;

    const rows = await q<{
      raw_label: string | null;
      state_key: string | null;
      score: number | null;
      nps_category: string | null;
      reason_key: string | null;
      template_key: string | null;
      created_at: string;
    }>(
      `select r.raw_label, r.state_key, r.score, r.nps_category,
              r.reason_key, r.template_key, r.created_at
       from hub.csat_responses r
       join hub.conversations c on c.id = r.conversation_id
       join hub.lines l on l.id = c.line_id
       where c.chat_jid = $1 and l.instance_name = $2
       order by r.created_at desc
       limit 1`,
      [chatJid, instance]
    );

    return NextResponse.json({ response: rows[0] ?? null });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
