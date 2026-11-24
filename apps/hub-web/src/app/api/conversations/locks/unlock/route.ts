import { NextRequest, NextResponse } from 'next/server';

import { requireStaff, writeAudit } from '../../../../../lib/serverAuth';
import {
  findConversationId,
  validateChatInstanceInput,
} from '../../../../../lib/inbox/pinsArchives';
import {
  MSG_PIN_WRONG,
  relockConversation,
  unlockWithPin,
} from '../../../../../lib/inbox/locks';

export const dynamic = 'force-dynamic';

/**
 * LOCK-DB — فكّ قفل محادثة بالرمز (POST: تحقق مركزي بحدّ محاولات ثم منحة
 * 30 دقيقة) وإعادة القفل الفورية (DELETE: حذف المنحة — اتجاه الأمان
 * فبلا إثبات إضافي). الفكّ بالبصمة في مسار webauthn/assert/verify.
 */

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
    const convId = await findConversationId(valid.value.chatJid, valid.value.instance);
    if (!convId) {
      return NextResponse.json({ error: 'لم يُعثر على هذه المحادثة' }, { status: 404 });
    }
    const result = await unlockWithPin(auth.staffId, convId, body?.pin);
    if (!result.ok) {
      switch (result.reason) {
        case 'not_locked':
          return NextResponse.json({ error: 'هذه المحادثة غير مقفلة لديك' }, { status: 409 });
        case 'no_pin':
          return NextResponse.json(
            { error: 'لا يوجد رمز قفل معيّن لحسابك — فكّ ببصمتك أو عيّن رمزاً من «ملفي»', code: 'NO_LOCK_PIN' },
            { status: 412 }
          );
        case 'locked_out':
          return NextResponse.json(
            { error: `محاولات كثيرة خاطئة — أُوقفت محاولات الرمز ${result.lockoutMinutes} دقيقة` },
            { status: 429 }
          );
        default:
          return NextResponse.json({ error: MSG_PIN_WRONG }, { status: 403 });
      }
    }
    await writeAudit(auth.staffId, 'conversation.unlock', 'conversation', convId, {
      chat_jid: valid.value.chatJid,
      instance: valid.value.instance,
      method: 'pin',
    });
    return NextResponse.json({ success: true, expires_at: result.expiresAt });
  } catch (err: any) {
    console.error('[conversation locks unlock POST]', err?.message);
    return NextResponse.json({ error: 'تعذّر فكّ قفل المحادثة' }, { status: 500 });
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
    const convId = await findConversationId(valid.value.chatJid, valid.value.instance);
    if (convId) {
      await relockConversation(auth.staffId, convId);
      await writeAudit(auth.staffId, 'conversation.relock', 'conversation', convId, {
        chat_jid: valid.value.chatJid,
        instance: valid.value.instance,
      });
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[conversation locks unlock DELETE]', err?.message);
    return NextResponse.json({ error: 'تعذّرت إعادة قفل المحادثة' }, { status: 500 });
  }
}
