import { NextRequest, NextResponse } from 'next/server';

import { q, withClient } from '../../../../lib/pg';
import { requireStaff, writeAudit } from '../../../../lib/serverAuth';
import { computeConversationAccess } from '../../../../lib/conversationAccess';

export const dynamic = 'force-dynamic';

/**
 * WP6 (G20): «حذف عندي» — إخفاء رسالة داخل الـHub فقط (تبقى في واتساب).
 * النموذج هو نموذج سلة HUB-103 نفسه: صف في hub.trash_message_hidden
 * (message_id = معرّف واتساب للرسالة) + سجل في hub.trash_registry بحالة
 * trashed يراه المدير الأعلى في السلة ويستعيده منها (الاستعادة القائمة
 * تحذف صف الإخفاء). لا يُمسّ hub.messages إطلاقاً.
 */

async function requireFullAccess(req: NextRequest, chatJid: string) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  // حذف عندي إخفاء شخصي: يكفي وصول قراءة للمحادثة، واشتراط الوصول
  // الكامل كان يرفضه حياً على خطوط جديدة غير مربوطة بصندوق بعد
  try {
    const access = await computeConversationAccess(auth, chatJid);
    if (access.level === 'none') {
      return NextResponse.json({ error: 'لا تملك وصولاً إلى هذه المحادثة' }, { status: 403 });
    }
  } catch (e: any) {
    console.error('[hidden-messages access]', e?.message);
    if (!auth.isSuper) return NextResponse.json({ error: 'تعذّر التحقق من الوصول' }, { status: 500 });
  }
  return auth;
}

/** GET ?chat_jid= — معرّفات الرسائل المخفية في هذه المحادثة */
export async function GET(req: NextRequest) {
  const chatJid = new URL(req.url).searchParams.get('chat_jid') || '';
  if (!chatJid || !chatJid.includes('@')) {
    return NextResponse.json({ error: 'معرّف المحادثة غير صالح' }, { status: 400 });
  }
  const auth = await requireFullAccess(req, chatJid);
  if (auth instanceof NextResponse) return auth;
  try {
    const rows = await q<{ message_id: string }>(
      `select h.message_id
         from hub.trash_message_hidden h
         join hub.trash_registry r
           on r.entity_type = 'message' and r.entity_id = h.message_id and r.state = 'trashed'
        where r.chat_jid = $1`,
      [chatJid]
    );
    const ids = rows.map((r) => r.message_id);
    return NextResponse.json({ data: ids, hidden: ids });
  } catch (err: any) {
    console.error('[hidden-messages GET]', err?.message);
    return NextResponse.json({ error: 'تعذّر تحميل الرسائل المخفية' }, { status: 500 });
  }
}

/** POST {chat_jid, message_id, snapshot?} — إخفاء رسالة عندي + تسجيلها في السلة */
export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const chatJid = typeof body?.chat_jid === 'string' ? body.chat_jid : '';
  const messageId = typeof body?.message_id === 'string' ? body.message_id : '';
  if (!chatJid || !chatJid.includes('@') || !messageId) {
    return NextResponse.json({ error: 'chat_jid وmessage_id مطلوبان' }, { status: 400 });
  }
  const auth = await requireFullAccess(req, chatJid);
  if (auth instanceof NextResponse) return auth;
  const snapshot =
    typeof body?.snapshot === 'string'
      ? body.snapshot.slice(0, 200)
      : body?.snapshot && typeof body.snapshot === 'object'
        ? String(body.snapshot.body || '').slice(0, 200) || null
        : null;
  try {
    // معاملة واحدة وإدخال متسامح مع التكرار: إعادة الحذف أو نسخ المجموعة
    // المدمجة لا تفشل ولا تترك صف إخفاء بلا سجل سلة.
    const inserted = await withClient(async (client: any) => {
      await client.query('begin');
      try {
        await client.query(
          `insert into hub.trash_message_hidden (message_id) values ($1)
           on conflict (message_id) do nothing`,
          [messageId]
        );
        const reg = await client.query(
          `insert into hub.trash_registry
             (entity_type, entity_id, chat_jid, title_snapshot, summary, deleted_by, delete_reason, state)
           select 'message', $1, $2, $3, $4::jsonb, $5, 'hide_for_me', 'trashed'
            where not exists (
              select 1 from hub.trash_registry
               where entity_type = 'message' and entity_id = $1 and state = 'trashed'
            )
           on conflict do nothing
           returning entity_id`,
          [messageId, chatJid, snapshot, JSON.stringify({ source: 'inbox_hide_for_me' }), auth.staffId]
        );
        await client.query('commit');
        return reg.rows.length > 0;
      } catch (e) {
        await client.query('rollback');
        throw e;
      }
    });
    if (inserted) {
      await writeAudit(auth.staffId, 'message.hide_for_me', 'message', messageId, { chat_jid: chatJid });
    }
    return NextResponse.json({ success: true, already_hidden: !inserted });
  } catch (err: any) {
    console.error('[hidden-messages POST]', err?.message);
    return NextResponse.json({ error: 'تعذّر إخفاء الرسالة' }, { status: 500 });
  }
}
