import { NextRequest, NextResponse } from 'next/server';

import { requireStaff, writeAudit } from '../../../../../../../lib/serverAuth';
import {
  findConversationId,
  validateChatInstanceInput,
} from '../../../../../../../lib/inbox/pinsArchives';
import { getLockState, grantUnlock } from '../../../../../../../lib/inbox/locks';
import {
  issueStepUpToken,
  verifyAssertion,
  type AssertPurpose,
} from '../../../../../../../lib/inbox/lockWebauthn';

export const dynamic = 'force-dynamic';

/**
 * LOCK-DB — إتمام إثبات البصمة: لغرض stepup يصدر رمز تصعيد؛ ولغرض
 * unlock يمنح فكّاً مؤقتاً (30 دقيقة) للمحادثة المسماة إن كانت مقفلة
 * لهذا الموظف فعلاً. التحقق التشفيري الكامل داخل verifyAssertion.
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
  if (!body?.response) {
    return NextResponse.json({ error: 'ردّ البصمة مفقود' }, { status: 400 });
  }
  const purpose: AssertPurpose = body?.purpose === 'stepup' ? 'stepup' : 'unlock';
  try {
    const verified = await verifyAssertion(auth.staffId, purpose, body.response);
    if (!verified.ok) {
      return NextResponse.json({ error: verified.error }, { status: 400 });
    }

    if (purpose === 'stepup') {
      return NextResponse.json({ success: true, stepup_token: issueStepUpToken(auth.staffId) });
    }

    const valid = validateChatInstanceInput(body);
    if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
    const convId = await findConversationId(valid.value.chatJid, valid.value.instance);
    if (!convId) {
      return NextResponse.json({ error: 'لم يُعثر على هذه المحادثة' }, { status: 404 });
    }
    const state = await getLockState(auth.staffId, convId);
    if (!state.locked) {
      return NextResponse.json({ error: 'هذه المحادثة غير مقفلة لديك' }, { status: 409 });
    }
    const grant = await grantUnlock(auth.staffId, convId, 'webauthn');
    await writeAudit(auth.staffId, 'conversation.unlock', 'conversation', convId, {
      chat_jid: valid.value.chatJid,
      instance: valid.value.instance,
      method: 'webauthn',
    });
    return NextResponse.json({ success: true, expires_at: grant.expiresAt });
  } catch (err: any) {
    console.error('[locks webauthn assert verify]', err?.message);
    return NextResponse.json({ error: 'تعذّر إتمام التحقق بالبصمة' }, { status: 500 });
  }
}
