import { NextRequest, NextResponse } from 'next/server';
import { requireStaff } from '../../../../../lib/serverAuth';
import { q } from '../../../../../lib/pg';
import { canReadPolicy, getInboxSupervisorId } from '../../../../../lib/inboxPolicy';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * ASSIGN-C3 (Q-024) — سجل أحداث سياسات صندوق (§12.7 «سجل الأحداث»):
 * كل فعل آلي وتغيير سياسة من hub.inbox_policy_events، للقراءة بنطاق
 * قراءة السياسة نفسه (مدير أعلى/مشرف/عضو).
 */

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const supervisorId = await getInboxSupervisorId(params.id);
    if (supervisorId === undefined) return NextResponse.json({ error: 'الصندوق غير موجود' }, { status: 404 });
    if (!(await canReadPolicy(auth, params.id))) {
      return NextResponse.json({ error: 'لا تملك صلاحية عرض سجل هذا الصندوق' }, { status: 403 });
    }
    const limitRaw = Number(new URL(req.url).searchParams.get('limit') || 100);
    const limit = Number.isFinite(limitRaw) ? Math.min(200, Math.max(1, Math.floor(limitRaw))) : 100;
    const events = await q(
      `select id, inbox_id, rule_id, chat_jid, actor, action, details, created_at
       from hub.inbox_policy_events where inbox_id = $1
       order by created_at desc limit $2`,
      [params.id, limit]
    );
    return NextResponse.json({ success: true, events });
  } catch (err: any) {
    console.error('[policy events GET]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
