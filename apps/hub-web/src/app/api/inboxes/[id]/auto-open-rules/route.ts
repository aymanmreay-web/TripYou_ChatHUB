import { NextRequest, NextResponse } from 'next/server';
import { requireStaff } from '../../../../../lib/serverAuth';
import { q } from '../../../../../lib/pg';
import { canReadPolicy, getInboxSupervisorId, logPolicyEvent, policyWriteDenial } from '../../../../../lib/inboxPolicy';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * ASSIGN-C2 (Q-024) — قواعد الفتح التلقائي لصندوق (§12.3).
 * GET  — قائمة القواعد (قراءة السياسة: مدير أعلى/مشرف/عضو).
 * POST — إنشاء قاعدة (كتابة قسم auto_open: مفتاح inbox.policy_auto_open
 *        + مشرف الصندوق المسجّل أو مدير أعلى — فرض inboxPolicy نفسه).
 */

const MODES = ['read', 'participate', 'participate_reply'];
const AUDIENCE_TYPES = ['all', 'roles', 'staff', 'trainees'];

export function validateRuleBody(body: any): string | null {
  if (!body || typeof body !== 'object') return 'جسم القاعدة مطلوب';
  if (typeof body.name !== 'string' || body.name.trim() === '') return 'اسم القاعدة مطلوب';
  if (body.mode !== undefined && !MODES.includes(body.mode)) return 'أثر القاعدة غير صالح — القيم: read / participate / participate_reply';
  if (body.audience !== undefined) {
    const a = body.audience;
    if (!a || typeof a !== 'object' || !AUDIENCE_TYPES.includes(a.type)) return 'نوع جمهور القاعدة غير صالح';
    if (a.type === 'roles' && !Array.isArray(a.role_keys)) return 'جمهور الأدوار يتطلب role_keys';
    if (a.type === 'staff' && !Array.isArray(a.staff_ids)) return 'جمهور الموظفين يتطلب staff_ids';
  }
  if (body.filters !== undefined && (typeof body.filters !== 'object' || Array.isArray(body.filters))) return 'مرشحات القاعدة غير صالحة';
  if (body.schedule !== undefined && (typeof body.schedule !== 'object' || Array.isArray(body.schedule))) return 'جدولة القاعدة غير صالحة';
  if (body.grant_ttl_hours !== undefined && body.grant_ttl_hours !== null && (!Number.isInteger(body.grant_ttl_hours) || body.grant_ttl_hours < 1)) {
    return 'مدة المنح بالساعات يجب أن تكون عدداً صحيحاً موجباً أو فارغة (حتى الحل)';
  }
  if (body.priority !== undefined && !Number.isInteger(body.priority)) return 'أولوية القاعدة يجب أن تكون عدداً صحيحاً';
  return null;
}

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const supervisorId = await getInboxSupervisorId(params.id);
    if (supervisorId === undefined) return NextResponse.json({ error: 'الصندوق غير موجود' }, { status: 404 });
    if (!(await canReadPolicy(auth, params.id))) {
      return NextResponse.json({ error: 'لا تملك صلاحية عرض قواعد هذا الصندوق' }, { status: 403 });
    }
    const rules = await q(
      `select * from hub.inbox_auto_open_rules where inbox_id = $1 order by priority desc, created_at asc`,
      [params.id]
    );
    return NextResponse.json({ success: true, rules });
  } catch (err: any) {
    console.error('[auto-open rules GET]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json().catch(() => null);
    const invalid = validateRuleBody(body);
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });
    const supervisorId = await getInboxSupervisorId(params.id);
    const denial = policyWriteDenial(auth, 'auto_open', supervisorId);
    if (denial) return NextResponse.json({ error: denial }, { status: supervisorId === undefined ? 404 : 403 });

    const rows = await q<any>(
      `insert into hub.inbox_auto_open_rules
         (inbox_id, name, enabled, mode, audience, filters, schedule, grant_ttl_hours, first_responder, first_responder_opts, priority, created_by)
       values ($1::uuid, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8, $9, $10::jsonb, $11, $12::uuid)
       returning *`,
      [
        params.id,
        body.name.trim(),
        body.enabled === true,
        body.mode || 'read',
        JSON.stringify(body.audience || { type: 'all' }),
        JSON.stringify(body.filters || {}),
        JSON.stringify(body.schedule || {}),
        body.grant_ttl_hours ?? null,
        body.first_responder === true,
        JSON.stringify(body.first_responder_opts || {}),
        body.priority ?? 0,
        auth.staffId,
      ]
    );
    await logPolicyEvent({
      inboxId: params.id,
      ruleId: rows[0].id,
      actor: auth.staffId,
      action: 'policy_change',
      details: { section: 'auto_open', op: 'create', after: { name: rows[0].name, mode: rows[0].mode, enabled: rows[0].enabled } },
    });
    return NextResponse.json({ success: true, rule: rows[0] });
  } catch (err: any) {
    console.error('[auto-open rules POST]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
