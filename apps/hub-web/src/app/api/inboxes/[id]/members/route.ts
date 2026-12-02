import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../../lib/pg';
import { requireStaff, denyUnless } from '../../../../../lib/serverAuth';
import { logPolicyEvent, canReadPolicy, getInboxSupervisorId } from '../../../../../lib/inboxPolicy';
import { UUID_RE, staffExists, upsertInboxMembers } from '../../../../../lib/inboxAdmin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * أعضاء صندوق واحد (إعادة هيكلة إدارة الصناديق، المرحلة 1) — كتابة مباشرة
 * على hub.inbox_access، بديلاً عن كتابات hubDb من المتصفح.
 * PUT    — upsert عضو واحد {staff_id, can_reply, can_assign}.
 * DELETE — إزالة عضو {staff_id} (جسم JSON — اتفاقية المستودع — أو
 *          ?staff_id= احتياطاً).
 * البوابة: inboxes.manage. كل تغيير يُسجَّل حدث سياسات (+ تدقيق عام
 * بالكتابة المزدوجة داخل logPolicyEvent).
 */

/**
 * GET — أعضاء الصندوق الحاليون مع علمَي الرد/الإسناد (إعادة هيكلة إدارة
 * الصناديق، المرحلة 2): نافذة إنشاء/تعديل الصندوق وتبويب «الموظفون
 * والوصول» يحتاجان الحالة الراهنة كاملة، ومسار السياسات يعيد الأعضاء
 * بلا الأعلام. بوابة القراءة نفسها سياسة الصندوق (canReadPolicy).
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const id = params.id;
    const supervisorId = await getInboxSupervisorId(id);
    if (supervisorId === undefined) {
      return NextResponse.json({ error: 'الصندوق غير موجود' }, { status: 404 });
    }
    if (!(await canReadPolicy(auth, id))) {
      return NextResponse.json({ error: 'لا تملك صلاحية عرض أعضاء هذا الصندوق' }, { status: 403 });
    }
    const members = await q(
      `select ia.staff_id, ia.can_reply, ia.can_assign, s.full_name, r.key as role_key
       from hub.inbox_access ia
       join hub.staff s on s.id = ia.staff_id
       left join hub.roles r on r.id = s.role_id
       where ia.inbox_id = $1::uuid
       order by s.full_name`,
      [id]
    );
    return NextResponse.json({ success: true, members });
  } catch (err: any) {
    console.error('[inboxes/[id]/members GET]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

async function inboxExists(id: string): Promise<boolean> {
  const rows = await q(`select 1 from hub.inboxes where id = $1::uuid limit 1`, [id]);
  return rows.length > 0;
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  { const d = denyUnless(auth, 'inboxes.manage'); if (d) return d; }
  try {
    const id = params.id;
    if (!(await inboxExists(id))) return NextResponse.json({ error: 'الصندوق غير موجود' }, { status: 404 });
    const body = await req.json().catch(() => null);
    const staffId = body?.staff_id;
    if (typeof staffId !== 'string' || !UUID_RE.test(staffId)) {
      return NextResponse.json({ error: 'معرف الموظف غير صالح' }, { status: 400 });
    }
    if (!(await staffExists(staffId))) {
      return NextResponse.json({ error: 'الموظف المحدد ليس موظفاً نشطاً' }, { status: 400 });
    }
    const member = {
      staff_id: staffId,
      can_reply: body?.can_reply !== false,
      can_assign: body?.can_assign === true,
    };
    const before = await q<{ can_reply: boolean; can_assign: boolean }>(
      `select can_reply, can_assign from hub.inbox_access where inbox_id = $1::uuid and staff_id = $2::uuid limit 1`,
      [id, staffId]
    );
    await upsertInboxMembers(id, [member]);
    await logPolicyEvent({
      inboxId: id,
      actor: auth.staffId,
      action: before.length > 0 ? 'member_update' : 'member_add',
      details: { staff_id: staffId, before: before[0] ?? null, after: { can_reply: member.can_reply, can_assign: member.can_assign } },
    });
    return NextResponse.json({ success: true, member });
  } catch (err: any) {
    console.error('[inboxes/[id]/members PUT]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  { const d = denyUnless(auth, 'inboxes.manage'); if (d) return d; }
  try {
    const id = params.id;
    if (!(await inboxExists(id))) return NextResponse.json({ error: 'الصندوق غير موجود' }, { status: 404 });
    const body = await req.json().catch(() => null);
    const staffId = body?.staff_id || new URL(req.url).searchParams.get('staff_id');
    if (typeof staffId !== 'string' || !UUID_RE.test(staffId)) {
      return NextResponse.json({ error: 'معرف الموظف غير صالح' }, { status: 400 });
    }
    const before = await q<{ can_reply: boolean; can_assign: boolean }>(
      `select can_reply, can_assign from hub.inbox_access where inbox_id = $1::uuid and staff_id = $2::uuid limit 1`,
      [id, staffId]
    );
    await q(`delete from hub.inbox_access where inbox_id = $1::uuid and staff_id = $2::uuid`, [id, staffId]);
    if (before.length > 0) {
      await logPolicyEvent({
        inboxId: id,
        actor: auth.staffId,
        action: 'member_remove',
        details: { staff_id: staffId, before: before[0] },
      });
    }
    return NextResponse.json({ success: true, staff_id: staffId, removed: before.length > 0 });
  } catch (err: any) {
    console.error('[inboxes/[id]/members DELETE]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
