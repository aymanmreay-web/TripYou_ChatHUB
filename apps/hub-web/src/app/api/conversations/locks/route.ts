import { NextRequest, NextResponse } from 'next/server';

import { requireStaff, writeAudit } from '../../../../lib/serverAuth';
import {
  findConversationId,
  resolveConversationId,
  validateChatInstanceInput,
} from '../../../../lib/inbox/pinsArchives';
import {
  MSG_NO_LOCK_IDENTITY,
  getMyLockSnapshot,
  hasLockIdentity,
  lockConversation,
  removeLock,
} from '../../../../lib/inbox/locks';
import { verifyManagementProof } from '../../../../lib/inbox/lockProof';

export const dynamic = 'force-dynamic';

/**
 * LOCK-DB (Q-029) — أقفال المحادثات الخادمية: بيانات شخصية لكل موظف
 * (requireStaff ومعرّف الموظف من الجلسة حصراً — نمط WP8). القفل صف في
 * hub.conversation_locks يملكه من وضعه؛ لا رمز ولا تجزئة في أي رد.
 */

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const snapshot = await getMyLockSnapshot(auth.staffId);
    return NextResponse.json({
      data: {
        locks: snapshot.locks,
        pin_set: snapshot.pinSet,
        credentials: snapshot.credentials,
      },
    });
  } catch (err: any) {
    console.error('[conversation locks GET]', err?.message);
    return NextResponse.json({ error: 'تعذّر جلب أقفال المحادثات' }, { status: 500 });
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
    // القفل بلا هوية فكّ (رمز/بصمة) قفلٌ لا يُفتح — يُرفض حتى تُنشأ الهوية
    if (!(await hasLockIdentity(auth.staffId))) {
      return NextResponse.json(
        { error: MSG_NO_LOCK_IDENTITY, code: 'LOCK_IDENTITY_REQUIRED' },
        { status: 412 }
      );
    }
    const convId = await resolveConversationId(
      valid.value.chatJid,
      valid.value.instance,
      valid.value.title
    );
    if (!convId) {
      return NextResponse.json({ error: 'لم يُعثر على الخط لهذه المحادثة' }, { status: 404 });
    }
    await lockConversation(auth.staffId, convId);
    await writeAudit(auth.staffId, 'conversation.lock', 'conversation', convId, {
      chat_jid: valid.value.chatJid,
      instance: valid.value.instance,
    });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[conversation locks POST]', err?.message);
    return NextResponse.json({ error: 'تعذّر قفل المحادثة' }, { status: 500 });
  }
}

/** إزالة القفل نهائياً (لا إعادة قفل) — تتطلب إثباتاً متصاعداً */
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
    const proof = await verifyManagementProof(auth.staffId, body);
    if (!proof.ok) {
      return NextResponse.json({ error: proof.error }, { status: proof.status });
    }
    const convId = await findConversationId(valid.value.chatJid, valid.value.instance);
    if (convId) {
      await removeLock(auth.staffId, convId);
      await writeAudit(auth.staffId, 'conversation.lock_remove', 'conversation', convId, {
        chat_jid: valid.value.chatJid,
        instance: valid.value.instance,
      });
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[conversation locks DELETE]', err?.message);
    return NextResponse.json({ error: 'تعذّر إزالة قفل المحادثة' }, { status: 500 });
  }
}
