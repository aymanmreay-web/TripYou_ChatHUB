import { NextRequest, NextResponse } from 'next/server';

import { q } from '../../../../lib/pg';
import { requirePermission, writeAudit } from '../../../../lib/serverAuth';
import { denyConversation } from '../../../../lib/access';
import { validateChatInstanceInput } from '../../../../lib/inbox/pinsArchives';

export const dynamic = 'force-dynamic';

/**
 * «مسح المحادثة» (بند المالك 2026-12-01 21:43 — مطابقة واتساب): تفريغ
 * رسائل المحادثة محلياً فقط — المحادثة نفسها تبقى في القائمة بكل
 * خصائصها (الإسناد والوسوم والحالة والتثبيت كمحادثة)، ومحادثة واتساب
 * على الهواتف لا تُمسّ. ليس حذفاً ولا نقلًا للسلة.
 *
 * الرسائل مخزّنة بصفّ واحد لكل (chat_jid, wa_message_id) — فحذف
 * الصفوف بهذا الـ jid يفرّغ الخيط المدمج للمجموعة عبر كل النسخ دفعة
 * واحدة، وخيط الفردية بطبيعته على خط واحد. تُصفَّر معاينة آخر رسالة
 * وعدّاد غير المقروء على كل نسخ المحادثة، وتُزال تثبيتات الرسائل
 * داخلها حتى لا تبقى تثبيتات يتيمة.
 *
 * التصريح: «inbox.delete» (عائلة الإجراءات المدمّرة — افتراضياً
 * للمدير الأعلى وقابلة للمنح) + وصول مثبت على المحادثة، ويُدقَّق.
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
  const { chatJid, instance } = valid.value;

  const denied = await denyConversation(auth, chatJid, instance, 'read');
  if (denied) return denied;

  try {
    const deleted = await q<{ wa_message_id: string }>(
      `delete from hub.messages where chat_jid = $1 returning wa_message_id`,
      [chatJid]
    );
    await q(
      `update hub.conversations
          set last_message_text = null, last_message_at = null, unread_count = 0
        where chat_jid = $1`,
      [chatJid]
    );
    // تثبيتات الرسائل داخل المحادثة (public.pinned_messages) — إزالتها
    // جزء من التفريغ؛ فشلها لا يعطّل المسح نفسه
    try {
      await q(`delete from public.pinned_messages where chat_jid = $1`, [chatJid]);
    } catch { /* غير حرج */ }

    await writeAudit(auth.staffId || '', 'conversation.clear', 'conversation', chatJid, {
      chat_jid: chatJid,
      requested_instance: instance,
      deleted_messages: deleted.length,
    });

    return NextResponse.json({ success: true, deleted: deleted.length });
  } catch (err: any) {
    console.error('[conversation clear]', err?.message);
    return NextResponse.json({ error: 'تعذّر مسح المحادثة' }, { status: 500 });
  }
}
