import { NextRequest, NextResponse } from 'next/server';

import { q } from '../../../../lib/pg';
import { requirePermission } from '../../../../lib/serverAuth';
import { denyConversation } from '../../../../lib/access';
import { buildConversationGallery, type GalleryMessageRow } from '../../../../lib/inbox/mediaGallery';

export const dynamic = 'force-dynamic';

/**
 * معرض وسائط المحادثة (مطابقة واتساب — بند 1): وسائط ومستندات وروابط
 * وصوتيات المحادثة من الرسائل المخزّنة، بمعرّف العرض الموحّد chat_jid
 * (رسائل المجموعة المدمجة صفوفها بهذا الـ jid نفسه عبر النسخ).
 * التصنيف والعدّ في lib/inbox/mediaGallery النقي.
 */
export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;

  const chatJid = new URL(req.url).searchParams.get('chat_jid') || '';
  if (!chatJid) return NextResponse.json({ error: 'chat_jid مطلوب' }, { status: 400 });

  try {
    const instRows = await q<{ instance_name: string }>(
      `select l.instance_name from hub.conversations c
         join hub.lines l on l.id = c.line_id
        where c.chat_jid = $1 limit 1`,
      [chatJid]
    );
    const instance = instRows[0]?.instance_name;
    if (instance) {
      const denied = await denyConversation(auth, chatJid, instance, 'read');
      if (denied) return denied;
    }

    const rows = await q<GalleryMessageRow>(
      `select id, body, media_type, media_url, sender_name, direction, created_at
         from hub.messages
        where chat_jid = $1
          and coalesce(is_revoked, false) = false
          and (media_type in ('image','video','document','audio') or body like '%http%')
        order by created_at desc
        limit 600`,
      [chatJid]
    );
    const gallery = buildConversationGallery(rows);
    return NextResponse.json({ success: true, gallery });
  } catch (err: any) {
    console.error('[media-gallery]', err?.message);
    return NextResponse.json({ error: 'تعذّر تحميل معرض الوسائط' }, { status: 500 });
  }
}
