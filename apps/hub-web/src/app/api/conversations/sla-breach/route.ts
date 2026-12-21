import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requirePermission, writeAudit } from '../../../../lib/serverAuth';
import { denyConversation } from '../../../../lib/access';
import { isSlaBreached } from '../../../../lib/inbox/slaBreach';
import { notifyStaffIds } from '../../../../lib/webhookHandlers/notify';

export const dynamic = 'force-dynamic';

/**
 * P9: تصعيد SLA عند التجاوز — يُستدعى من عدّاد المحادثة المفتوحة عند أول
 * مشاهدة لحالة حرجة. التحقق كله خادمي (آخر رسالة عميل + أحدث اتجاه +
 * حالة المحادثة) والادّعاء ذرّي: تحديث مشروط واحد يمنع أي إبلاغ مكرر
 * لنافذة الانتظار نفسها، حتى مع تعدد المتصفحات/الموظفين المشاهِدين.
 * الإبلاغ للمشرفين والمدير الأعلى (أدوار sales_lead/super_admin) بنوع
 * 'sla_breach' عبر كاتب الإشعارات المعزول الفشل.
 *
 * يعتمد على عمود 0019 ‏(sla_breach_notified_at): قبل تطبيق الترحيل يردّ
 * المسار بهدوء { escalated: false, pending_migration: true } فلا يتعطل
 * أي شيء — ويبدأ التصعيد فعلياً فور التطبيق.
 */
export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid json' }, { status: 400 });
  }
  const chatJid = String(body?.chat_jid || '');
  const instance = String(body?.instance || '');
  if (!chatJid || !instance) {
    return NextResponse.json({ error: 'chat_jid and instance are required' }, { status: 400 });
  }
  const d = await denyConversation(auth, chatJid, instance, 'read');
  if (d) return d;

  try {
    const rows = await q<{
      id: string;
      status: string;
      title: string | null;
      last_customer_message_at: string | null;
      sla_breach_notified_at: string | null;
      last_direction: 'in' | 'out' | null;
    }>(
      `select c.id, c.status, c.title, c.last_customer_message_at, c.sla_breach_notified_at,
              (select m.direction from hub.messages m
                where m.conversation_id = c.id
                order by m.created_at desc limit 1) as last_direction
         from hub.conversations c
         join hub.lines l on l.id = c.line_id
        where c.chat_jid = $1 and l.instance_name = $2
        limit 1`,
      [chatJid, instance]
    );
    const conv = rows[0];
    if (!conv) return NextResponse.json({ ok: true, escalated: false });

    const breached = isSlaBreached({
      status: conv.status as any,
      lastCustomerMessageAt: conv.last_customer_message_at,
      lastDirection: conv.last_direction,
      notifiedAt: conv.sla_breach_notified_at,
    });
    if (!breached) return NextResponse.json({ ok: true, escalated: false });

    // ادّعاء ذرّي: من يحدّث أولاً وحده يُبلّغ (نفس شرط النافذة في القرار)
    const claimed = await q<{ id: string }>(
      `update hub.conversations set sla_breach_notified_at = now()
        where id = $1
          and (sla_breach_notified_at is null or sla_breach_notified_at < last_customer_message_at)
        returning id`,
      [conv.id]
    );
    if (claimed.length === 0) return NextResponse.json({ ok: true, escalated: false });

    // spec B: أثر تدقيقي للتجاوز يظهر في سجل نشاط المحادثة — writeAudit
    // معزول الفشل داخلياً فلا يكسر التصعيد أبداً.
    await writeAudit(auth.staffId, 'conversation.sla_breach', 'conversation', chatJid, {
      chat_jid: chatJid,
      instance,
    });

    const supervisors = await q<{ id: string }>(
      `select distinct s.id from hub.staff s
         join hub.roles r on r.id = s.role_id
        where s.status = 'active' and r.key in ('super_admin', 'sales_lead')`
    );
    if (supervisors.length > 0) {
      await notifyStaffIds(
        supervisors.map((s) => s.id),
        {
          kind: 'sla_breach',
          title: `تجاوز SLA — محادثة بلا رد منذ أكثر من 10 دقائق`,
          body: conv.title || chatJid,
          chatJid,
          instanceName: instance,
        }
      );
    }
    return NextResponse.json({ ok: true, escalated: true });
  } catch (err: any) {
    // قبل تطبيق ترحيل 0019 العمود غير موجود — ردّ هادئ بلا تصعيد وبلا كسر
    if (/sla_breach_notified_at/.test(String(err?.message || ''))) {
      return NextResponse.json({ ok: true, escalated: false, pending_migration: true });
    }
    console.error('[sla-breach POST]', err?.message);
    return NextResponse.json({ error: 'تعذر فحص تصعيد SLA' }, { status: 500 });
  }
}
