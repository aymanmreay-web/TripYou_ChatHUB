import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../lib/pg';

import { requireStaff, can, denyUnless, writeAudit } from '../../../lib/serverAuth';
import { logPolicyEvent } from '../../../lib/inboxPolicy';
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
      `select i.id, i.name_ar, i.color, i.filter_type, i.sort_order, i.supervisor_id,
              coalesce(array_agg(distinct l.instance_name) filter (where l.instance_name is not null), '{}') as line_instances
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
      color_hex: ib.color || '#8b5cf6',
      filter_type: ib.filter_type || 'all',
      line_ids: ib.line_instances || [],
      supervisor_id: ib.supervisor_id || null,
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
    // R-0: تدقيق تحديث صندوق (تعيين المشرف)
    await writeAudit(auth.staffId, 'inboxes.update', 'inbox', id, {
      supervisor_id: rows[0].supervisor_id ?? null,
      supervisor_changed: (before[0].supervisor_id ?? null) !== (rows[0].supervisor_id ?? null),
    });
    return NextResponse.json({ success: true, inbox: rows[0] });
  } catch (err: any) {
    console.error('[inboxes PATCH]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
