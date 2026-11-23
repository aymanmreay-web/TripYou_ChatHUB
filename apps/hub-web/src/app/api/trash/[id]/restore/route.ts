import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../../lib/pg';
import { writeAudit } from '../../../../../lib/serverAuth';
import { requireSuper, trashDbError } from '../../../../../lib/trash/server';
import { isUuid } from '../../../../../lib/trash/validation';
import { canRestore } from '../../../../../lib/trash/restore';

export const dynamic = 'force-dynamic';

/**
 * POST /api/trash/:id/restore — استعادة عنصر من السلة (HUB-103، القسم 16-د).
 * للمدير الأعلى فقط. الاستعادة = إزالة الإخفاء + انتقال حالة السجل إلى restored:
 * - محادثة: حذف صف trash_chat_hidden فيعود ظهورها برسائلها ومسؤولها السابق
 *   (الرسائل والمسؤول لم يُمسّا أصلاً في الحذف الناعم). إن وُجدت محادثة نشطة
 *   بنفس chat_jid فلا تكرار: إزالة الإخفاء وحدها تدمجها زمنياً في النشطة.
 * - رسالة: حذف صف trash_message_hidden.
 * التعارض (مُستعاد/محذوف نهائياً) يُرفض برسالة عربية واضحة، وكل استعادة تُدقَّق.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireSuper(req);
  if (auth instanceof NextResponse) return auth;
  if (!isUuid(params.id)) return NextResponse.json({ error: 'معرّف العنصر غير صالح' }, { status: 400 });

  try {
    const rows = await q<any>(`select * from hub.trash_registry where id = $1`, [params.id]);
    const item = rows[0];
    if (!item) return NextResponse.json({ error: 'العنصر غير موجود في سلة المحذوفات' }, { status: 404 });

    const check = canRestore(item);
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: 409 });

    if (item.entity_type === 'conversation' && item.chat_jid) {
      await q(`delete from hub.trash_chat_hidden where chat_jid = $1`, [item.chat_jid]);
    }
    if (item.entity_type === 'message') {
      await q(`delete from hub.trash_message_hidden where message_id = $1`, [item.entity_id]);
    }
    const updated = await q<any>(
      `update hub.trash_registry
          set state = 'restored', restored_by = $2, restored_at = now()
        where id = $1 and state = 'trashed'
        returning *`,
      [params.id, auth.staffId]
    );
    if (!updated[0]) {
      return NextResponse.json({ error: 'تغيّرت حالة العنصر أثناء الاستعادة — حدّث القائمة وحاول مجدداً' }, { status: 409 });
    }
    await writeAudit(auth.staffId, 'trash.restore', item.entity_type, item.entity_id, {
      registry_id: item.id,
      title_snapshot: item.title_snapshot,
      chat_jid: item.chat_jid,
    });
    return NextResponse.json({ data: updated[0] });
  } catch (err: any) {
    return trashDbError(err, 'تعذر استعادة العنصر');
  }
}
