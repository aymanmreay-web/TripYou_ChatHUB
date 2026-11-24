import { q } from './pg';
import { Caller, can } from './serverAuth';

/**
 * ASSIGN-FIX — نموذج الرؤية الواحد على الخادم (تدقيق الإسناد §10.2 + إصلاح 5).
 *
 * قرار رؤية محتوى أي محادثة يُحسب هنا فقط، من الجداول مباشرة، وتستهلكه
 * كل الأسطح (قائمة المحادثات، بوابة المحتوى في الخادم denyConversation،
 * ونقطة الرسائل) — لا قرار رؤية يُبنى في الواجهة من دمج محلي بعد اليوم.
 *
 * القاعدة:
 *   full  — محتوى كامل: مدير أعلى / صلاحية inbox.view_all / مشرف صندوق
 *           مسجّل يضم خط المحادثة / المسند إليه / مشارك نشط (ASSIGN-B:
 *           طلب participate معتمد — درجته فوق المنح وتحت الإسناد في سلّم
 *           §12.1) / صاحب منح معتمد على هذه المحادثة
 *           (read | read_write | line_reply | assignment).
 *   shell — هيكل فقط (تظهر في القائمة بلا محتوى): عضو بخط المحادثة
 *           (line_access قراءة) أو بصندوق يضم خطها (inbox_access).
 *   none  — لا علاقة له بالمحادثة.
 */

export type ConversationAccessLevel = 'full' | 'shell' | 'none';

export interface AccessFacts {
  /** هل يوجد صف محادثة أصلاً بهذا chat_jid (ضمن الخط إن حُدد) */
  exists: boolean;
  assignedStaffId: string | null;
  isAssignee: boolean;
  hasGrant: boolean;
  /**
   * ASSIGN-B: مشارك نشط — طلب «participate» معتمد على هذه المحادثة.
   * درجته في سلّم §12.1 فوق المنح العادية وتحت المسند إليه مباشرة،
   * ويبقى بعد أي إسناد يدوي لاحق (المنح صف مستقل عن assigned_staff_id).
   */
  isParticipant?: boolean;
  isSupervisor: boolean;
  lineRead: boolean;
  inboxMember: boolean;
}

export interface ConversationAccess {
  level: ConversationAccessLevel;
  via: 'super' | 'view_all' | 'supervisor' | 'assignee' | 'participant' | 'grant' | 'member' | 'none';
  assignedStaffId: string | null;
}

export const GRANT_TYPES = ['read', 'read_write', 'line_reply', 'assignment'] as const;

/** القرار النقي من الحقائق — نقطة الحقيقة الوحيدة لدلالة المستويات */
export function accessLevelFromFacts(
  caller: Pick<Caller, 'staffId' | 'isSuper' | 'permissions'>,
  f: AccessFacts
): ConversationAccess {
  const base = { assignedStaffId: f.assignedStaffId };
  if (caller.isSuper) return { level: 'full', via: 'super', ...base };
  if (can(caller as Caller, 'inbox.view_all')) return { level: 'full', via: 'view_all', ...base };
  if (f.isSupervisor) return { level: 'full', via: 'supervisor', ...base };
  if (f.isAssignee) return { level: 'full', via: 'assignee', ...base };
  if (f.isParticipant) return { level: 'full', via: 'participant', ...base };
  if (f.hasGrant) return { level: 'full', via: 'grant', ...base };
  if (f.lineRead || f.inboxMember) return { level: 'shell', via: 'member', ...base };
  return { level: 'none', via: 'none', ...base };
}

const FACTS_SQL = `
  select
    count(*)::int as rows_n,
    bool_or(c.assigned_staff_id = $2) as is_assignee,
    (array_agg(c.assigned_staff_id) filter (where c.assigned_staff_id is not null))[1] as assignee,
    exists(
      select 1 from hub.line_send_requests r
      where r.staff_id = $2 and r.chat_jid = $1 and r.status = 'approved'
        and r.type in ('read','read_write','line_reply','assignment')
    ) as has_grant,
    exists(
      select 1 from hub.line_send_requests r
      where r.staff_id = $2 and r.chat_jid = $1 and r.status = 'approved'
        and r.type = 'participate'
    ) as is_participant,
    coalesce(bool_or(exists(
      select 1 from hub.inboxes i
      join hub.inbox_lines il on il.inbox_id = i.id
      where il.line_id = c.line_id and i.supervisor_id = $2
    )), false) as is_supervisor,
    coalesce(bool_or(exists(
      select 1 from hub.line_access la
      where la.staff_id = $2 and la.line_id = c.line_id and la.can_read
    )), false) as line_read,
    coalesce(bool_or(exists(
      select 1 from hub.inbox_access ia
      join hub.inbox_lines il on il.inbox_id = ia.inbox_id
      where ia.staff_id = $2 and il.line_id = c.line_id
    )), false) as inbox_member
  from hub.conversations c
`;

/** حقائق محادثة واحدة (كل صفوفها عبر الخطوط، أو صف خط instance محدد) */
export async function fetchAccessFacts(
  staffId: string,
  chatJid: string,
  instance?: string
): Promise<AccessFacts> {
  const rows = instance
    ? await q<any>(
        `${FACTS_SQL} join hub.lines l on l.id = c.line_id
         where c.chat_jid = $1 and l.instance_name = $3`,
        [chatJid, staffId, instance]
      )
    : await q<any>(`${FACTS_SQL} where c.chat_jid = $1`, [chatJid, staffId]);
  const r = rows[0] || {};
  return {
    exists: Number(r.rows_n || 0) > 0,
    assignedStaffId: r.assignee ?? null,
    isAssignee: !!r.is_assignee,
    hasGrant: !!r.has_grant,
    isParticipant: !!r.is_participant,
    isSupervisor: !!r.is_supervisor,
    lineRead: !!r.line_read,
    inboxMember: !!r.inbox_member,
  };
}

/** وصول المتصل إلى محادثة واحدة — يُحسب على الخادم من الجداول */
export async function computeConversationAccess(
  caller: Caller,
  chatJid: string,
  instance?: string
): Promise<ConversationAccess> {
  const facts = await fetchAccessFacts(caller.staffId, chatJid, instance);
  return accessLevelFromFacts(caller, facts);
}

/**
 * وصول دفعة محادثات (لقائمة الصندوق): قرار واحد لكل chat_jid مجمّعاً عبر
 * صفوفه، بنفس الدالة النقية — القائمة لا تحسب شيئاً بنفسها بعد اليوم.
 */
export async function computeAccessForJids(
  caller: Caller,
  chatJids: string[],
  instances: string[]
): Promise<Map<string, ConversationAccess>> {
  const out = new Map<string, ConversationAccess>();
  if (chatJids.length === 0) return out;
  const rows = await q<any>(
    `select c.chat_jid,
            bool_or(c.assigned_staff_id = $3) as is_assignee,
            (array_agg(c.assigned_staff_id) filter (where c.assigned_staff_id is not null))[1] as assignee,
            exists(
              select 1 from hub.line_send_requests r
              where r.staff_id = $3 and r.chat_jid = c.chat_jid and r.status = 'approved'
                and r.type in ('read','read_write','line_reply','assignment')
            ) as has_grant,
            exists(
              select 1 from hub.line_send_requests r
              where r.staff_id = $3 and r.chat_jid = c.chat_jid and r.status = 'approved'
                and r.type = 'participate'
            ) as is_participant,
            coalesce(bool_or(exists(
              select 1 from hub.inboxes i
              join hub.inbox_lines il on il.inbox_id = i.id
              where il.line_id = c.line_id and i.supervisor_id = $3
            )), false) as is_supervisor,
            coalesce(bool_or(exists(
              select 1 from hub.line_access la
              where la.staff_id = $3 and la.line_id = c.line_id and la.can_read
            )), false) as line_read,
            coalesce(bool_or(exists(
              select 1 from hub.inbox_access ia
              join hub.inbox_lines il on il.inbox_id = ia.inbox_id
              where ia.staff_id = $3 and il.line_id = c.line_id
            )), false) as inbox_member
     from hub.conversations c
     join hub.lines l on l.id = c.line_id
     where c.chat_jid = any($1::text[]) and l.instance_name = any($2::text[])
     group by c.chat_jid`,
    [chatJids, instances, caller.staffId]
  );
  for (const r of rows) {
    out.set(
      r.chat_jid,
      accessLevelFromFacts(caller, {
        exists: true,
        assignedStaffId: r.assignee ?? null,
        isAssignee: !!r.is_assignee,
        hasGrant: !!r.has_grant,
        isParticipant: !!r.is_participant,
        isSupervisor: !!r.is_supervisor,
        lineRead: !!r.line_read,
        inboxMember: !!r.inbox_member,
      })
    );
  }
  return out;
}
