import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../../lib/pg';
import { requirePermission, requireStaff, writeAudit } from '../../../../../lib/serverAuth';
import { taskVisibleTo } from '../../../../../lib/tasks/permissions';
import { isUuidLike, sanitizeTagIds } from '../../../../../lib/tags/entityTags';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * وسوم المهمة (TAGS-V3) — مرتبطة فعلياً عبر hub.task_tags
 * (FK إلى hub.tasks وhub.hub_tags).
 * GET: موظف يرى المهمة — قائمة وسومها.
 * PUT: tasks.view + رؤية المهمة — استبدال كامل لمجموعة الوسوم.
 */
async function loadVisibleTask(id: string, auth: any) {
  const rows = await q(`select * from hub.tasks where id = $1`, [id]);
  const task = rows[0];
  if (!task) return null;
  const access = { staffId: auth.staffId, permissions: auth.permissions };
  if (!auth.isSuper && !taskVisibleTo(task, access)) return null;
  return task;
}

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  if (!isUuidLike(params.id)) {
    return NextResponse.json({ error: 'معرّف المهمة غير صالح' }, { status: 400 });
  }
  try {
    const task = await loadVisibleTask(params.id, auth);
    if (!task) return NextResponse.json({ error: 'المهمة غير موجودة' }, { status: 404 });
    const rows = await q<{ tag_id: string }>(
      `select tag_id from hub.task_tags where task_id = $1 order by created_at asc`,
      [params.id]
    );
    return NextResponse.json({ tag_ids: rows.map((r) => r.tag_id) });
  } catch (err: any) {
    console.error('[GET /api/tasks/[id]/tags]', err.message);
    return NextResponse.json({ error: 'تعذّر جلب وسوم المهمة' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requirePermission(req, 'tasks.view');
  if (auth instanceof NextResponse) return auth;
  if (!isUuidLike(params.id)) {
    return NextResponse.json({ error: 'معرّف المهمة غير صالح' }, { status: 400 });
  }
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const tagIds = sanitizeTagIds(body?.tag_ids).filter(isUuidLike);
  try {
    const task = await loadVisibleTask(params.id, auth);
    if (!task) return NextResponse.json({ error: 'المهمة غير موجودة' }, { status: 404 });
    if (tagIds.length > 0) {
      const valid = await q<{ id: string }>(
        `select id from hub.hub_tags where id = any($1::uuid[]) and kind is distinct from 'whatsapp' and is_active is distinct from false`,
        [tagIds]
      );
      if (valid.length !== tagIds.length) {
        return NextResponse.json({ error: 'بعض الوسوم غير موجودة أو غير نشطة' }, { status: 400 });
      }
    }
    await q(`delete from hub.task_tags where task_id = $1`, [params.id]);
    for (const tagId of tagIds) {
      await q(
        `insert into hub.task_tags (task_id, tag_id, created_by) values ($1, $2, $3) on conflict do nothing`,
        [params.id, tagId, auth.staffId]
      );
    }
    // R-0: تدقيق تحديث وسوم مهمة
    await writeAudit(auth.staffId, 'tasks.tags_update', 'task', params.id, { tag_ids: tagIds });
    return NextResponse.json({ tag_ids: tagIds });
  } catch (err: any) {
    console.error('[PUT /api/tasks/[id]/tags]', err.message);
    return NextResponse.json({ error: 'تعذّر حفظ وسوم المهمة' }, { status: 500 });
  }
}
