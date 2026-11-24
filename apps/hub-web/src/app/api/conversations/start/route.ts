import { NextRequest, NextResponse } from 'next/server';

import { q } from '../../../../lib/pg';
import { requirePermission, writeAudit } from '../../../../lib/serverAuth';
import { denyLine } from '../../../../lib/access';
import { evoFetch, EvolutionError } from '../../../../lib/evolution';
import { mapWhatsAppCheck, validateStartInput } from '../../../../lib/inbox/newChat';
import { findConversationId, resolveConversationId } from '../../../../lib/inbox/pinsArchives';

export const dynamic = 'force-dynamic';

/**
 * WP9 (G29): بدء محادثة جديدة — يُنشئ صف المحادثة (أو يعيد القائمة) لرقم
 * فردي بعد فحصين خادميين لا يمكن تجاوزهما من الواجهة:
 *   ١) صلاحية chat.start (WP8 — الكتالوج والمنح) + تصريح الإرسال من الخط.
 *   ٢) وجود الرقم على واتساب فعلاً عبر Evolution — رقم غير مسجّل لا
 *      يُنشئ أي صف (لا محادثات مختلقة يرفضها واتساب لاحقاً).
 * الرسالة الأولى نفسها تُرسل من الواجهة عبر مسار الإرسال القائم كما هو
 * (هذا المسار لا يرسل ولا يخزّن رسائل). كل بدء ناجح يُسجَّل في التدقيق.
 */
export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'chat.start');
  if (auth instanceof NextResponse) return auth;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const valid = validateStartInput(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  const { digits, jid, instance, contactName } = valid.value;

  const lineDeny = await denyLine(auth, instance, 'send');
  if (lineDeny) return lineDeny;

  // فحص الوجود على واتساب عبر خط الإرسال نفسه — قبل أي إنشاء
  let check: ReturnType<typeof mapWhatsAppCheck>;
  try {
    const data = await evoFetch(`/chat/whatsappNumbers/${encodeURIComponent(instance)}`, {
      method: 'POST',
      body: { numbers: [digits] },
    });
    check = mapWhatsAppCheck(data, digits);
  } catch (err: any) {
    if (err instanceof EvolutionError) {
      return NextResponse.json(
        { error: 'تعذّر فحص الرقم على واتساب الآن — حاول مرة أخرى' },
        { status: 502 }
      );
    }
    throw err;
  }
  if (check.state === 'missing') {
    return NextResponse.json({ error: 'هذا الرقم غير مسجّل على واتساب' }, { status: 422 });
  }
  if (check.state === 'unknown') {
    return NextResponse.json(
      { error: 'تعذّر فحص الرقم على واتساب الآن — حاول مرة أخرى' },
      { status: 502 }
    );
  }

  try {
    const existingId = await findConversationId(check.jid, instance);
    if (existingId) {
      return NextResponse.json({
        existed: true,
        conversation: { id: existingId, chat_jid: check.jid, instance },
      });
    }
    const convId = await resolveConversationId(check.jid, instance, contactName || digits);
    if (!convId) {
      return NextResponse.json({ error: 'لم يُعثر على الخط لهذه المحادثة' }, { status: 404 });
    }
    await writeAudit(auth.staffId, 'conversation.start', 'conversation', convId, {
      chat_jid: check.jid,
      instance,
      via: 'new_chat_dialog',
    });
    return NextResponse.json({
      existed: false,
      conversation: { id: convId, chat_jid: check.jid, instance },
    });
  } catch (err: any) {
    console.error('[conversation start POST]', err?.message);
    return NextResponse.json({ error: 'تعذّر بدء المحادثة' }, { status: 500 });
  }
}
