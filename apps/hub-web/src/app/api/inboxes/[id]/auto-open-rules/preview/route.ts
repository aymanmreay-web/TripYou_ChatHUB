import { NextRequest, NextResponse } from 'next/server';
import { requireStaff } from '../../../../../../lib/serverAuth';
import { q } from '../../../../../../lib/pg';
import { canReadPolicy, getInboxSupervisorId } from '../../../../../../lib/inboxPolicy';
import { filtersMatch, scheduleActive, type ConvFacts, type RuleFilters, type RuleSchedule } from '../../../../../../lib/autoOpen';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * ASSIGN-C2 (Q-024) — معاينة حية لمنشئ القواعد (§12.7): عدد المحادثات
 * الحالية المطابقة لمرشحات مسودة القاعدة، محسوب خادمياً من الجداول
 * الحقيقية — لا أرقام مخترعة. الجدولة تُعاد كحالة «نشطة الآن؟» منفصلة.
 * POST body: { filters, schedule? }
 */

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const supervisorId = await getInboxSupervisorId(params.id);
    if (supervisorId === undefined) return NextResponse.json({ error: 'الصندوق غير موجود' }, { status: 404 });
    if (!(await canReadPolicy(auth, params.id))) {
      return NextResponse.json({ error: 'لا تملك صلاحية معاينة قواعد هذا الصندوق' }, { status: 403 });
    }
    const body = await req.json().catch(() => null);
    const filters: RuleFilters = (body && typeof body.filters === 'object' && body.filters) || {};
    const schedule: RuleSchedule = (body && typeof body.schedule === 'object' && body.schedule) || {};

    const convs = await q<ConvFacts & { contact_id: string | null }>(
      `select c.id, c.chat_jid, c.line_id, c.is_group, c.assigned_staff_id, c.status, c.contact_id
       from hub.conversations c
       join hub.inbox_lines il on il.line_id = c.line_id
       where il.inbox_id = $1
       order by c.updated_at desc
       limit 1000`,
      [params.id]
    );

    let count = 0;
    const sample: string[] = [];
    const needsTags = Array.isArray(filters.tag_ids) && filters.tag_ids.length > 0;
    for (const conv of convs) {
      let tagIds = new Set<string>();
      if (needsTags) {
        const ct = await q<{ tag_id: string }>(`select tag_id from hub.conversation_tags where conversation_id = $1`, [conv.id]);
        tagIds = new Set(ct.map((r) => r.tag_id));
        if (conv.contact_id) {
          const kt = await q<{ tag_id: string }>(`select tag_id from hub.contact_tags where contact_id = $1`, [conv.contact_id]);
          kt.forEach((r) => tagIds.add(r.tag_id));
        }
      }
      if (filtersMatch(filters, conv, tagIds)) {
        count++;
        if (sample.length < 10) sample.push(conv.chat_jid);
      }
    }

    return NextResponse.json({
      success: true,
      count,
      scanned: convs.length,
      schedule_active_now: scheduleActive(schedule, new Date()),
      sample_chat_jids: sample,
    });
  } catch (err: any) {
    console.error('[auto-open preview]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
