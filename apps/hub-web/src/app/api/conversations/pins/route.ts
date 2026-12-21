import { NextRequest, NextResponse } from 'next/server';

import { q } from '../../../../lib/pg';
import { requireStaff } from '../../../../lib/serverAuth';
import {
  PIN_LIMIT,
  PIN_LIMIT_MESSAGE,
  isPinLimitError,
  resolveConversationId,
  validateChatInstanceInput,
} from '../../../../lib/inbox/pinsArchives';

export const dynamic = 'force-dynamic';

/**
 * WP8 (G28) — تثبيت المحادثات: بيانات شخصية لكل موظف (نمط المفضلة والمسودات:
 * requireStaff ومعرّف الموظف من الجلسة حصراً، لا من جسم الطلب أبداً).
 * الحد الأقصى 10 يُفرض بمشغّل في القاعدة (هجرة 0015)؛ هنا يُترجم رفضه إلى
 * رسالة عربية نظيفة، ولا يصل أي خطأ خام من Postgres إلى الواجهة.
 */

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const rows = await q(
      `select p.conversation_id, p.pinned_at,
              c.chat_jid, c.title, c.is_group,
              l.instance_name as instance
         from hub.conversation_pins p
         join hub.conversations c on c.id = p.conversation_id
         left join hub.lines l on l.id = c.line_id
        where p.staff_id = $1
        order by p.pinned_at desc`,
      [auth.staffId]
    );
    return NextResponse.json({ data: rows, limit: PIN_LIMIT });
  } catch (err: any) {
    console.error('[conversation pins GET]', err?.message);
    return NextResponse.json({ error: 'تعذّر جلب المحادثات المثبّتة' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const valid = validateChatInstanceInput(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  try {
    const convId = await resolveConversationId(
      valid.value.chatJid,
      valid.value.instance,
      valid.value.title
    );
    if (!convId) {
      return NextResponse.json({ error: 'لم يُعثر على الخط لهذه المحادثة' }, { status: 404 });
    }
    // إعادة تثبيت محادثة مثبّتة أصلاً نجاح صامت — حتى عند بلوغ الحد
    // (مشغّل القاعدة يطلق قبل فحص التعارض، فالفحص المسبق هنا مقصود).
    const existing = await q(
      `select conversation_id from hub.conversation_pins
        where staff_id = $1 and conversation_id = $2`,
      [auth.staffId, convId]
    );
    if (existing.length === 0) {
      await q(
        `insert into hub.conversation_pins (staff_id, conversation_id)
         values ($1, $2)
         on conflict (staff_id, conversation_id) do nothing`,
        [auth.staffId, convId]
      );
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    if (isPinLimitError(err)) {
      return NextResponse.json({ error: PIN_LIMIT_MESSAGE }, { status: 409 });
    }
    console.error('[conversation pins POST]', err?.message);
    return NextResponse.json({ error: 'تعذّر تثبيت المحادثة' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const valid = validateChatInstanceInput(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  try {
    // نطاق إلغاء التثبيت (تصحيح المالك 2026-12-01 21:14: الدمج
    // للمجموعات فقط): مجموعة العرض (@g.us) يمسح التثبيت عن كل نسخها
    // على كل الخطوط — التثبيت قد يكون مسجلاً على نسخة خطّ آخر، وحذف
    // نسخة واحدة كان يترك التثبيت حياً فيعود الصف مثبّتاً بعد التحديث
    // (شكوى المالك 19:26). أما الفردية فمحادثة خطّها وحدها: نفس العميل
    // على خط آخر محادثة مستقلة وتثبيتها لا يُمسّ.
    await q(
      `delete from hub.conversation_pins
        where staff_id = $1
          and conversation_id in (
            select c.id from hub.conversations c
             join hub.lines l on l.id = c.line_id
            where c.chat_jid = $2
              and ($2 like '%@g.us' or l.instance_name = $3)
          )`,
      [auth.staffId, valid.value.chatJid, valid.value.instance]
    );
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[conversation pins DELETE]', err?.message);
    return NextResponse.json({ error: 'تعذّر إزالة تثبيت المحادثة' }, { status: 500 });
  }
}
