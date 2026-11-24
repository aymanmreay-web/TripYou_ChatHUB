import { NextRequest, NextResponse } from 'next/server';
import { requireStaff } from '../../../../../../lib/serverAuth';
import { q } from '../../../../../../lib/pg';
import { getInboxSupervisorId, logPolicyEvent, policyWriteDenial } from '../../../../../../lib/inboxPolicy';
import { validateRuleBody } from '../route';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * ASSIGN-C2 (Q-024) — تعديل/حذف قاعدة فتح (§12.3 + قاعدة التصادم د):
 * التعطيل يوقف المنح الجديد فوراً؛ وإنهاء المنح القائمة خيار صريح
 * (terminate_grants) يُسجَّل grant_expire لكل صف يُنهى.
 */

async function loadRule(inboxId: string, ruleId: string) {
  const rows = await q<any>(
    `select * from hub.inbox_auto_open_rules where id = $1 and inbox_id = $2 limit 1`,
    [ruleId, inboxId]
  );
  return rows[0] || null;
}

export async function PUT(req: NextRequest, { params }: { params: { id: string; ruleId: string } }) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') return NextResponse.json({ error: 'جسم القاعدة مطلوب' }, { status: 400 });
    const supervisorId = await getInboxSupervisorId(params.id);
    const denial = policyWriteDenial(auth, 'auto_open', supervisorId);
    if (denial) return NextResponse.json({ error: denial }, { status: supervisorId === undefined ? 404 : 403 });
    const before = await loadRule(params.id, params.ruleId);
    if (!before) return NextResponse.json({ error: 'القاعدة غير موجودة في هذا الصندوق' }, { status: 404 });
    const merged = { ...before, ...body };
    const invalid = validateRuleBody(merged);
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });

    const rows = await q<any>(
      `update hub.inbox_auto_open_rules
       set name = $3, enabled = $4, mode = $5, audience = $6::jsonb, filters = $7::jsonb, schedule = $8::jsonb,
           grant_ttl_hours = $9, first_responder = $10, first_responder_opts = $11::jsonb, priority = $12, updated_at = now()
       where id = $1 and inbox_id = $2
       returning *`,
      [
        params.ruleId,
        params.id,
        merged.name,
        merged.enabled === true,
        merged.mode || 'read',
        JSON.stringify(merged.audience || { type: 'all' }),
        JSON.stringify(merged.filters || {}),
        JSON.stringify(merged.schedule || {}),
        merged.grant_ttl_hours ?? null,
        merged.first_responder === true,
        JSON.stringify(merged.first_responder_opts || {}),
        merged.priority ?? 0,
      ]
    );

    // إنهاء فوري اختياري لمنح القاعدة القائمة (يُسجَّل لكل صف)
    let terminated = 0;
    if (body.terminate_grants === true) {
      const grants = await q<{ id: string; chat_jid: string; staff_id: string }>(
        `select p.id, c.chat_jid, p.staff_id from hub.conversation_participants p
         join hub.conversations c on c.id = p.conversation_id
         where p.rule_id = $1 and p.source = 'auto_rule' and p.removed_at is null`,
        [params.ruleId]
      );
      for (const g of grants) {
        await q(`update hub.conversation_participants set removed_at = now(), removed_by = $2 where id = $1`, [g.id, auth.staffId]);
        await logPolicyEvent({
          inboxId: params.id,
          ruleId: params.ruleId,
          chatJid: g.chat_jid,
          actor: auth.staffId,
          action: 'grant_expire',
          details: { staff_id: g.staff_id, reason: 'rule_terminated' },
        });
        terminated++;
      }
    }

    await logPolicyEvent({
      inboxId: params.id,
      ruleId: params.ruleId,
      actor: auth.staffId,
      action: 'policy_change',
      details: {
        section: 'auto_open',
        op: 'update',
        before: { name: before.name, mode: before.mode, enabled: before.enabled },
        after: { name: rows[0].name, mode: rows[0].mode, enabled: rows[0].enabled },
        terminated_grants: terminated,
      },
    });
    return NextResponse.json({ success: true, rule: rows[0], terminated_grants: terminated });
  } catch (err: any) {
    console.error('[auto-open rule PUT]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string; ruleId: string } }) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const supervisorId = await getInboxSupervisorId(params.id);
    const denial = policyWriteDenial(auth, 'auto_open', supervisorId);
    if (denial) return NextResponse.json({ error: denial }, { status: supervisorId === undefined ? 404 : 403 });
    const before = await loadRule(params.id, params.ruleId);
    if (!before) return NextResponse.json({ error: 'القاعدة غير موجودة في هذا الصندوق' }, { status: 404 });

    // صفوف المشاركين والأحداث تحمل rule_id بمفتاح أجنبي بلا حذف متسلسل —
    // قاعدة منحت يوماً لا تُحذف فيزيائياً كي لا تنكسر سلسلة التدقيق؛
    // تُعطَّل وتُنهى منحها من PUT بدلاً من ذلك.
    const history = await q<{ n: number }>(
      `select count(*)::int as n from hub.conversation_participants where rule_id = $1`,
      [params.ruleId]
    );
    if ((history[0]?.n || 0) > 0) {
      return NextResponse.json(
        { error: 'هذه القاعدة منحت مشاركات سابقاً وسجلّها جزء من سلسلة التدقيق — عطّلها وأنهِ منحها بدل حذفها' },
        { status: 409 }
      );
    }
    await q(`delete from hub.inbox_auto_open_rules where id = $1 and inbox_id = $2`, [params.ruleId, params.id]);
    await logPolicyEvent({
      inboxId: params.id,
      ruleId: null,
      actor: auth.staffId,
      action: 'policy_change',
      details: { section: 'auto_open', op: 'delete', before: { name: before.name, mode: before.mode, rule_id: params.ruleId } },
    });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[auto-open rule DELETE]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
