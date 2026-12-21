import { NextRequest, NextResponse } from 'next/server';

import { q } from '../../../../lib/pg';
import { requirePermission, writeAudit } from '../../../../lib/serverAuth';
import { denyConversation } from '../../../../lib/access';
import { isChatThemeKey, DEFAULT_CHAT_THEME_KEY } from '../../../../lib/inbox/chatThemes';

export const dynamic = 'force-dynamic';

/**
 * سمة المحادثة (مطابقة واتساب — بند 3): مظهر محلي للمنصة لكل محادثة
 * بمعرّف عرضها الموحّد chat_jid (المجموعة المدمجة سمة واحدة). الحفظ
 * في hub.conversation_appearance؛ «default» تحذف الصف (لا سمة).
 */

async function instanceForChat(chatJid: string): Promise<string | null> {
  const rows = await q<{ instance_name: string }>(
    `select l.instance_name from hub.conversations c
       join hub.lines l on l.id = c.line_id
      where c.chat_jid = $1 limit 1`,
    [chatJid]
  );
  return rows[0]?.instance_name || null;
}

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;
  const chatJid = new URL(req.url).searchParams.get('chat_jid') || '';
  if (!chatJid) return NextResponse.json({ error: 'chat_jid مطلوب' }, { status: 400 });
  try {
    const instance = await instanceForChat(chatJid);
    if (instance) {
      const denied = await denyConversation(auth, chatJid, instance, 'read');
      if (denied) return denied;
    }
    const rows = await q<{ theme_key: string }>(
      `select theme_key from hub.conversation_appearance where chat_jid = $1`,
      [chatJid]
    );
    return NextResponse.json({ success: true, theme_key: rows[0]?.theme_key || DEFAULT_CHAT_THEME_KEY });
  } catch (err: any) {
    console.error('[conversation appearance GET]', err?.message);
    return NextResponse.json({ error: 'تعذّر تحميل سمة المحادثة' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const chatJid = String(body?.chat_jid || '');
  const themeKey = body?.theme_key;
  if (!chatJid) return NextResponse.json({ error: 'chat_jid مطلوب' }, { status: 400 });
  if (!isChatThemeKey(themeKey)) return NextResponse.json({ error: 'سمة غير معروفة' }, { status: 400 });
  try {
    const instance = await instanceForChat(chatJid);
    if (instance) {
      const denied = await denyConversation(auth, chatJid, instance, 'read');
      if (denied) return denied;
    }
    if (themeKey === DEFAULT_CHAT_THEME_KEY) {
      await q(`delete from hub.conversation_appearance where chat_jid = $1`, [chatJid]);
    } else {
      await q(
        `insert into hub.conversation_appearance (chat_jid, theme_key, updated_by)
         values ($1, $2, $3)
         on conflict (chat_jid) do update set theme_key = $2, updated_by = $3, updated_at = now()`,
        [chatJid, themeKey, auth.staffId]
      );
    }
    await writeAudit(auth.staffId, 'conversation.theme', 'conversation', chatJid, { theme_key: themeKey });
    return NextResponse.json({ success: true, theme_key: themeKey });
  } catch (err: any) {
    console.error('[conversation appearance POST]', err?.message);
    return NextResponse.json({ error: 'تعذّر حفظ سمة المحادثة' }, { status: 500 });
  }
}
