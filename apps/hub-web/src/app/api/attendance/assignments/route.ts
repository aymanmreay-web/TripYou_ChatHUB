import { NextRequest, NextResponse } from 'next/server';
import { requireAny, requireStaff, writeAudit } from '../../../../lib/serverAuth';
import {
  FeatureOffError,
  createAssignment,
  deleteAssignment,
  listAssignments,
  listTemplates,
  updateAssignment,
} from '../../../../lib/attendance/server';
import { findOverlaps } from '../../../../lib/attendance/engine';
import { validateAssignmentInput } from '../../../../lib/attendance/templates';

export const dynamic = 'force-dynamic';

/**
 * إسنادات الورديات (ATT-1) — تعدد الإسنادات بلا سقف، ولكل إسناد أيامه
 * وتخصيصه الذي يغلب القالب. التعارض في نفس اليوم والساعة يُكشف قبل
 * الحفظ: أول POST يعيد 422 بقائمة التعارضات، والواجهة تسأل المدير بـ
 * ask() ثم تعيد الإرسال بـ acknowledge_overlap=true إن أصرّ.
 * التخزين hub.staff_shift_assignments (مقترح ATT-1) — قبل تطبيقه حالة
 * «غير مفعّلة بعد» عربية، لا انهيار.
 */
const FEATURE_OFF_BODY = {
  error: 'الورديات غير مفعّلة بعد — بانتظار تطبيق مقترح قاعدة البيانات ATT-1',
  feature_off: 'shifts',
};

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  const staffId = req.nextUrl.searchParams.get('staff_id') || undefined;
  try {
    return NextResponse.json({ data: await listAssignments(staffId) });
  } catch (err) {
    if (err instanceof FeatureOffError) {
      return NextResponse.json({ data: [], feature_off: 'shifts' });
    }
    console.error('[attendance assignments GET]', (err as any)?.message);
    return NextResponse.json({ error: 'تعذر تحميل الإسنادات' }, { status: 500 });
  }
}

async function overlapGate(
  candidate: { id: string; staff_id: string; template_id: string; days: number[]; override: any; active_from: string | null; active_to: string | null },
  excludeId: string | null
) {
  const [templates, all] = await Promise.all([listTemplates(), listAssignments(candidate.staff_id)]);
  const others = all.filter((a) => a.id !== excludeId);
  return findOverlaps(templates, [...others, candidate as any]);
}

export async function POST(req: NextRequest) {
  const auth = await requireAny(req, ['staff.manage']);
  if (auth instanceof NextResponse) return auth;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const valid = validateAssignmentInput(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  try {
    if (body?.acknowledge_overlap !== true) {
      const warnings = await overlapGate({ id: '__new__', ...valid.value }, null);
      if (warnings.length) {
        return NextResponse.json(
          { error: 'يوجد تعارض بين هذا الإسناد وإسنادات قائمة لنفس الموظف', overlaps: warnings },
          { status: 422 }
        );
      }
    }
    const created = await createAssignment(valid.value, auth.staffId);
    await writeAudit(auth.staffId, 'attendance.assignment.create', 'staff', valid.value.staff_id, {
      assignment_id: created.id,
      template_id: created.template_id,
      days: created.days,
    });
    return NextResponse.json({ data: created });
  } catch (err) {
    if (err instanceof FeatureOffError) return NextResponse.json(FEATURE_OFF_BODY, { status: 503 });
    console.error('[attendance assignments POST]', (err as any)?.message);
    return NextResponse.json({ error: 'تعذر إنشاء الإسناد' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAny(req, ['staff.manage']);
  if (auth instanceof NextResponse) return auth;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const id = typeof body?.id === 'string' ? body.id : '';
  if (!id) return NextResponse.json({ error: 'معرّف الإسناد مطلوب' }, { status: 400 });
  const valid = validateAssignmentInput(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  try {
    if (body?.acknowledge_overlap !== true) {
      const warnings = await overlapGate({ id, ...valid.value }, id);
      if (warnings.length) {
        return NextResponse.json(
          { error: 'يوجد تعارض بين هذا الإسناد وإسنادات قائمة لنفس الموظف', overlaps: warnings },
          { status: 422 }
        );
      }
    }
    const updated = await updateAssignment(id, valid.value);
    if (!updated) return NextResponse.json({ error: 'الإسناد غير موجود' }, { status: 404 });
    await writeAudit(auth.staffId, 'attendance.assignment.update', 'staff', valid.value.staff_id, {
      assignment_id: id,
      template_id: updated.template_id,
      days: updated.days,
    });
    return NextResponse.json({ data: updated });
  } catch (err) {
    if (err instanceof FeatureOffError) return NextResponse.json(FEATURE_OFF_BODY, { status: 503 });
    console.error('[attendance assignments PATCH]', (err as any)?.message);
    return NextResponse.json({ error: 'تعذر تحديث الإسناد' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAny(req, ['staff.manage']);
  if (auth instanceof NextResponse) return auth;
  const id = req.nextUrl.searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'معرّف الإسناد مطلوب' }, { status: 400 });
  try {
    const removed = await deleteAssignment(id);
    if (!removed) return NextResponse.json({ error: 'الإسناد غير موجود' }, { status: 404 });
    await writeAudit(auth.staffId, 'attendance.assignment.delete', 'shift_assignment', id, {});
    return NextResponse.json({ data: { ok: true } });
  } catch (err) {
    if (err instanceof FeatureOffError) return NextResponse.json(FEATURE_OFF_BODY, { status: 503 });
    console.error('[attendance assignments DELETE]', (err as any)?.message);
    return NextResponse.json({ error: 'تعذر حذف الإسناد' }, { status: 500 });
  }
}
