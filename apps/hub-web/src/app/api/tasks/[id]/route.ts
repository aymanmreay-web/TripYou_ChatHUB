import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requirePermission, writeAudit } from '../../../../lib/serverAuth';
import { canEditTask, canCancelTask, taskVisibleTo } from '../../../../lib/tasks/permissions';
import { validatePatchTask, isUuid } from '../../../../lib/tasks/validation';

export const dynamic = 'force-dynamic';

/**
 * مهام HUB-101 — تعديل وإلغاء منطقي لمهمة واحدة.
 * PATCH: إتمام / إعادة فتح / تغيير الحالة / الموعد / الإسناد / العنوان / الأولوية.
 * DELETE: إلغاء منطقي فقط (status=cancelled) — لا حذف فعلي أبداً.
 * ملاحظة: لا توجد أعمدة completed_at/completed_by بعد؛ الإتمام يُسجَّل في task_events
 * إلى أن يطبّق المنسق مقترح coordination/proposals/HUB-101.md.
 */

async function loadVisibleTask(id: string, auth: any) {
  const rows = await q(`select * from hub.tasks where id = $1`, [id]);
  const task = rows[0];
  if (!task) return { error: NextResponse.json({ error: 'المهمة غير موجودة' }, { status: 404 }) };
  const access = { staffId: auth.staffId, permissions: auth.permissions };
  if (!auth.isSuper && !taskVisibleTo(task, access)) {
    // لا نكشف وجود مهمة لا يملك رؤيتها
    return { error: NextResponse.json({ error: 'المهمة غير موجودة' }, { status: 404 }) };
  }
  return { task, access };
}

async function logEvent(taskId: string, actorId: string, event: string, detail: Record<string, unknown>) {
  await q(`insert into hub.task_events (task_id, actor_id, event, detail) values ($1, $2, $3, $4::jsonb)`, [
    taskId,
    actorId,
    event,
    JSON.stringify(detail),
  ]).catch((e: any) => console.error('[tasks event]', e?.message));
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requirePermission(req, 'tasks.view');
  if (auth instanceof NextResponse) return auth;
  if (!isUuid(params.id)) return NextResponse.json({ error: 'معرّف المهمة غير صالح' }, { status: 400 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const valid = validatePatchTask(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  const patch = valid.value;

  try {
    const { task, access, error } = await loadVisibleTask(params.id, auth);
    if (error) return error;

    const changingAssignee = patch.assignee_id !== undefined && patch.assignee_id !== task.assignee_id;
    if (
      !auth.isSuper &&
      !canEditTask(task, access, changingAssignee ? { changingAssigneeTo: patch.assignee_id } : {})
    ) {
      return NextResponse.json({ error: 'لا تملك صلاحية تعديل هذه المهمة' }, { status: 403 });
    }
    if (changingAssignee && patch.assignee_id !== null && patch.assignee_id !== auth.staffId && !auth.isSuper) {
      // التحقق الدقيق لصلاحية الإسناد تم داخل canEditTask
    }

    const sets: string[] = [];
    const values: any[] = [];
    const addSet = (col: string, value: any) => {
      values.push(value);
      sets.push(`${col} = $${values.length}`);
    };
    if (patch.title !== undefined) addSet('title', patch.title);
    if (patch.description !== undefined) addSet('description', patch.description);
    if (patch.status !== undefined) addSet('status', patch.status);
    if (patch.priority !== undefined) addSet('priority', patch.priority);
    if (patch.assignee_id !== undefined) addSet('assignee_id', patch.assignee_id);
    if (patch.due_at !== undefined) addSet('due_at', patch.due_at);
    sets.push('updated_at = now()');
    values.push(params.id);

    const rows = await q(
      `update hub.tasks set ${sets.join(', ')} where id = $${values.length} returning *`,
      values
    );
    const updated = rows[0];

    const event =
      patch.status === 'done' && task.status !== 'done'
        ? 'completed'
        : patch.status !== undefined && patch.status !== task.status
          ? 'status_changed'
          : changingAssignee
            ? 'assigned'
            : 'updated';
    await logEvent(params.id, auth.staffId, event, { from: task.status, to: updated.status, patch: Object.keys(patch) });
    await writeAudit(auth.staffId, 'task.update', 'task', params.id, { event });
    return NextResponse.json({ data: updated });
  } catch (err: any) {
    console.error('[tasks PATCH]', err?.message);
    return NextResponse.json({ error: 'تعذر تعديل المهمة' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requirePermission(req, 'tasks.view');
  if (auth instanceof NextResponse) return auth;
  if (!isUuid(params.id)) return NextResponse.json({ error: 'معرّف المهمة غير صالح' }, { status: 400 });

  try {
    const { task, access, error } = await loadVisibleTask(params.id, auth);
    if (error) return error;
    if (!auth.isSuper && !canCancelTask(task, access)) {
      return NextResponse.json({ error: 'إلغاء المهمة متاح لمنشئها أو لمدير المهام فقط' }, { status: 403 });
    }
    const rows = await q(
      `update hub.tasks set status = 'cancelled', updated_at = now() where id = $1 returning *`,
      [params.id]
    );
    await logEvent(params.id, auth.staffId, 'cancelled', { from: task.status });
    await writeAudit(auth.staffId, 'task.cancel', 'task', params.id, {});
    return NextResponse.json({ data: rows[0] });
  } catch (err: any) {
    console.error('[tasks DELETE]', err?.message);
    return NextResponse.json({ error: 'تعذر إلغاء المهمة' }, { status: 500 });
  }
}
