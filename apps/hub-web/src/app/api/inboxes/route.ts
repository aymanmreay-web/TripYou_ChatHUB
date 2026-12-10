import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../lib/pg';

import { requireStaff, can, denyUnless } from '../../../lib/serverAuth';
import { logPolicyEvent } from '../../../lib/inboxPolicy';
import { DEFAULT_INBOX_COLOR, parseInboxPayload, staffExists, syncInboxLines, syncInboxTags, upsertInboxMembers } from '../../../lib/inboxAdmin';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/inboxes
 * إرجاع الصناديق المصرح بها فقط للمستخدم الحالي بناءً على جدول inbox_access ودور الموظف في قاعدة البيانات.
 * تستخدم اتصال Postgres المباشر (q) — نفس نمط conversations/notifications —
 * لأن مفتاح الخدمة (getSupabaseAdmin) كان ميتاً ويُفشل الطلب بصمت فلا يرى الموظف صناديقه.
 */
export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    // الهوية من الجلسة (لا من وسائط الطلب) — ولا استثناء لأي بريد بعينه
    const currentStaff = { id: auth.staffId, full_name: auth.fullName };
    const isSuperAdmin = auth.isSuper || can(auth, 'inboxes.manage') || can(auth, 'inbox.view_all');

    // 3. جلب جميع الصناديق النشطة وربط خطوطها (أسماء النسخ كما في الواجهة)
    const allRows = await q<any>(
      `select i.id, i.name_ar, i.description, i.color, i.filter_type, i.sort_order, i.supervisor_id,
              coalesce(array_agg(distinct l.instance_name) filter (where l.instance_name is not null), '{}') as line_instances,
              coalesce((select array_agg(it.tag_id) from hub.inbox_tags it where it.inbox_id = i.id), '{}') as tag_ids,
              (select count(*)::int from hub.inbox_access ia where ia.inbox_id = i.id) as staff_count
       from hub.inboxes i
       left join hub.inbox_lines il on il.inbox_id = i.id
       left join hub.lines l on l.id = il.line_id
       where coalesce(i.is_active, true)
       group by i.id
       order by i.sort_order nulls last, i.created_at`
    );

    // 4. الحظر الأمني: إذا لم يكن مسؤل نظام أعلى (Super Admin)، نفلتر حصراً بجدول inbox_access
    let allowed = allRows;
    if (!isSuperAdmin) {
      if (!currentStaff?.id) {
        // مستخدم غير معروف أو غير مسجل: لا يُعرض له أي صندوق افتراضياً
        allowed = [];
      } else {
        const accessRows = await q<{ inbox_id: string }>(
          `select inbox_id from hub.inbox_access where staff_id = $1::uuid`,
          [currentStaff.id]
        );
        const allowedIds = new Set(accessRows.map((a) => a.inbox_id));
        allowed = allRows.filter((ib: any) => allowedIds.has(ib.id));
      }
    }

    const result = allowed.map((ib: any) => ({
      id: ib.id,
      name_ar: ib.name_ar,
      description: ib.description || '',
      color_hex: ib.color || DEFAULT_INBOX_COLOR,
      filter_type: ib.filter_type || 'all',
      line_ids: ib.line_instances || [],
      supervisor_id: ib.supervisor_id || null,
      tag_ids: ib.tag_ids || [],
      staff_count: ib.staff_count ?? 0,
    }));

    return NextResponse.json({
      success: true,
      is_super_admin: isSuperAdmin,
      staff_name: currentStaff?.full_name || 'غير معروف',
      inboxes: result,
    });
  } catch (err: any) {
    console.error('[inboxes GET]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

/**
 * PATCH /api/inboxes — تعيين مشرف الصندوق (ASSIGN-FIX إصلاح 6، وبوابة
 * ASSIGN-C1): توجيه الطلبات ومستوى الرؤية يقرآن hub.inboxes.supervisor_id،
 * وهذا هو مسار الكتابة الوحيد له. التعيين نفسه قرار مدير أعلى (§12.6):
 * يُفرض بمفتاح inbox.manage_supervisors (super_only) — فلا أحد يعيّن
 * نفسه مشرفاً ليكسب كتابة السياسات. كل تغيير يُسجَّل supervisor_change
 * في سجل أحداث السياسات (§12.8-4).
 * Body: { id, supervisor_id: uuid | null } — null يلغي التعيين.
 */
export async function PATCH(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  { const d = denyUnless(auth, 'inbox.manage_supervisors'); if (d) return d; }
  try {
    const body = await req.json();
    const { id, supervisor_id } = body || {};
    if (!id) {
      return NextResponse.json({ error: 'معرف الصندوق مطلوب' }, { status: 400 });
    }
    if (supervisor_id !== null && supervisor_id !== undefined) {
      const ok = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(supervisor_id));
      if (!ok) {
        return NextResponse.json({ error: 'معرف المشرف غير صالح' }, { status: 400 });
      }
      const staff = await q<{ id: string }>(
        `select id from hub.staff where id = $1::uuid and status = 'active' limit 1`,
        [supervisor_id]
      );
      if (staff.length === 0) {
        return NextResponse.json({ error: 'المشرف المحدد ليس موظفاً نشطاً' }, { status: 400 });
      }
    }
    const before = await q<{ supervisor_id: string | null }>(
      `select supervisor_id from hub.inboxes where id = $1::uuid limit 1`,
      [id]
    );
    if (before.length === 0) {
      return NextResponse.json({ error: 'الصندوق غير موجود' }, { status: 404 });
    }
    const rows = await q<{ id: string; supervisor_id: string | null }>(
      `update hub.inboxes set supervisor_id = $2 where id = $1::uuid returning id, supervisor_id`,
      [id, supervisor_id ?? null]
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: 'الصندوق غير موجود' }, { status: 404 });
    }
    if ((before[0].supervisor_id ?? null) !== (rows[0].supervisor_id ?? null)) {
      await logPolicyEvent({
        inboxId: id,
        actor: auth.staffId,
        action: 'supervisor_change',
        details: { before: before[0].supervisor_id ?? null, after: rows[0].supervisor_id ?? null },
      });
    }
    // التدقيق العام يأتي من الكتابة المزدوجة داخل logPolicyEvent نفسه
    // (inbox.policy.supervisor_change) — لا كتابة writeAudit مباشرة هنا
    // حتى لا يتكرر صف التدقيق للحدث الواحد.
    return NextResponse.json({ success: true, inbox: rows[0] });
  } catch (err: any) {
    console.error('[inboxes PATCH]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

/**
 * POST /api/inboxes — إنشاء صندوق (إعادة هيكلة إدارة الصناديق، المرحلة 1).
 * البوابة: inboxes.manage، وضبط المشرف في الحمولة يتطلب additionally
 * inbox.manage_supervisors. نفس شكل حمولة PUT في [id]/route.ts زائد
 * members الابتدائية [{staff_id, can_reply, can_assign}].
 * يُسجَّل inbox_create في أحداث السياسات (+ التدقيق العام بالازدواجية).
 */
export async function POST(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  { const d = denyUnless(auth, 'inboxes.manage'); if (d) return d; }
  try {
    const body = await req.json().catch(() => null);
    const parsed = parseInboxPayload(body);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    const p = parsed.value;
    if (!p.name_ar) return NextResponse.json({ error: 'اسم الصندوق مطلوب' }, { status: 400 });
    if (p.supervisorProvided && p.supervisor_id) {
      { const d = denyUnless(auth, 'inbox.manage_supervisors'); if (d) return d; }
      if (!(await staffExists(p.supervisor_id))) {
        return NextResponse.json({ error: 'المشرف المحدد ليس موظفاً نشطاً' }, { status: 400 });
      }
    }
    const key = `inbox_${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
    const rows = await q<{ id: string }>(
      `insert into hub.inboxes (key, name_ar, description, color, filter_type, supervisor_id, sort_order)
       values ($1, $2, $3, $4, $5, $6,
               coalesce((select max(sort_order) from hub.inboxes), 0) + 1)
       returning id`,
      [key, p.name_ar, p.description ?? '', p.color ?? DEFAULT_INBOX_COLOR, p.filter_type ?? 'all', p.supervisor_id ?? null]
    );
    const id = rows[0].id;
    if (p.line_ids) await syncInboxLines(id, p.line_ids);
    if (p.tag_ids) await syncInboxTags(id, p.tag_ids);
    if (p.members && p.members.length > 0) await upsertInboxMembers(id, p.members);
    await logPolicyEvent({
      inboxId: id,
      actor: auth.staffId,
      action: 'inbox_create',
      details: {
        name_ar: p.name_ar,
        filter_type: p.filter_type ?? 'all',
        supervisor_id: p.supervisor_id ?? null,
        line_ids: p.line_ids ?? [],
        tag_ids: p.tag_ids ?? [],
        member_ids: (p.members ?? []).map((m) => m.staff_id),
      },
    });
    return NextResponse.json({ success: true, id });
  } catch (err: any) {
    console.error('[inboxes POST]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
