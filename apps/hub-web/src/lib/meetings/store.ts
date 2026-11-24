import { q } from '../pg';
import type { MeetingKind, MeetingMode, MeetingRow } from './model';

/**
 * مخزن الاجتماعات (VO-2) — كل حالة الاجتماعات في قاعدة البيانات
 * (hub.meetings + hub.meeting_participants + hub.meeting_deliveries)،
 * محسوبة خادمياً؛ لا حالة محلية ولا وهمية في أي طبقة.
 *
 * يعتمد على هجرة 0017 (مقترح Q-030). قبل تطبيقها ترفع الاستعلامات
 * أخطاء أعمدة/جداول مفقودة — تلتقطها المسارات عبر vo2NotApplied
 * وتردّ 503 بعربية نظيفة تسمّي المقترح (لا نص Postgres خام أبداً)،
 * ويتفعّل كل شيء فور التطبيق دون نشر جديد (نمط Q-012/Q-018).
 */

/** هل الخطأ سببه أن هجرة 0017 (Q-030) لم تُطبَّق بعد؟ */
export function vo2NotApplied(err: any): boolean {
  const code = err?.code || '';
  return code === '42703' || code === '42P01';
}

export const VO2_NOT_APPLIED_MSG = 'قسم الاجتماعات بانتظار تطبيق مقترح قاعدة البيانات Q-030 على الخادم — لم يُحفظ شيء';

export async function audit(actorId: string | null, action: string, meetingId: string, detail: Record<string, unknown> = {}): Promise<void> {
  try {
    await q(
      `insert into hub.audit_log (actor_id, action, target_type, target_id, detail) values ($1,$2,'meeting',$3,$4)`,
      [actorId, action, meetingId, JSON.stringify(detail)]
    );
  } catch {
    /* التدقيق لا يكسر الوظيفة أبداً */
  }
}

async function notify(staffId: string, title: string, body: string): Promise<void> {
  try {
    await q(
      `insert into hub.notifications (staff_id, kind, title, body, link) values ($1,'meeting_invite',$2,$3,'/module/meetings')`,
      [staffId, title, body]
    );
  } catch {
    /* الإشعار لا يكسر الإنشاء */
  }
}

const MEETING_COLS = `m.id, m.title, m.starts_at, m.ends_at, m.kind, m.mode,
  m.organizer_id, m.contact_id, m.conversation_id, m.cancelled_at, m.ended_at, m.created_at`;

/** اجتماعات موظف (منظّماً أو مدعواً) ضمن مدى زمني — للحزام/التقويم. */
export async function listForStaff(staffId: string, fromIso: string, toIso: string): Promise<MeetingRow[]> {
  const rows = await q<any>(
    `select ${MEETING_COLS}, o.full_name as organizer_name,
            p.role as my_role
       from hub.meetings m
       join hub.meeting_participants p on p.meeting_id = m.id and p.staff_id = $1
       left join hub.staff o on o.id = m.organizer_id
      where m.starts_at < $3 and m.ends_at > $2
      order by m.starts_at asc`,
    [staffId, fromIso, toIso]
  );
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const parts = await q<any>(
    `select mp.meeting_id, mp.staff_id, s.full_name, mp.role, mp.joined_at
       from hub.meeting_participants mp join hub.staff s on s.id = mp.staff_id
      where mp.meeting_id = any($1::uuid[])
      order by mp.role desc, s.full_name asc`,
    [ids]
  );
  const byMeeting = new Map<string, any[]>();
  parts.forEach((p) => {
    const arr = byMeeting.get(p.meeting_id) || [];
    arr.push({ staff_id: p.staff_id, full_name: p.full_name, role: p.role, joined_at: p.joined_at });
    byMeeting.set(p.meeting_id, arr);
  });
  return rows.map((r) => ({ ...r, participants: byMeeting.get(r.id) || [] })) as MeetingRow[];
}

/** اجتماع واحد كما يراه موظف مشارك فيه؛ null إن لم يكن مشاركاً أو غير موجود. */
export async function getForStaff(staffId: string, meetingId: string): Promise<MeetingRow | null> {
  const rows = await q<any>(
    `select ${MEETING_COLS}, o.full_name as organizer_name, p.role as my_role
       from hub.meetings m
       join hub.meeting_participants p on p.meeting_id = m.id and p.staff_id = $2
       left join hub.staff o on o.id = m.organizer_id
      where m.id = $1 limit 1`,
    [meetingId, staffId]
  );
  return (rows[0] as MeetingRow) || null;
}

/** اجتماع بمعرّفه دون فحص مشاركة (لمسارات الضيف — البوابة هي رمز الرابط). */
export async function getById(meetingId: string): Promise<(MeetingRow & { guest_token_hash: string | null }) | null> {
  const rows = await q<any>(
    `select ${MEETING_COLS}, m.guest_token_hash, o.full_name as organizer_name
       from hub.meetings m left join hub.staff o on o.id = m.organizer_id
      where m.id = $1 limit 1`,
    [meetingId]
  );
  return rows[0] || null;
}

export interface CreateInternalInput {
  organizerId: string;
  organizerName: string;
  title: string;
  startsAt: string;
  endsAt: string;
  inviteeIds: string[];
  instant: boolean;
}

/** إنشاء اجتماع داخلي: صفّ الاجتماع + صفوف المشاركين + إشعارات المدعوين + تدقيق. */
export async function createInternal(input: CreateInternalInput): Promise<MeetingRow> {
  const rows = await q<any>(
    `insert into hub.meetings (title, starts_at, ends_at, kind, mode, organizer_id)
     values ($1,$2,$3,'internal','video',$4) returning ${MEETING_COLS.replaceAll('m.', '')}`,
    [input.title, input.startsAt, input.endsAt, input.organizerId]
  );
  const meeting = rows[0];
  await q(`insert into hub.meeting_participants (meeting_id, staff_id, role) values ($1,$2,'organizer')`, [meeting.id, input.organizerId]);
  const invitees = Array.from(new Set(input.inviteeIds)).filter((id) => id !== input.organizerId);
  for (const id of invitees) {
    await q(`insert into hub.meeting_participants (meeting_id, staff_id, role) values ($1,$2,'invitee') on conflict do nothing`, [meeting.id, id]);
    await notify(id, input.instant ? 'اجتماع لحظي الآن' : 'دعوة اجتماع جديد', `«${input.title}» — من ${input.organizerName}`);
  }
  await audit(input.organizerId, input.instant ? 'meeting.instant' : 'meeting.created', meeting.id, {
    title: input.title,
    invitees: invitees.length,
  });
  return meeting as MeetingRow;
}

export interface CreateClientInput {
  /** معرّف يُولّد عند المستدعي — رمز رابط الضيف يُشتق منه قبل الإدراج. */
  id: string;
  organizerId: string;
  conversationId: string;
  mode: MeetingMode;
  guestTokenHash: string;
}

/**
 * إنشاء اجتماع عميل من محادثة: يرتبط بالمحادثة وجهة اتصالها تلقائياً،
 * يبدأ الآن ونافذته ساعتان، ويُفتح له صفّ تسليم واتساب بحالة pending.
 */
export async function createClient(input: CreateClientInput): Promise<{ meeting: MeetingRow; deliveryId: string }> {
  const conv = await q<any>(`select id, contact_id, title from hub.conversations where id = $1 limit 1`, [input.conversationId]);
  if (!conv[0]) throw new Error('conversation_not_found');
  const now = new Date();
  const ends = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  const title = `اجتماع عميل — ${conv[0].title || 'محادثة واتساب'}`;
  const rows = await q<any>(
    `insert into hub.meetings (id, title, starts_at, ends_at, kind, mode, organizer_id, contact_id, conversation_id, guest_token_hash)
     values ($9,$1,$2,$3,'client',$4,$5,$6,$7,$8) returning ${MEETING_COLS.replaceAll('m.', '')}`,
    [title, now.toISOString(), ends.toISOString(), input.mode, input.organizerId, conv[0].contact_id, input.conversationId, input.guestTokenHash, input.id]
  );
  const meeting = rows[0];
  await q(`insert into hub.meeting_participants (meeting_id, staff_id, role) values ($1,$2,'organizer')`, [meeting.id, input.organizerId]);
  const del = await q<any>(
    `insert into hub.meeting_deliveries (meeting_id, channel, status) values ($1,'whatsapp','pending') returning id`,
    [meeting.id]
  );
  await audit(input.organizerId, 'meeting.client_created', meeting.id, { mode: input.mode, conversation_id: input.conversationId });
  return { meeting: meeting as MeetingRow, deliveryId: del[0].id };
}

/** ختم نتيجة إرسال بطاقة الرابط (من إبلاغ الواجهة بنتيجة API الإرسال القائم). */
export async function setDeliveryResult(meetingId: string, ok: boolean, error?: string): Promise<void> {
  await q(
    `update hub.meeting_deliveries
        set status = $2, sent_at = case when $2 = 'sent' then now() else sent_at end, error = $3
      where meeting_id = $1 and status = 'pending'`,
    [meetingId, ok ? 'sent' : 'failed', ok ? null : (error || 'send_failed').slice(0, 300)]
  );
}

/** ختم حضور موظف عند أول سكّ رمز انضمام ناجح. */
export async function markJoined(meetingId: string, staffId: string): Promise<void> {
  await q(`update hub.meeting_participants set joined_at = coalesce(joined_at, now()) where meeting_id = $1 and staff_id = $2`, [meetingId, staffId]);
}

/** إنهاء/إلغاء بقرار المنظّم: قبل البدء = إلغاء، بعده = إنهاء فعلي. */
export async function endMeeting(meetingId: string, actorId: string): Promise<'ended' | 'cancelled'> {
  const rows = await q<any>(`select starts_at from hub.meetings where id = $1`, [meetingId]);
  const notStarted = rows[0] && Date.parse(rows[0].starts_at) > Date.now();
  if (notStarted) {
    await q(`update hub.meetings set cancelled_at = now() where id = $1 and cancelled_at is null and ended_at is null`, [meetingId]);
    await audit(actorId, 'meeting.cancelled', meetingId);
    return 'cancelled';
  }
  await q(`update hub.meetings set ended_at = now() where id = $1 and cancelled_at is null and ended_at is null`, [meetingId]);
  await audit(actorId, 'meeting.ended', meetingId);
  return 'ended';
}

export type { MeetingKind, MeetingMode };
