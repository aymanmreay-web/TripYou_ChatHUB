import { NextRequest, NextResponse } from 'next/server';

import { q } from '../../../../lib/pg';
import { requirePermission, writeAudit } from '../../../../lib/serverAuth';
import { denyConversation } from '../../../../lib/access';
import { validateChatInstanceInput } from '../../../../lib/inbox/pinsArchives';
import { planConversationDelete, type ConversationRowRef } from '../../../../lib/inbox/displayGroups';

export const dynamic = 'force-dynamic';

/**
 * حذف محادثة من ChatHUB — أمر المالك 2026-12-01 («فعّل حذف المحادثات»).
 *
 * الحذف محلي نهائي: تُحذف صفوف المحادثة ورسائلها من قاعدة ChatHUB،
 * ولا يمسّ مجموعة واتساب نفسها على الهواتف إطلاقاً. ولأن قائمة
 * المحادثات تُبنى من Evolution، يُسجَّل أيضاً إدخال سلة لكل نسخة —
 * فلا تعود المحادثة إلى القائمة مع جلب Evolution التالي.
 *
 * مجموعة العرض: المجموعة ‎(@g.us) تُحذف نسخها على كل الخطوط دفعة
 * واحدة (planConversationDelete) حتى لا تنبعث من خطها التوأم؛
 * المحادثة الفردية يُحذف صف خطّها المطلوب فقط.
 *
 * التصريح: صلاحية inbox.view + وصول قراءة مثبت على نسخة الخط المطلوب
 * (denyConversation) — ومن يملك فتح المحادثة يملك حذفها، ويُسجَّل
 * الحذف في سجل التدقيق بكل النسخ المحذوفة.
 */
export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const valid = validateChatInstanceInput(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  const { chatJid, instance, title } = valid.value;

  // وصول مثبت على النسخة المطلوبة قبل أي حذف
  const denied = await denyConversation(auth, chatJid, instance, 'read');
  if (denied) return denied;

  try {
    const rows = await q<ConversationRowRef & { id: string }>(
      `select c.id, c.chat_jid, l.instance_name as instance
         from hub.conversations c
         join hub.lines l on l.id = c.line_id
        where c.chat_jid = $1`,
      [chatJid]
    );
    const plan = planConversationDelete(rows, chatJid, instance);
    const ids = plan.map((r) => r.id);

    if (ids.length > 0) {
      // إدخالات سلة لكل نسخة — حاجز العودة إلى قائمة Evolution-driven
      for (const row of plan) {
        const already = await q<{ id: string }>(
          `select id from hub.trash_registry
            where entity_type = 'conversation' and entity_id = $1 and state = 'trashed'
            limit 1`,
          [row.id]
        );
        if (already.length === 0) {
          await q(
            `insert into hub.trash_registry
               (entity_type, entity_id, chat_jid, title_snapshot, summary, deleted_by, delete_reason, state)
             values ('conversation', $1, $2, $3, $4::jsonb, $5, 'inbox_conversation_delete', 'trashed')`,
            [
              row.id,
              chatJid,
              title ? title.slice(0, 200) : null,
              JSON.stringify({ source: 'inbox_conversation_delete', instance: row.instance }),
              auth.staffId,
            ]
          );
        }
      }
      // الحذف الفعلي: الرسائل والروابط أولاً ثم صفوف المحادثة نفسها
      await q(`delete from hub.messages where conversation_id = any($1::uuid[])`, [ids]);
      await q(`delete from hub.conversation_pins where conversation_id = any($1::uuid[])`, [ids]);
      await q(`delete from hub.conversation_tags where conversation_id = any($1::uuid[])`, [ids]);
      await q(`delete from hub.conversations where id = any($1::uuid[])`, [ids]);
    }

    await writeAudit(auth.staffId || '', 'conversation.delete', 'conversation', chatJid, {
      chat_jid: chatJid,
      requested_instance: instance,
      deleted_rows: plan.map((r) => ({ id: r.id, instance: r.instance })),
    });

    return NextResponse.json({
      success: true,
      deleted: ids.length,
      instances: plan.map((r) => r.instance),
    });
  } catch (err: any) {
    console.error('[conversation delete]', err?.message);
    return NextResponse.json({ error: 'تعذّر حذف المحادثة' }, { status: 500 });
  }
}
