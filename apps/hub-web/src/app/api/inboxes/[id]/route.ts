import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requireStaff, denyUnless } from '../../../../lib/serverAuth';
import { logPolicyEvent } from '../../../../lib/inboxPolicy';
import { DEFAULT_INBOX_COLOR, parseInboxPayload, staffExists, syncInboxLines, syncInboxTags, upsertInboxMembers } from '../../../../lib/inboxAdmin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * إدارة صندوق واحد (إعادة هيكلة إدارة الصناديق، المرحلة 1) — بديل API
 * لمسار hubDb.saveInbox/deleteInbox القديم (Supabase JS من المتصفح).
 *
 * PUT    /api/inboxes/[id] — تحديث كامل: name_ar / description /
 *        color_hex→color / filter_type (incl. 'tags') / supervisor_id
 *        (عند إرساله فقط) + مزامنة line_ids على hub.inbox_lines وtag_ids
 *        على hub.inbox_tags وmembers (upsert) على hub.inbox_access.
 * DELETE /api/inboxes/[id] — حذف الصندوق وفك روابطه صراحةً (خطوط/أعضاء/
 *        وسوم)؛ المحادثات لا تُمسّ إطلاقاً.
 * البوابة: inboxes.manage للاثنين، وتغيير المشرف يتطلب additionally
 * inbox.manage_supervisors. كل تغيير يُسجَّل حدث سياسات (+ تدقيق عام
 * بالكتابة المزدوجة داخل logPolicyEvent).
 */

interface InboxRowDb {
  id: string;
  name_ar: string;
  description: string | null;
  color: string | null;
  filter_type: string | null;
  supervisor_id: string | null;
}

async function loadInbox(id: string): Promise<InboxRowDb | null> {
  const rows = await q<InboxRowDb>(
    `select id, name_ar, description, color, filter_type, supervisor_id
     from hub.inboxes where id = $1::uuid limit 1`,
    [id]
  );
  return rows[0] ?? null;
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  { const d = denyUnless(auth, 'inboxes.manage'); if (d) return d; }
  try {
    const id = params.id;
    const before = await loadInbox(id);
    if (!before) return NextResponse.json({ error: 'الصندوق غير موجود' }, { status: 404 });

    const body = await req.json().catch(() => null);
    const parsed = parseInboxPayload(body);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    const p = parsed.value;

    const supervisorChanged =
      p.supervisorProvided && (p.supervisor_id ?? null) !== (before.supervisor_id ?? null);
    if (supervisorChanged) {
      { const d = denyUnless(auth, 'inbox.manage_supervisors'); if (d) return d; }
      if (p.supervisor_id && !(await staffExists(p.supervisor_id))) {
        return NextResponse.json({ error: 'المشرف المحدد ليس موظفاً نشطاً' }, { status: 400 });
      }
    }

    const after = {
      name_ar: p.name_ar ?? before.name_ar,
      description: p.description ?? before.description ?? '',
      color: p.color ?? before.color ?? DEFAULT_INBOX_COLOR,
      filter_type: p.filter_type ?? before.filter_type ?? 'all',
      supervisor_id: p.supervisorProvided ? p.supervisor_id ?? null : before.supervisor_id ?? null,
    };
    await q(
      `update hub.inboxes
       set name_ar = $2, description = $3, color = $4, filter_type = $5, supervisor_id = $6
       where id = $1::uuid`,
      [id, after.name_ar, after.description, after.color, after.filter_type, after.supervisor_id]
    );

    if (p.line_ids) await syncInboxLines(id, p.line_ids);
    if (p.tag_ids) await syncInboxTags(id, p.tag_ids);
    if (p.members && p.members.length > 0) await upsertInboxMembers(id, p.members);

    await logPolicyEvent({
      inboxId: id,
      actor: auth.staffId,
      action: 'inbox_update',
      details: {
        before: {
          name_ar: before.name_ar,
          description: before.description ?? '',
          color: before.color,
          filter_type: before.filter_type,
          supervisor_id: before.supervisor_id ?? null,
        },
        after,
        ...(p.line_ids ? { line_ids: p.line_ids } : {}),
        ...(p.tag_ids ? { tag_ids: p.tag_ids } : {}),
        ...(p.members ? { member_ids: p.members.map((m) => m.staff_id) } : {}),
      },
    });
    if (supervisorChanged) {
      await logPolicyEvent({
        inboxId: id,
        actor: auth.staffId,
        action: 'supervisor_change',
        details: { before: before.supervisor_id ?? null, after: after.supervisor_id },
      });
    }
    return NextResponse.json({ success: true, id });
  } catch (err: any) {
    console.error('[inboxes/[id] PUT]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  { const d = denyUnless(auth, 'inboxes.manage'); if (d) return d; }
  try {
    const id = params.id;
    const before = await loadInbox(id);
    if (!before) return NextResponse.json({ error: 'الصندوق غير موجود' }, { status: 404 });

    // الحدث يُسجَّل قبل الحذف: إن كان لسجل الأحداث قيد FK على الصندوق
    // فالإدراج بعده يفشل، وسجل التدقيق العام يبقى مضموناً بالازدواجية.
    await logPolicyEvent({
      inboxId: id,
      actor: auth.staffId,
      action: 'inbox_delete',
      details: { name_ar: before.name_ar, filter_type: before.filter_type, supervisor_id: before.supervisor_id ?? null },
    });

    // فكّ الروابط صراحةً ثم حذف الصندوق — المحادثات لا تُمسّ
    await q(`delete from hub.inbox_lines where inbox_id = $1::uuid`, [id]);
    await q(`delete from hub.inbox_access where inbox_id = $1::uuid`, [id]);
    await q(`delete from hub.inbox_tags where inbox_id = $1::uuid`, [id]);
    await q(`delete from hub.inboxes where id = $1::uuid`, [id]);

    return NextResponse.json({ success: true, id });
  } catch (err: any) {
    console.error('[inboxes/[id] DELETE]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
