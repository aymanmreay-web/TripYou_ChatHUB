import { NextRequest, NextResponse } from 'next/server';

import { q } from '../../../../lib/pg';
import { requirePermission, writeAudit } from '../../../../lib/serverAuth';
import { denyConversation } from '../../../../lib/access';
import { validateChatInstanceInput } from '../../../../lib/inbox/pinsArchives';
import { planConversationDelete, type ConversationRowRef } from '../../../../lib/inbox/displayGroups';

export const dynamic = 'force-dynamic';

/**
 * «حذف» محادثة من ChatHUB = نقلها إلى سلة المحذوفات فقط — أمر المالك
 * 2026-12-01 19:16: لا حذف نهائي من هذا الإجراء أبداً. تُسجَّل إدخالات
 * سلة لكل النسخ في hub.trash_registry فتختفي المحادثة من الصناديق،
 * وتبقى صفوفها ورسائلها كما هي قابلة للاستعادة من قسم السلة في
 * الإعدادات. التفريغ النهائي — إن وُجد — إجراء مستقل للمدير الأعلى
 * داخل وحدة السلة نفسها، وليس من هنا. مجموعة واتساب نفسها على
 * الهواتف لا تُمسّ إطلاقاً.
 *
 * مجموعة العرض: المجموعة ‎(@g.us) تُنقل نسخها على كل الخطوط دفعة
 * واحدة (planConversationDelete) حتى لا تنبعث من خطها التوأم؛
 * المحادثة الفردية تُنقل نسخة خطّها المطلوب فقط.
 *
 * التصريح: صلاحية الدور «inbox.delete» (افتراضياً للمدير الأعلى فقط
 * — super_only في كتالوج الصلاحيات، وقابلة للمنح من إعدادات الأدوار)
 * + وصول قراءة مثبت على نسخة الخط المطلوب (denyConversation)،
 * ويُسجَّل النقل في سجل التدقيق بكل النسخ المنقولة.
 */
export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.delete');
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
      // لا حذف فعلي إطلاقاً (أمر المالك 19:16): إدخالات السلة أعلاه هي
      // كل الأثر — الصفوف والرسائل تبقى للاستعادة من وحدة السلة.
    }

    await writeAudit(auth.staffId || '', 'conversation.delete', 'conversation', chatJid, {
      chat_jid: chatJid,
      requested_instance: instance,
      mode: 'trash',
      trashed_rows: plan.map((r) => ({ id: r.id, instance: r.instance })),
    });

    return NextResponse.json({
      success: true,
      trashed: ids.length,
      instances: plan.map((r) => r.instance),
    });
  } catch (err: any) {
    console.error('[conversation delete]', err?.message);
    return NextResponse.json({ error: 'تعذّر نقل المحادثة إلى سلة المحذوفات' }, { status: 500 });
  }
}
