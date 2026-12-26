import { NextRequest, NextResponse } from 'next/server';

import { q } from '../../../../lib/pg';
import { requirePermission } from '../../../../lib/serverAuth';
import { denyConversation } from '../../../../lib/access';
import { auditActivityLabel } from '../../../../lib/inbox/activityLog';

export const dynamic = 'force-dynamic';

/**
 * سجل نشاط المحادثة + خصائصها (محاكاة المالك — البند الأول):
 * الأحداث من hub.conversation_events (إسناد/حالة، كاتب R-0 فعّله
 * تطبيق 0024) ومن hub.audit_log (قفل/حذف/مسح...) ومن تاريخ إنشاء
 * المحادثة («بدأت المحادثة»)، مرتّبة تنازلياً، مع خصائص المحادثة:
 * عدد الرسائل وآخر نشاط والنوع وتاريخ البدء. لا أسماء خطوط إطلاقاً.
 * للمجموعات المدموجة العرض: تُجمع أحداث كل النسخ (نفس chat_jid).
 */
export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;
  const { searchParams } = new URL(req.url);
  const chatJid = searchParams.get('chat_jid') || '';
  if (!chatJid) {
    return NextResponse.json({ error: 'chat_jid مطلوب' }, { status: 400 });
  }
  try {
    const convs = await q<{
      id: string;
      created_at: string;
      is_group: boolean;
      instance_name: string | null;
      status: string | null;
    }>(
      `select c.id, c.created_at, c.is_group, c.status, l.instance_name
         from hub.conversations c
         left join hub.lines l on l.id = c.line_id
        where c.chat_jid = $1
        order by c.created_at asc`,
      [chatJid]
    );
    if (convs.length === 0) {
      return NextResponse.json({ error: 'المحادثة غير موجودة' }, { status: 404 });
    }
    const firstWithInstance = convs.find((c) => c.instance_name);
    if (firstWithInstance?.instance_name) {
      const denied = await denyConversation(auth, chatJid, firstWithInstance.instance_name, 'read');
      if (denied) return denied;
    }
    const convIds = convs.map((c) => c.id);

    // أحداث الإسناد/الحالة (قد يغيب الجدول في بيئات لم تُطبّق 0024 —
    // عندها نكمل ببقية المصادر بلا كسر)
    let convEvents: {
      id: string;
      event: string;
      actor_id: string | null;
      from_value: string | null;
      to_value: string | null;
      created_at: string;
      actor_name: string | null;
      from_name: string | null;
      to_name: string | null;
    }[] = [];
    try {
      convEvents = await q(
        `select e.id, e.event, e.actor_id, e.from_value, e.to_value, e.created_at,
                sa.full_name as actor_name,
                sf.full_name as from_name,
                st.full_name as to_name
           from hub.conversation_events e
           left join hub.staff sa on sa.id = e.actor_id
           left join hub.staff sf on sf.id::text = e.from_value
           left join hub.staff st on st.id::text = e.to_value
          where e.chat_jid = $1 or e.conversation_id = any($2::uuid[])
          order by e.created_at desc
          limit 60`,
        [chatJid, convIds]
      );
    } catch {
      convEvents = [];
    }

    // أحداث التدقيق المرتبطة بالمحادثة (هدفها chat_jid أو معرّف نسخة)
    let auditRows: { id: string; action: string; created_at: string; actor_name: string | null }[] = [];
    try {
      auditRows = await q(
        `select a.id, a.action, a.created_at, s.full_name as actor_name
           from hub.audit_log a
           left join hub.staff s on s.id = a.actor_id
          where a.target_type = 'conversation'
            and (a.target_id = $1 or a.target_id = any($2::text[]))
          order by a.created_at desc
          limit 40`,
        [chatJid, convIds]
      );
    } catch {
      auditRows = [];
    }

    const events: any[] = [];
    for (const e of convEvents) {
      const isStatus = ['status_changed', 'resolved', 'reopened'].includes(e.event);
      events.push({
        id: `ev-${e.id}`,
        kind: e.event,
        at: e.created_at,
        actor_name: e.actor_name,
        from_name: isStatus ? null : e.from_name,
        to_name: isStatus ? null : e.to_name,
        from_status: isStatus ? e.from_value : null,
        to_status: isStatus ? e.to_value : null,
      });
    }
    for (const a of auditRows) {
      const label = auditActivityLabel(a.action);
      if (!label) continue;
      events.push({
        id: `au-${a.id}`,
        kind: 'audit',
        at: a.created_at,
        actor_name: a.actor_name,
        audit_label: a.actor_name ? `${label} — ${a.actor_name}` : label,
      });
    }
    // «بدأت المحادثة» — أقدم نسخة (بلا اسم خط: قاعدة المالك)
    const startedAt = convs[0]?.created_at;
    if (startedAt) {
      events.push({ id: 'started', kind: 'started', at: startedAt });
    }
    events.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

    // الخصائص
    const stats = await q<{ n: number; last_at: string | null }>(
      `select count(*)::int as n, max(created_at) as last_at
         from hub.messages
        where chat_jid = $1
           or conversation_id = any($2::uuid[])
           or sender_jid = $1`,
      [chatJid, convIds]
    );
    return NextResponse.json({
      success: true,
      events: events.slice(0, 60),
      properties: {
        messageCount: stats[0]?.n ?? 0,
        lastActivityAt: stats[0]?.last_at ?? null,
        isGroup: !!convs[0]?.is_group,
        status: convs[0]?.status ?? null,
        createdAt: startedAt ?? null,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'failed' }, { status: 500 });
  }
}
