import { NextResponse } from 'next/server';

import { can, writeAudit, type Caller } from '../serverAuth';
import { decideCrossLineSend } from './sendGuard';

/**
 * حارس الرد عبر الخطوط — طبقة الخادم (أمر المالك 2026-12-01 21:14):
 * يُستدعى في بداية كل مسار إرسال (نص/وسائط/غني) قبل أي إرسال فعلي.
 * العميل يصرّح بخط المحادثة التي يردّ فيها (conversation_instance)؛
 * إن اختلف عن خط الإرسال وكانت المحادثة فردية:
 *  - بلا صلاحية inbox.cross_line_send ⇒ 403 نهائي (code: cross_line_send).
 *  - بالصلاحية وبلا تأكيد التنبيه الصارم ⇒ 409 (code: cross_line_confirm_required).
 *  - بالصلاحية وبالتأكيد ⇒ يمرّ ويُسجَّل في التدقيق باسم الفاعل والخطين.
 * المجموعات معفاة كلياً (قرار المالك: خيط مدمج والإرسال من أي خط عضو).
 * غياب التصريح (مسارات إنشاء محادثة جديدة أو عملاء قدامى) لا يُحسَم هنا —
 * لا محادثة قائمة يُردّ عليها أصلاً في تلك المسارات.
 */
export async function crossLineSendDeny(
  auth: Caller,
  body: any,
  sendInstance: string,
  chatJid: string
): Promise<NextResponse | null> {
  const verdict = decideCrossLineSend({
    chatJid,
    conversationInstance: typeof body?.conversation_instance === 'string' ? body.conversation_instance : null,
    sendInstance,
    hasPermission: can(auth, 'inbox.cross_line_send'),
    confirmed: body?.cross_line_confirmed === true,
  });
  if (verdict === 'block') {
    return NextResponse.json(
      {
        error:
          '⛔ تنبيه صارم: الرد على هذا العميل من خط آخر غير خط المحادثة ممنوع — يحتاج إذن المدير (صلاحية الرد من خط آخر). أعد الإرسال من خط المحادثة نفسه.',
        code: 'cross_line_send',
      },
      { status: 403 }
    );
  }
  if (verdict === 'confirm-required') {
    return NextResponse.json(
      {
        error:
          '⚠️ تنبيه صارم: أنت ترد على هذا العميل من خط آخر غير خط محادثته. الإرسال عبر الخطوط يحتاج تأكيداً صريحاً من الواجهة قبل التنفيذ.',
        code: 'cross_line_confirm_required',
      },
      { status: 409 }
    );
  }
  if (verdict === 'allow') {
    await writeAudit(auth.staffId || '', 'conversation.cross_line_send', 'conversation', chatJid, {
      chat_jid: chatJid,
      conversation_instance: body?.conversation_instance,
      send_instance: sendInstance,
    });
  }
  return null;
}
