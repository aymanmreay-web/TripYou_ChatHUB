import { NextRequest, NextResponse } from 'next/server';

import { q } from '../../../../lib/pg';
import { requirePermission, writeAudit } from '../../../../lib/serverAuth';
import { trashDbError } from '../../../../lib/trash/server';
import { findConversationId, validateChatInstanceInput } from '../../../../lib/inbox/pinsArchives';

export const dynamic = 'force-dynamic';

/**
 * WP9 (G27): نقل محادثات محددة إلى سلة المحذوفات.
 * التصريح (أمر المالك 2026-12-01 19:16): صلاحية الدور «inbox.delete»
 * عبر requirePermission — افتراضياً للمدير الأعلى فقط (super_only في
 * كتالوج الصلاحيات)، وقابلة للمنح لأي دور من إعدادات الأدوار دون
 * تغيير كود. إدارة السلة نفسها (العرض/الاستعادة/التفريغ النهائي)
 * تبقى للمدير الأعلى عبر requireSuper في وحدة السلة.
 * النقل تسجيل في hub.trash_registry (entity_type='conversation') بلا أي
 * حذف فعلي: لا يُمسّ صف المحادثة ولا رسائلها إطلاقاً، والاستعادة من
 * وحدة السلة القائمة تعيد المحادثة إلى القائمة (يختفي علم trashed من
 * دفعة القائمة). النتيجة لكل عنصر على حدة — لا نجاح مدّعى جماعياً.
 */
export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.delete');
  if (auth instanceof NextResponse) return auth;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const items: any[] = Array.isArray(body?.items) ? body.items : [];
  if (items.length === 0) {
    return NextResponse.json({ error: 'لا محادثات في الطلب' }, { status: 400 });
  }
  if (items.length > 1000) {
    return NextResponse.json({ error: 'الدفعة أكبر من المسموح' }, { status: 400 });
  }

  const results: { chat_jid: string; instance: string; ok: boolean; error?: string }[] = [];
  const trashedJids: string[] = [];
  try {
    for (const raw of items) {
      const valid = validateChatInstanceInput(raw);
      if (!valid.ok) {
        results.push({
          chat_jid: typeof raw?.chat_jid === 'string' ? raw.chat_jid : '',
          instance: typeof raw?.instance === 'string' ? raw.instance : '',
          ok: false,
          error: valid.error,
        });
        continue;
      }
      const { chatJid, instance, title } = valid.value;
      const convId = await findConversationId(chatJid, instance);
      if (!convId) {
        results.push({ chat_jid: chatJid, instance, ok: false, error: 'لا صف قاعدة لهذه المحادثة' });
        continue;
      }
      const already = await q<{ id: string }>(
        `select id from hub.trash_registry
          where entity_type = 'conversation' and entity_id = $1 and state = 'trashed'
          limit 1`,
        [convId]
      );
      if (already.length === 0) {
        await q(
          `insert into hub.trash_registry
             (entity_type, entity_id, chat_jid, title_snapshot, summary, deleted_by, delete_reason, state)
           values ('conversation', $1, $2, $3, $4::jsonb, $5, 'inbox_bulk_trash', 'trashed')`,
          [
            convId,
            chatJid,
            title ? title.slice(0, 200) : null,
            JSON.stringify({ source: 'inbox_bulk_trash' }),
            auth.staffId,
          ]
        );
      }
      trashedJids.push(chatJid);
      results.push({ chat_jid: chatJid, instance, ok: true });
    }
  } catch (err: any) {
    return trashDbError(err, 'تعذّر نقل المحادثات إلى السلة');
  }

  if (trashedJids.length > 0) {
    await writeAudit(auth.staffId, 'conversation.bulk_trash', 'conversation', trashedJids[0], {
      count: trashedJids.length,
      chat_jids: trashedJids.slice(0, 100),
    });
  }
  return NextResponse.json({ results });
}
