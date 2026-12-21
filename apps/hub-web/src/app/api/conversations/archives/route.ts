import { NextRequest, NextResponse } from 'next/server';

import { q } from '../../../../lib/pg';
import { requireStaff } from '../../../../lib/serverAuth';
import {
  resolveConversationId,
  validateChatInstanceInput,
} from '../../../../lib/inbox/pinsArchives';

export const dynamic = 'force-dynamic';

/**
 * WP8 (G28) — أرشفة المحادثات: خاصة بكل موظف (معرّفه من الجلسة حصراً).
 * المحادثة تخرج من أرشيف الموظف المسندة إليه تلقائياً بمشغّل قاعدة
 * (هجرة 0015) عند وصول رسالة عميل جديدة — لا كود إضافي هنا لذلك.
 */

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const rows = await q(
      `select a.conversation_id, a.archived_at,
              c.chat_jid, c.title, c.is_group,
              l.instance_name as instance
         from hub.conversation_archives a
         join hub.conversations c on c.id = a.conversation_id
         left join hub.lines l on l.id = c.line_id
        where a.staff_id = $1
        order by a.archived_at desc`,
      [auth.staffId]
    );
    return NextResponse.json({ data: rows });
  } catch (err: any) {
    console.error('[conversation archives GET]', err?.message);
    return NextResponse.json({ error: 'تعذّر جلب المحادثات المؤرشفة' }, { status: 500 });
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
    // نطاق الأرشفة (تصحيح المالك 2026-12-01 21:14: الدمج للمجموعات
    // فقط): مجموعة العرض (@g.us) تُدرج لكل نسخها على كل الخطوط —
    // قاعدة الدمج تعتبر المجموعة مؤرشفة فقط إن أُرشفت كل نسخها،
    // فأرشفة نسخة واحدة كانت تترك المجموعة ظاهرة في الصناديق (شكوى
    // المالك 20:08). أما الفردية فتُدرج لصفّ خطّها المطلوب وحده
    // (convId المحسوم أعلاه) — نفس العميل على خط آخر محادثة مستقلة.
    if (valid.value.chatJid.endsWith('@g.us')) {
      await q(
        `insert into hub.conversation_archives (staff_id, conversation_id)
         select $1, c.id
           from hub.conversations c
          where c.chat_jid = $2
         on conflict (staff_id, conversation_id) do nothing`,
        [auth.staffId, valid.value.chatJid]
      );
    } else {
      await q(
        `insert into hub.conversation_archives (staff_id, conversation_id)
         values ($1, $2)
         on conflict (staff_id, conversation_id) do nothing`,
        [auth.staffId, convId]
      );
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[conversation archives POST]', err?.message);
    return NextResponse.json({ error: 'تعذّر أرشفة المحادثة' }, { status: 500 });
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
    // نطاق إلغاء الأرشفة (تصحيح المالك 2026-12-01 21:14): المجموعة
    // عبر كل نسخها بهوية chat_jid (حذف نسخة واحدة كان يترك الأرشفة
    // حيّة على نسخة الخط الآخر — نمط عطل التثبيت 19:26)، والفردية
    // على صفّ خطّها المطلوب وحده.
    await q(
      `delete from hub.conversation_archives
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
    console.error('[conversation archives DELETE]', err?.message);
    return NextResponse.json({ error: 'تعذّر إخراج المحادثة من الأرشيف' }, { status: 500 });
  }
}
