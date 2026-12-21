import { NextRequest, NextResponse } from 'next/server';

import { q } from '../../../lib/pg';
import { requirePermission, writeAudit } from '../../../lib/serverAuth';
import {
  normalizeListName, normalizeChatJids, type CustomListDef,
} from '../../../lib/inbox/customLists';

export const dynamic = 'force-dynamic';

/**
 * قوائم المحادثات المخصصة (مطابقة واتساب — بند 5): قوائم مسمّاة
 * مشتركة للفريق (يراها كل من يرى الصندوق)، العضوية بمعرّف العرض
 * الموحّد chat_jid. الحذف/إعادة التسمية لصاحب القائمة أو المدير
 * الأعلى. مستقلة عن الوسوم استقلالاً تاماً.
 */

async function listLists(): Promise<CustomListDef[]> {
  return q<CustomListDef>(
    `select l.id, l.name, l.created_by, l.created_at,
            (select count(*)::int from hub.conversation_list_items i where i.list_id = l.id) as item_count
       from hub.conversation_lists l
      order by l.created_at asc`
  );
}

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;
  const listId = new URL(req.url).searchParams.get('list_id');
  try {
    if (listId) {
      const rows = await q<{ chat_jid: string }>(
        `select chat_jid from hub.conversation_list_items where list_id = $1 order by added_at asc`,
        [listId]
      );
      return NextResponse.json({ success: true, items: rows.map((r) => r.chat_jid) });
    }
    return NextResponse.json({ success: true, lists: await listLists() });
  } catch (err: any) {
    console.error('[conversation-lists GET]', err?.message);
    return NextResponse.json({ error: 'تعذّر تحميل القوائم' }, { status: 500 });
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
  try {
    // إنشاء قائمة جديدة
    if (body?.action === 'create') {
      const name = normalizeListName(body?.name);
      if (!name) return NextResponse.json({ error: 'اسم القائمة مطلوب (حتى 60 حرفاً)' }, { status: 400 });
      const rows = await q<{ id: string }>(
        `insert into hub.conversation_lists (name, created_by) values ($1, $2) returning id`,
        [name, auth.staffId]
      );
      await writeAudit(auth.staffId, 'conversation_list.create', 'conversation_list', rows[0].id, { name });
      return NextResponse.json({ success: true, lists: await listLists() });
    }
    // إضافة/إزالة محادثات من قائمة
    if (body?.action === 'add_items' || body?.action === 'remove_items') {
      const listId = String(body?.list_id || '');
      if (!listId) return NextResponse.json({ error: 'list_id مطلوب' }, { status: 400 });
      const jids = normalizeChatJids(body?.chat_jids);
      if (jids.length === 0) return NextResponse.json({ error: 'لا محادثات محددة' }, { status: 400 });
      if (body.action === 'add_items') {
        await q(
          `insert into hub.conversation_list_items (list_id, chat_jid, added_by)
           select $1, unnest($2::text[]), $3
           on conflict (list_id, chat_jid) do nothing`,
          [listId, jids, auth.staffId]
        );
      } else {
        await q(
          `delete from hub.conversation_list_items where list_id = $1 and chat_jid = any($2::text[])`,
          [listId, jids]
        );
      }
      await writeAudit(auth.staffId, `conversation_list.${body.action}`, 'conversation_list', listId, {
        count: jids.length,
      });
      return NextResponse.json({ success: true, lists: await listLists() });
    }
    return NextResponse.json({ error: 'action غير معروف' }, { status: 400 });
  } catch (err: any) {
    console.error('[conversation-lists POST]', err?.message);
    return NextResponse.json({ error: 'تعذّرت العملية على القائمة' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const listId = String(body?.id || '');
  const name = normalizeListName(body?.name);
  if (!listId || !name) return NextResponse.json({ error: 'id واسم صالح مطلوبان' }, { status: 400 });
  try {
    const rows = await q<{ id: string }>(
      `update hub.conversation_lists set name = $2, updated_at = now()
        where id = $1 and (created_by = $3 or $4)
        returning id`,
      [listId, name, auth.staffId, auth.isSuper === true]
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: 'القائمة غير موجودة أو ليست لك' }, { status: 403 });
    }
    await writeAudit(auth.staffId, 'conversation_list.rename', 'conversation_list', listId, { name });
    return NextResponse.json({ success: true, lists: await listLists() });
  } catch (err: any) {
    console.error('[conversation-lists PATCH]', err?.message);
    return NextResponse.json({ error: 'تعذّرت إعادة التسمية' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;
  const listId = new URL(req.url).searchParams.get('id') || '';
  if (!listId) return NextResponse.json({ error: 'id مطلوب' }, { status: 400 });
  try {
    const rows = await q<{ id: string }>(
      `delete from hub.conversation_lists
        where id = $1 and (created_by = $2 or $3)
        returning id`,
      [listId, auth.staffId, auth.isSuper === true]
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: 'القائمة غير موجودة أو ليست لك' }, { status: 403 });
    }
    await writeAudit(auth.staffId, 'conversation_list.delete', 'conversation_list', listId, {});
    return NextResponse.json({ success: true, lists: await listLists() });
  } catch (err: any) {
    console.error('[conversation-lists DELETE]', err?.message);
    return NextResponse.json({ error: 'تعذّر حذف القائمة' }, { status: 500 });
  }
}
