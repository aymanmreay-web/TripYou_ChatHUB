import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requirePermission } from '../../../../lib/serverAuth';
import { denyConversation } from '../../../../lib/access';
import { extractMentionedStaff } from '../../../../lib/inbox/mentions';
import { notifyStaffIds } from '../../../../lib/webhookHandlers/notify';

export const dynamic = 'force-dynamic';

/**
 * الملاحظات الداخلية للمحادثة (لا تصل للعميل أبداً):
 *  - GET  /api/conversations/notes?chat_jid=...&instance=...
 *  - POST /api/conversations/notes { chat_jid, instance, body }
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

    const rows = await q<{ id: string; body: string; created_at: string; author_name: string | null }>(
      `select n.id, n.body, n.created_at, s.full_name as author_name
       from hub.conversation_notes n
       join hub.conversations c on c.id = n.conversation_id
       join hub.lines l on l.id = c.line_id
       left join hub.staff s on s.id = n.author_id
       where c.chat_jid = $1 and l.instance_name = $2
       order by n.created_at desc
       limit 50`,
      [chatJid, instance]
    );

    return NextResponse.json({ notes: rows });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;

  try {
    const { chat_jid, instance, body } = await req.json();
    const text = String(body || '').trim();
    if (!chat_jid || !instance || !text) {
      return NextResponse.json({ error: 'chat_jid, instance and body are required' }, { status: 400 });
    }

    const d = await denyConversation(auth, String(chat_jid), String(instance), 'read');
    if (d) return d;

    const rows = await q<{ id: string; body: string; created_at: string }>(
      `with conv as (
         select c.id
         from hub.conversations c
         join hub.lines l on l.id = c.line_id
         where c.chat_jid = $1 and l.instance_name = $2
         limit 1
       )
       insert into hub.conversation_notes (conversation_id, author_id, body)
       select conv.id, $3, $4 from conv
       returning id, body, created_at`,
      [chat_jid, instance, auth.staffId, text]
    );

    if (!rows.length) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    // wave-4.8: منشن @الاسم داخل الملاحظة الداخلية يُشعر الزميل المذكور —
    // بنفس مساعد الإشارات المستخدَم في رسائل المجموعات. زينة على الحفظ:
    // أي خطأ هنا لا يُفشل حفظ الملاحظة أبداً.
    if (text.includes('@')) {
      try {
        const staffRows = await q<{ id: string; full_name: string }>(
          `select id, full_name from hub.staff where status = 'active'`
        );
        const mentioned = extractMentionedStaff(text, staffRows, auth.staffId);
        if (mentioned.length > 0) {
          await notifyStaffIds(
            mentioned.map((s) => s.id),
            {
              kind: 'mention',
              title: `أشار إليك ${auth.fullName || 'زميل'} في ملاحظة داخلية`,
              body: text.slice(0, 140),
              chatJid: String(chat_jid),
              instanceName: String(instance),
            }
          );
        }
      } catch { /* الإشارات زينة على الحفظ — فشلها صامت بالتصميم */ }
    }

    return NextResponse.json({ note: { ...rows[0], author_name: auth.fullName || 'موظف' } });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
