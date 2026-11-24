import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../lib/pg';

import { requireStaff, can, denyUnless } from '../../../lib/serverAuth';
import { notifyApprovers, decideRequest } from '../../../lib/requests/engine';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * C4 — إذن الرد من خط غير خط الوارد (نظام موافقة المدير):
 *
 * POST { action: 'request',  staff_id, line_id, chat_jid, reason? }
 *   → ينشئ طلباً معلقاً (type='line_reply' صراحة) + يخطر المعتمدين بالتوجيه الموحد
 *
 * GET  ?staff_id=...              → { granted: [line_id...] }              (للمنتقي في الصندوق)
 * GET  ?pending=1                 → { requests: [...] } مع أسماء           (لوحة المدير)
 *
 * POST { action: 'decide', request_id, decision: 'approved'|'rejected', decided_by }
 *   → ASSIGN-FIX: وكيل للمحرك الموحد (lib/requests/engine) — لا محرك قرار
 *     ثانٍ بعد اليوم؛ الاعتماد لم يعد ينشئ منح خط دائم في line_send_grants
 *     (المنح الدائم قرار إداري من إدارة تصاريح الخطوط، لا من بطاقات الطلبات).
 */

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const { searchParams } = new URL(req.url);
    const pending = searchParams.get('pending');
    const isApprover = can(auth, 'inbox.approve_access');
    const staffId = isApprover ? searchParams.get('staff_id') : auth.staffId;

    if (pending === '1') {
      { const d = denyUnless(auth, 'inbox.approve_access'); if (d) return d; }
      const rows = await q(
        `select r.id, r.chat_jid, r.reason, r.status, r.created_at,
                s.full_name as staff_name, l.title_ar as line_title, l.instance_name,
                c.display_name as contact_name
         from hub.line_send_requests r
         join hub.staff s on s.id = r.staff_id
         join hub.lines l on l.id = r.line_id
         left join hub.contacts c on c.wa_jid = r.chat_jid
         where r.status = 'pending'
         order by r.created_at desc
         limit 100`
      );
      return NextResponse.json({ requests: rows });
    }

    if (!staffId) {
      return NextResponse.json({ error: 'staff_id required' }, { status: 400 });
    }
    const rows = await q<{ line_id: string; instance_name: string }>(
      `select g.line_id, l.instance_name
       from hub.line_send_grants g
       join hub.lines l on l.id = g.line_id
       where g.staff_id = $1`,
      [staffId]
    );
    return NextResponse.json({ granted: rows.map((r) => r.instance_name) });
  } catch (err: any) {
    console.error('[line-grants GET]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json();

    // ─── طلب إذن من موظف ───
    if (body.action === 'request') {
      { const d = denyUnless(auth, 'inbox.request_access'); if (d) return d; }
      const { line_id, chat_jid, reason } = body;
      const staff_id = auth.staffId;
      if (!staff_id || !line_id || !chat_jid) {
        return NextResponse.json({ error: 'staff_id, line_id, chat_jid required' }, { status: 400 });
      }

      // طلب معلق لنفس (موظف، خط) موجود؟ لا تكرر
      const existing = await q<{ id: string }>(
        `select id from hub.line_send_requests where staff_id = $1 and line_id = $2 and status = 'pending' limit 1`,
        [staff_id, line_id]
      );
      if (existing.length > 0) {
        return NextResponse.json({ success: true, already_pending: true, request_id: existing[0].id });
      }

      const ins = await q<{ id: string }>(
        `insert into hub.line_send_requests (staff_id, type, line_id, chat_jid, reason)
         values ($1, 'line_reply', $2, $3, $4) returning id`,
        [staff_id, line_id, chat_jid, reason || null]
      );

      // إخطار المعتمدين بالتوجيه الموحد (مشرف الصندوق أولاً إن وُجد)
      const inboxRows = await q<{ inbox_id: string }>(
        `select inbox_id from hub.inbox_lines where line_id = $1 limit 1`,
        [line_id]
      ).catch(() => [] as any[]);
      await notifyApprovers({
        requestId: ins[0]?.id,
        type: 'line_reply',
        staffId: staff_id,
        lineId: line_id,
        chatJid: chat_jid || null,
        inboxId: inboxRows[0]?.inbox_id || null,
      });

      return NextResponse.json({ success: true, request_id: ins[0]?.id });
    }

    // ─── قرار المدير: وكيل للمحرك الموحد (ASSIGN-FIX) ───
    if (body.action === 'decide') {
      { const d = denyUnless(auth, 'inbox.approve_access'); if (d) return d; }
      const { request_id, decision } = body;
      if (!request_id || !['approved', 'rejected'].includes(decision)) {
        return NextResponse.json({ error: 'request_id and decision(approved|rejected) required' }, { status: 400 });
      }
      const result = await decideRequest({
        requestId: request_id,
        decision,
        decidedBy: auth.staffId || null,
      });
      return NextResponse.json(result.body, { status: result.status });
    }

    return NextResponse.json({ error: 'action must be request|decide' }, { status: 400 });
  } catch (err: any) {
    console.error('[line-grants POST]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
