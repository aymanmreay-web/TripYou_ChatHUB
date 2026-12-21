import { NextRequest, NextResponse } from 'next/server';

import { q } from '../../../../lib/pg';
import { requirePermission } from '../../../../lib/serverAuth';
import { denyConversation } from '../../../../lib/access';

export const dynamic = 'force-dynamic';

/**
 * معلومات الرسالة (مطابقة واتساب — بند 10): الحالة الإجمالية لرسالة
 * صادرة وخطّها الزمني (أُرسلت/سُلّمت/قُرئت/شوهدت) من hub.messages
 * وhub.message_status_events.
 *
 * حدّ صادق: Evolution المنشور (2.3.7) لا يبثّ إيصالات قراءة لكل
 * مشارك في المجموعات (لا حدث إيصالات في قناة الويب هوك)، فلا توجد
 * بيانات «قرأها فلان» مخزّنة أصلاً — يُعرَض الإجمالي فقط، وفي
 * الفردية «قُرئت» تعني أن العميل قرأها.
 */
export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;
  const { searchParams } = new URL(req.url);
  const chatJid = searchParams.get('chat_jid') || '';
  const waMessageId = searchParams.get('wa_message_id') || '';
  if (!chatJid || !waMessageId) {
    return NextResponse.json({ error: 'chat_jid وwa_message_id مطلوبان' }, { status: 400 });
  }
  try {
    const rows = await q<any>(
      `select m.id, m.body, m.media_type, m.direction, m.status, m.sender_name,
              m.created_at, m.delivered_at, m.read_at, m.is_edited, m.edited_at, m.is_revoked,
              l.instance_name
         from hub.messages m
         left join hub.lines l on l.id = m.line_id
        where m.chat_jid = $1 and m.wa_message_id = $2
        limit 1`,
      [chatJid, waMessageId]
    );
    const msg = rows[0];
    if (!msg) return NextResponse.json({ error: 'الرسالة غير موجودة في السجل' }, { status: 404 });
    if (msg.instance_name) {
      const denied = await denyConversation(auth, chatJid, msg.instance_name, 'read');
      if (denied) return denied;
    }
    const events = await q<{ status: string; created_at: string }>(
      `select status, created_at from hub.message_status_events
        where chat_jid = $1 and wa_message_id = $2
        order by created_at asc`,
      [chatJid, waMessageId]
    );
    return NextResponse.json({
      success: true,
      info: {
        body: msg.body,
        media_type: msg.media_type,
        direction: msg.direction,
        status: msg.status,
        sender_name: msg.sender_name,
        sent_at: msg.created_at,
        delivered_at: msg.delivered_at ?? null,
        read_at: msg.read_at ?? null,
        is_edited: !!msg.is_edited,
        edited_at: msg.edited_at,
        is_revoked: !!msg.is_revoked,
        is_group: chatJid.endsWith('@g.us'),
        events: events.map((e) => ({ status: e.status, at: e.created_at })),
      },
    });
  } catch (err: any) {
    console.error('[message-info]', err?.message);
    return NextResponse.json({ error: 'تعذّر تحميل معلومات الرسالة' }, { status: 500 });
  }
}
