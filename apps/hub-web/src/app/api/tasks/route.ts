import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../lib/pg';
import { requirePermission, can, writeAudit } from '../../../lib/serverAuth';
import { resolveScope, canAssignToOthers } from '../../../lib/tasks/permissions';
import { validateCreateTask, validateListQuery } from '../../../lib/tasks/validation';

export const dynamic = 'force-dynamic';

/**
 * مهام HUB-101 — قائمة وإنشاء.
 * الرؤية مفروضة في SQL نفسه: مدير الكل (tasks.manage_all) يرى الجميع،
 * وغيره يرى فقط ما أُسند إليه أو أنشأه — لا تسريب بين الموظفين.
 */
const SELECT = `
  select t.*, a.full_name as assignee_name, c.full_name as creator_name
    from hub.tasks t
    left join hub.staff a on a.id = t.assignee_id
    left join hub.staff c on c.id = t.creator_id`;

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'tasks.view');
  if (auth instanceof NextResponse) return auth;

  const sp = new URL(req.url).searchParams;
  const scopeCheck = resolveScope(sp.get('scope'), { staffId: auth.staffId, permissions: auth.permissions });
  if (!scopeCheck.ok) return NextResponse.json({ error: scopeCheck.error }, { status: 403 });

  const query = validateListQuery(sp);
  if (!query.ok) return NextResponse.json({ error: query.error }, { status: 400 });
  const f = query.value;

  const where: string[] = [];
  const params: any[] = [];
  const add = (sql: string, value: any) => {
    params.push(value);
    where.push(sql.replace('?', `$${params.length}`));
  };

  const manageAll = can(auth, 'tasks.manage_all') || can(auth, 'tasks.manage');
  if (scopeCheck.scope === 'all') {
    // مدير الكل — بلا قيد رؤية
  } else if (scopeCheck.scope === 'assigned_by_me') {
    add('t.creator_id = ?', auth.staffId);
    where.push('t.assignee_id is distinct from t.creator_id');
  } else {
    // mine: مسندة إليّ، أو أنشأتها بلا مسند إليه
    params.push(auth.staffId);
    where.push(`(t.assignee_id = $${params.length} or (t.creator_id = $${params.length} and t.assignee_id is null))`);
  }
  if (!manageAll && scopeCheck.scope === 'all') {
    // لا يحدث: resolveScope يرفض all لغير المدير
    where.push('false');
  }

  if (f.status) add('t.status = ?', f.status);
  if (f.due_from) add('t.due_at >= ?', f.due_from);
  if (f.due_to) add('t.due_at <= ?', f.due_to);
  if (f.conversation_id) add('t.conversation_id = ?', f.conversation_id);

  const whereSql = where.length ? ` where ${where.join(' and ')}` : '';
  try {
    const totalRows = await q<{ count: string }>(
      `select count(*)::text as count from hub.tasks t${whereSql}`,
      params
    );
    const total = Number(totalRows[0]?.count || 0);
    const rows = await q(
      `${SELECT}${whereSql} order by (t.status in ('done','cancelled')), t.due_at asc nulls last, t.created_at desc limit $${params.length + 1} offset $${params.length + 2}`,
      [...params, f.page_size, (f.page - 1) * f.page_size]
    );
    return NextResponse.json({ data: rows, total, page: f.page, page_size: f.page_size });
  } catch (err: any) {
    console.error('[tasks GET]', err?.message);
    return NextResponse.json({ error: 'تعذر تحميل المهام' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'tasks.create');
  if (auth instanceof NextResponse) return auth;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const valid = validateCreateTask(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  const input = valid.value;

  // إسناد المهمة لموظف آخر يتطلب صلاحية الإسناد
  const assigneeId = input.assignee_id ?? auth.staffId;
  if (
    assigneeId !== auth.staffId &&
    !auth.isSuper &&
    !canAssignToOthers({ staffId: auth.staffId, permissions: auth.permissions })
  ) {
    return NextResponse.json({ error: 'إسناد مهمة لموظف آخر يتطلب صلاحية إسناد المهام' }, { status: 403 });
  }

  try {
    const rows = await q(
      `insert into hub.tasks (title, description, status, priority, assignee_id, creator_id, due_at, conversation_id, contact_id)
       values ($1, $2, 'open', $3, $4, $5, $6, $7, $8)
       returning *`,
      [input.title, input.description, input.priority ?? 2, assigneeId, auth.staffId, input.due_at, input.conversation_id, input.contact_id]
    );
    const task = rows[0];
    await q(
      `insert into hub.task_events (task_id, actor_id, event, detail) values ($1, $2, 'created', $3::jsonb)`,
      [task.id, auth.staffId, JSON.stringify({ source: 'hub-101' })]
    ).catch((e: any) => console.error('[tasks event]', e?.message));
    await writeAudit(auth.staffId, 'task.create', 'task', task.id, { title: task.title });
    return NextResponse.json({ data: task }, { status: 201 });
  } catch (err: any) {
    console.error('[tasks POST]', err?.message);
    return NextResponse.json({ error: 'تعذر إنشاء المهمة' }, { status: 500 });
  }
}
