import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requirePermission } from '../../../../lib/serverAuth';
import { denyConversation } from '../../../../lib/access';

export const dynamic = 'force-dynamic';

/**
 * المشاركون في المحادثة (المشاركة مع زميل دون نقل الإسناد):
 *  - GET    /api/conversations/participants?chat_jid=...&instance=...
 *  - POST   /api/conversations/participants { chat_jid, instance, staff_id }
 *  - DELETE /api/conversations/participants { chat_jid, instance, staff_id }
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

    const rows = await q<{ staff_id: string; full_name: string; created_at: string }>(
      `select p.staff_id, s.full_name, p.created_at
       from hub.conversation_participants p
       join hub.conversations c on c.id = p.conversation_id
       join hub.lines l on l.id = c.line_id
       join hub.staff s on s.id = p.staff_id
       where c.chat_jid = $1 and l.instance_name = $2
       order by p.created_at asc`,
      [chatJid, instance]
    );

    return NextResponse.json({ participants: rows });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.assign');
  if (auth instanceof NextResponse) return auth;

  try {
    const { chat_jid, instance, staff_id } = await req.json();
    if (!chat_jid || !instance || !staff_id) {
      return NextResponse.json({ error: 'chat_jid, instance and staff_id are required' }, { status: 400 });
    }

    await q(
      `with conv as (
         select c.id from hub.conversations c
         join hub.lines l on l.id = c.line_id
         where c.chat_jid = $1 and l.instance_name = $2
         limit 1
       )
       insert into hub.conversation_participants (conversation_id, staff_id, added_by)
       select conv.id, $3, $4 from conv
       on conflict (conversation_id, staff_id) do nothing`,
      [chat_jid, instance, staff_id, auth.staffId]
    );

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.assign');
  if (auth instanceof NextResponse) return auth;

  try {
    const { chat_jid, instance, staff_id } = await req.json();
    if (!chat_jid || !instance || !staff_id) {
      return NextResponse.json({ error: 'chat_jid, instance and staff_id are required' }, { status: 400 });
    }

    await q(
      `delete from hub.conversation_participants p
       using hub.conversations c
       join hub.lines l on l.id = c.line_id
       where p.conversation_id = c.id
         and c.chat_jid = $1 and l.instance_name = $2 and p.staff_id = $3`,
      [chat_jid, instance, staff_id]
    );

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
